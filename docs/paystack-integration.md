# Paystack integration and release runbook

## Status and safe defaults

Paystack support is additive to the existing `Order` and `Payment` flow. It uses the existing secure invoice token and two-hour stock reservation. `PAYSTACK_ENABLED=false` remains the default; no live payment collection has been enabled. A successful browser redirect is not proof of payment.

The implementation has not been sandbox-validated against Paystack because no merchant test credentials or Paystack dashboard access were provided. Account-specific fees, the displayed merchant name, settlement configuration, dedicated-virtual-account eligibility, and real provider refund behavior remain unverified. Do not describe this integration as production-ready until the release checks below pass.

## Checkout and payment lifecycle

1. Checkout creates the existing order, its one-to-one `Payment`, secure invoice access, and stock reservation in the existing serializable transaction. The selected method is stored on `Payment.method`; payment method cannot be changed after order creation.
2. `PaymentAttempt` is created and its merchant-generated reference is persisted before any Paystack request. Amounts stay integer kobo end to end; Paystack's `amount` field is sent in NGN's minor unit (kobo), without floating-point conversion.
3. The secure invoice starts or resumes hosted Paystack checkout. Initialization uses the same stored attempt reference on retries, so a network timeout cannot silently create a replacement reference.
4. Paystack can notify `POST /api/webhooks/paystack`. The API authenticates `x-paystack-signature` as HMAC-SHA512 over the exact raw request bytes, using the server-side Paystack secret key and constant-time comparison. It stores a SHA-256 event fingerprint and a minimal event summary before processing.
5. A `charge.success` event is only a signal to call Paystack's verify-by-reference API. Settlement requires a verified successful status, exact merchant reference, exact integer-kobo amount, and `NGN` currency.
6. Payment/order confirmation reuses `settlePendingOrderPayment`, the same transaction-safe confirmation helper used by manual bank-transfer approval. It checks active inventory reservations, changes both states atomically, records an audit event, and enqueues existing customer notifications.
7. If a valid payment arrives after reservation expiry, inventory is not recreated and the order is not confirmed. The provider transaction is recorded as `reconciliation_required` for finance to resolve.
8. The customer invoice polls the server-side verification endpoint. A scheduled worker independently verifies pending references, recovering transactions when the webhook or browser redirect is missed.

Manual transfer reporting, admin bank-credit confirmation, and manual bank refund recording remain separate. Those routes reject provider payments; the admin's manual confirmation button cannot mark Paystack transactions as paid.

## API routes

| Route | Responsibility |
| --- | --- |
| `POST /api/checkout/orders` | Creates the existing order using `bank_transfer` or `paystack`; Paystack requires `PAYSTACK_ENABLED=true`. |
| `POST /api/invoice/[token]/paystack/initialize` | Authenticates with the secure invoice token, creates/reuses a persisted attempt, initializes Paystack, and returns its hosted checkout URL. |
| `POST /api/invoice/[token]/paystack/verify` | Verifies the stored attempt by its merchant reference; protected by the invoice token and a database verification cooldown. |
| `POST /api/webhooks/paystack` | Verifies the raw-body signature, durably deduplicates events, and independently verifies successful transactions before settlement. |
| `POST /api/internal/paystack/reconcile` | Scheduled server-to-server reconciliation of pending/ambiguous attempts; requires `PAYSTACK_RECONCILIATION_SECRET`. |
| `POST /api/admin/orders/paystack-reconcile` | Finance-only, audited verification by stored reference; it does not accept a manual “mark paid” value. |
| `POST /api/admin/orders/paystack-refund` | Finance-only refund request in integer kobo; completion is recorded only after a provider `processed` response or authenticated refund webhook. |

Paystack API calls are server-side only:

- `POST https://api.paystack.co/transaction/initialize`
- `GET https://api.paystack.co/transaction/verify/{reference}`
- `POST https://api.paystack.co/refund`

The Paystack secret is never returned to the browser. The webhook signature uses the secret key; Paystack does not require a separate webhook-hash secret for this documented mechanism.

## Database migration

The additive migration `prisma/migrations/20261117100000_paystack_payments/` creates:

- `PaymentAttempt`: provider reference, transaction ID, expected and received amounts/currency, verification status, and hosted checkout data; linked by UUID foreign keys to existing `Payment` and `Order`.
- `PaymentProviderEvent`: provider/event hash uniqueness for webhook deduplication and minimal processing state.
- `PaymentReconciliationLog`: durable automatic and staff reconciliation actions.
- `PaymentRefund`: provider refund reference, integer-kobo amount, and pending/processing/processed/failed state.

The migration also adds positive-amount checks and a partial unique index allowing at most one active Paystack attempt per order while permitting a new attempt after a provider-verified failure.

No existing order, payment, invoice, or inventory table is replaced. The migration has not been applied to any database. Generate the Prisma client after reviewing it, run migration tests only against a disposable database named `degems_test_<suffix>`, back up production, and apply the additive migration once as a deployment step. Do not run `db:push` or apply this migration to production as part of this task.

## Configuration

| Variable | Purpose |
| --- | --- |
| `PAYSTACK_ENABLED=false` | Feature flag for offering Paystack on new checkout orders. Keep false until explicit production approval. |
| `PAYSTACK_SECRET_KEY=` | Server-only test key for sandbox validation; never use a production key in development or expose it to UI builds. |
| `PAYSTACK_CALLBACK_ORIGIN=` | HTTPS storefront origin used to return the customer to the secure invoice page. |
| `PAYSTACK_RECONCILIATION_SECRET=` | Random server-only bearer secret of at least 32 characters for the reconciliation worker. |
| `CHECKOUT_ORDERS_ENABLED=false` | Existing global order-placement switch; Paystack does not bypass it. |

When disabling new Paystack checkout after launch, keep the secret and reconciliation schedule available until every in-flight attempt is resolved. The feature flag stops new Paystack orders; existing signed webhooks and reference verification remain operable.

## Recovery, retries, and operations

- Paystack webhooks may be delayed or retried. The implementation responds with a server error when transaction verification cannot be completed, allowing provider retry; already processed event bodies are acknowledged idempotently.
- Schedule `POST /api/internal/paystack/reconcile` at least every five minutes with `Authorization: Bearer <PAYSTACK_RECONCILIATION_SECRET>`. Do not put that secret in a browser, URL, or source file.
- The worker verifies `initializing` and `pending` references directly with Paystack. It does not trust a customer redirect, webhook payload, or customer-submitted transaction ID.
- A transaction ID is globally unique in `PaymentAttempt`; the transaction, payment, order, and inventory guards prevent duplicate credit.
- Wrong reference, amount, currency, duplicate provider transaction, expired inventory, or missing reservation moves the attempt/payment into reconciliation rather than confirming the order.
- A timeout during initialization reuses the saved reference. A timeout during refund initiation is marked `verification_required`; do not submit another refund until finance checks the Paystack dashboard.
- Finance can verify payment by the stored reference. Reconciliation actions and provider mismatch outcomes are recorded in `PaymentReconciliationLog`.
- Refund requests support a full remaining refund or an explicit integer-kobo partial refund. Unresolved refunds block a second request. Partial refunds do not complete the payment; the payment becomes `refunded` only after cumulative provider-confirmed refunds cover the original amount.

## Dedicated virtual accounts: intentionally not used for per-order settlement

Paystack's official DVA documentation describes customer-assigned dedicated accounts for eligible, registered Nigerian businesses that have completed go-live. Assignment is asynchronous, and a DVA is associated with a Paystack customer rather than automatically being a unique account for each DEGEMS invoice. DEGEMS permits guest checkout and multiple open orders per customer, so incoming funds cannot safely be assigned to one order by customer identity alone. The DVA docs do not establish an invoice-specific two-hour account expiry contract.

Therefore this release does not create, display, or settle DVA accounts. The safe initial option is a hosted transaction initialized with the `bank_transfer` channel and a unique order attempt reference. DVA can be reconsidered only after Paystack confirms DEGEMS eligibility and the application has a verified, unambiguous per-order matching and expiry design.

## Fees, merchant identity, and eligibility

Public Paystack pricing and merchant documentation are not a substitute for the DEGEMS merchant dashboard or contract. The published pricing page lists different rates by channel, including DVA pricing; it does not establish the exact hosted bank-transfer fee, taxes, fee bearer, cap, settlement schedule, or merchant-specific terms applicable to DEGEMS. The integration does not add a customer surcharge or hardcode a fee. Initialization sends the invoice amount exactly and leaves fee bearing to the merchant account's configured default.

Before any customer rollout, verify in the DEGEMS Paystack dashboard/support:

1. Nigerian business verification and live-account eligibility.
2. Current bank-transfer channel fees, caps, taxes, fee bearer, and settlement timing.
3. The exact business name customers see in hosted checkout and bank instructions.
4. Test/live account separation, webhook URL configuration, and refund permissions.
5. Whether the business is eligible for DVA, and any identity/consent requirements, account expiry controls, or requery constraints.

Official references:

- [Paystack transaction initialization API](https://paystack.com/docs/api/transaction/#initialize)
- [Paystack transaction verification API](https://paystack.com/docs/api/transaction/#verify)
- [Paystack webhooks](https://paystack.com/docs/payments/webhooks/)
- [Paystack refunds](https://paystack.com/docs/payments/refunds/)
- [Paystack dedicated virtual accounts](https://paystack.com/docs/payments/dedicated-virtual-accounts/)
- [Paystack pricing](https://paystack.com/pricing/)

## Testing and activation gates

Automated tests cover feature-flag defaults, integer-kobo boundaries, webhook HMAC verification, configuration validation, plus the existing manual-transfer flow. Database/provider lifecycle tests must run against the disposable PostgreSQL test database with mocked Paystack HTTP responses. The merchant sandbox must also be exercised with Paystack test credentials before rollout.

Current implementation validation:

- Prisma schema validation, API/admin/storefront typechecks, targeted ESLint, all three production builds, and all 56 unit tests pass.
- The database-backed Paystack lifecycle suite was not run because `TEST_DATABASE_URL` is not configured. Do not point it at a non-disposable database; the runner accepts only a PostgreSQL database named `degems_test_<suffix>` and applies migrations there.
- No Paystack sandbox request was made because test credentials and merchant dashboard access were not provided. Official documentation/pricing pages also returned HTTP 403 to the documentation fetcher during this validation, so current contract details, published fees, and account eligibility still require confirmation from Paystack documentation/support and the DEGEMS dashboard.
- No migration was applied, and `PAYSTACK_ENABLED` remains false.

Required release cases:

- Successful hosted checkout and server-side verification; failed and pending transaction.
- Webhook duplicate, delayed, invalid signature, and missed-webhook recovery by merchant reference.
- Network interruption before/after provider initialization without generating a replacement reference.
- Wrong amount/currency/reference and duplicate provider transaction.
- Late payment after the two-hour reservation expires; no fulfillment until finance resolves it.
- Manual-transfer report/confirmation/refund isolation and continued manual payment completion.
- Pending, failed, full, and partial refunds; no completion before Paystack confirmation.
- Dispatch and pickup remaining gated by the existing confirmed payment state.
- DVA account eligibility, pricing, expiry, merchant display name, and actual fee verification in the merchant account.

The admin payment dashboard can show attempt/reference, received amount/currency, provider timestamp, reconciliation status, late-payment alert, and refund status. Dispatch and pickup continue to use existing fulfillment controls and remain unavailable until the order's payment is confirmed.

Rollback is application-first: set `PAYSTACK_ENABLED=false`, retain the additive schema and provider credentials/webhook/reconciliation processing for outstanding payments, and keep manual bank transfer enabled. Do not drop payment-attempt or audit records as a routine rollback.
