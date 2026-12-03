# Demo access and onboarding runbook

## Architecture and safety boundary

The storefront and admin UI continue to use the existing Auth.js credentials provider and API-owned session. Demo access is an additional credentials-provider path, not a second authentication system:

- The **Try Demo Customer** and **Try Demo Admin** buttons request the fixed, seeded demo identity through Auth.js and then use the normal JWT/session validation.
- `DEMO_MODE=true` is accepted only when the API's PostgreSQL URL names a `degems_demo_<suffix>` database. SMTP, webhook, and bank-transfer settings are forbidden in that mode. The seed script applies the same checks and refuses to overwrite a user that is not marked `isDemo`.
- Demo deployment must use a separate host, database, database credential, Auth.js secret, and encryption keys. Restrict its database credential at the network/database layer so it cannot connect to production. The database-name check is defense in depth, not a substitute for infrastructure isolation.
- The additive schema migration adds `User.isDemo` with a `false` default and a `DEMO_ADMIN` enum value. Existing user rows, roles, and sessions are not rewritten. Apply the migration before deploying code that reads `isDemo`; do not run the demo seed against a production database.
- `DEMO_ADMIN` can manage synthetic catalog and inventory data, view/cancel demo orders, advance fulfillment, manage demo shipping settings, simulate payment/refund actions, inspect queued notifications, and view audit events. It cannot manage customer access, staff, or security. Provider payments and real notification delivery remain unavailable. This role is not assignable in normal staff onboarding.
- Demo checkout is separately controlled by `DEMO_CHECKOUT_ENABLED`. It creates a `demo` payment and a two-hour inventory reservation only in the isolated demo database. The invoice is not payable; bank details and payment reports are not available. Admins can simulate settlement through the existing atomic payment-settlement helper; the same helper requires an unexpired reservation before confirmation. Keep `CHECKOUT_ORDERS_ENABLED=false`.
- Notification events are written to the normal outbox for realistic status/audit behavior, but the dispatcher performs no email or webhook delivery in demo mode. The admin UI shows the queued count and blocks retries.
- The repository includes `npm run demo:expiry-worker`, an authenticated polling worker that calls the existing internal expiry endpoint once per minute. Run it as a separate process whenever demo checkout is enabled. It refuses to start without an isolated `degems_demo_*` database, the demo flag, and a 32-character expiry secret.
- Successful demo sign-ins are recorded as `demo.session.started` audit events without passwords, tokens, or request credentials.

The repository does not currently implement a carrier abstraction or carrier list, customer profile editor, saved-address book, or customer-facing carrier tracking page. Fulfillment remains manual. Do not describe those features as part of the demo; customer contact and delivery details are collected per checkout, and demo order history shows the order/payment status recorded by the existing application.

The two demo buttons intentionally enter shared seeded accounts. Consequently, demo customer visitors share one persistent customer cart and see its demo order history; concurrent visitors can change that cart. This is acceptable only for a public sample/demo environment, not for private testing or confidential data. Keep all contents synthetic and periodically reset the isolated demo database from known fixtures. The isolation boundary protects production; it does not make one shared demo account private between demo visitors.

## Deploying the isolated demo

1. Provision a separate demo deployment and PostgreSQL database. Use a database name beginning `degems_demo_`, synthetic fixtures only, and a database user that has no production database access. Do not clone customer, order, or credential data from production.
2. Give the demo API its own secret-manager entries for `DATABASE_URL`, `NEXTAUTH_SECRET`, `ADMIN_MFA_ENCRYPTION_KEY`, `METRICS_BEARER_TOKEN`, `ORDER_EXPIRY_SECRET`, and `NOTIFICATION_WORKER_SECRET`. Use the demo API URL for `NEXTAUTH_URL`. Do not reuse production secrets or cookie domains.
3. Configure `DEMO_MODE=true`, `CHECKOUT_ORDERS_ENABLED=false`, and `DEMO_CHECKOUT_ENABLED=false` initially. Leave `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `NOTIFICATION_WEBHOOK_URL`, and all `DEGEMS_BANK_*` settings unset. Do not configure production payment, carrier, image-storage, or notification credentials in the demo deployment.
4. Configure the storefront and admin deployments for the demo API, and set `DEMO_MODE=true` on both UIs so the buttons appear. Keep production UI/API deployments at `DEMO_MODE=false`.
5. Apply the additive migrations to the intended databases as a release step:

   ```sh
   npm run db:generate
   npm run db:migrate
   ```

   The production application database also needs this additive migration before the new API build is deployed because the auth callback now reads `User.isDemo`. The demo database receives the same schema, but demo data is seeded only there. Do not use `db:push`.
6. Seed only after checking that the deployment points to the isolated demo database:

   ```sh
   npm run demo:seed
   ```

   The seed creates or refreshes `demo@store.com` and `demo-admin@store.com` as button-only accounts, synthetic catalog and delivery fixtures, and one clearly synthetic delivered order. It does not set passwords. If either email already belongs to an unmarked account, the script stops rather than replacing it.
7. Test the customer flow with `DEMO_CHECKOUT_ENABLED=false`. To enable interactive demo orders, provide a separate `ORDER_EXPIRY_SECRET`, set `DEMO_CHECKOUT_ENABLED=true`, and start the expiry worker with the same isolated environment. Verify that it reports success before opening checkout. Never set `CHECKOUT_ORDERS_ENABLED=true` or configure bank details in the demo.
8. Apply edge/WAF rate limits to the public demo login and checkout endpoints. Monitor demo database size and reset/refresh the demo dataset on a documented schedule. Keep the public demo domain distinct so Auth.js cookies cannot be confused with production sessions.

### Demo customer flow

1. Open the demo storefront's `/account` page and choose **Try Demo Customer**. The browser requests a customer demo session through Auth.js; no password is exposed in the page or sent by the button.
2. The normal session callback re-reads the user, checks that the account is enabled, verified, marked `isDemo`, and has role `CUSTOMER`, and checks the current `authVersion`. The customer sign-in flow then claims the browser cart.
3. Browse the seeded synthetic product and add it from the product detail page. The storefront returns to the all-products catalogue and opens the cart drawer. Close it to keep browsing across departments, review the full cart, or continue to checkout. A signed-in customer account is required before an order can be placed; the existing cart is claimed during sign-in.
4. When demo checkout is enabled, submitting creates a `pending_payment` order with payment method `demo` and reserves stock only in the demo database. The invoice is explicitly marked as not payable; bank details and payment reports are not available, and the payment-report API rejects demo payments. The demo expiry worker releases expired reservations. An admin can simulate payment to exercise confirmation, notifications, and fulfillment; this changes synthetic records only and cannot accept real money.
5. Open **My orders** at `/account/orders` to view only orders whose `userId` matches the signed-in customer. Sign out with the page's **Sign out** control; Auth.js clears the session and returns to `/account`.

When `DEMO_CHECKOUT_ENABLED=false`, checkout can still validate a quote, but it cannot create an order. This is the safe initial rollout state.

### Demo admin flow

1. Open the demo admin deployment's `/admin/login` page and choose **Try Demo Admin**.
2. The Auth.js provider permits the passwordless demo path only in a valid demo environment and only for the seeded, enabled, `isDemo=true`, `DEMO_ADMIN` account. The resulting session is checked against the database on every session read.
3. The dashboard exposes catalog, inventory, order cancellation, simulated payment/refund, delivery/pickup settings, fulfillment/dispatch, synthetic customer summaries, notification outbox, and audit history. All changes affect only the isolated demo database. The shared demo identity cannot edit customer access, manage staff, or change security settings.
4. The **Simulate payment** action is available only for pending `demo` payments in the enabled sandbox. It reuses the normal atomic settlement path and cannot confirm expired orders or orders missing live inventory reservations. After confirmation, exercise processing, dispatch, delivery, or manual pickup with the existing fulfillment controls.
5. Cancellation restores reserved stock. Cancelling a simulated paid order sets `refund_pending`; **Simulate refund** records an auditable synthetic refund without initiating a real transfer.
6. Notification events remain queued for inspection. No retry or delivery action can send email or webhooks from the demo.
7. Attempting staff/security or real provider operations directly through an API remains denied or fails closed. Sign out using the admin **Sign out** control; the normal Auth.js sign-out flow clears the session.

## Customer onboarding runbook

This is the existing customer lifecycle for real customers; demo identities are seeded and do not use email/password recovery.

1. **Register:** open `/account/signup`, submit a valid name and email, and confirm the API reports a generic verification response. Validate that one pending registration and one expiring token/outbox job are created; do not infer account existence from the public response.
2. **Verify email:** use the one-use link delivered by the configured email provider before its 30-minute expiry. Confirm that verification creates an enabled `CUSTOMER` with a password hash and increments no unrelated customer's auth version.
3. **Sign in:** use `/account` with the verified email and password. Confirm the browser cart is claimed/merged and an invalid or disabled account cannot establish a valid session. If the shopper started from checkout, the safe `/checkout` return path is retained through sign-in; signup carries it through email verification as well.
4. **Recover password:** request recovery at `/account/recover`; use the one-time email link before expiry. Validate that the response remains generic, the new password is hashed, and `authVersion` invalidates existing sessions.
5. **Profile and address:** there is no separate profile editor or saved-address book in this repository. Name, email, phone, and delivery address are validated per checkout; do not promise that address data is persisted as a reusable profile.
6. **First purchase:** add a published product, review the server-calculated quote, select pickup or delivery, and submit the order only after normal checkout is intentionally enabled. In production, payment remains manual bank transfer and requires staff verification.
7. **Order history and tracking:** `/account/orders` lists at most 50 orders owned by the authenticated user and does not accept a caller-supplied user ID. It displays the stored order/payment state. Carrier tracking is not implemented; shipment/dispatch updates remain manual and there is no public tracking URL.
8. **Account recovery:** if email is inaccessible or a one-use token expires, request a fresh recovery link. Support staff must not ask for passwords, MFA codes, or recovery tokens.

Common mistakes: attempting login before email verification; using a stale verification/reset link; using the wrong environment's host; expecting an unauthenticated shopper to place an order before signing in; or assuming a delivery-area estimate is a carrier commitment. Validate the API response, the account's verified/disabled state, and the order's owner/status before escalating.

## Admin onboarding runbook

1. **Create owner:** provision the initial owner with `npm run admin:create` using secret-manager-provided `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_MFA_ENCRYPTION_KEY`. Run this only against the intended environment; re-running replaces the password, MFA secret, and recovery codes.
2. **Assign roles:** after owner sign-in, use **Staff access** to invite or promote only eligible verified accounts into Catalog, Inventory, Fulfillment, or Finance. `DEMO_ADMIN` is not a selectable operational role.
3. **Deliver permissions:** check the role description and API capabilities before handing access over. The backend checks each permission; hiding a UI control is not authorization.
4. **First login:** staff follow the one-time invitation, change the temporary password, and enroll MFA before accessing administration. Existing staff sign in with password and current TOTP/recovery code.
5. **MFA and password policy:** use unique long passwords, deliver enrollment URI/recovery codes through a secure one-time channel, store recovery codes separately, and never put them in tickets or logs. MFA secrets require the stable encrypted-at-rest key.
6. **User management:** use the owner-only staff/customer controls. Verify the target identity and expected role before disabling or changing access; role/password/MFA changes revoke sessions.
7. **Products and inventory:** use Catalog for listing edits and Inventory for reason-required stock changes. Verify the audit record and stock result.
8. **Shipping and fulfillment:** use existing delivery-zone/pickup controls and sequential fulfillment transitions. Do not claim carrier failover or carrier-derived tracking; dispatch fields are manually maintained.
9. **Reports:** the current dashboard reports products, orders, and customer summaries permitted by the assigned role. There is no separate carrier report or analytics export in this repository.
10. **Validate and secure:** sign out and verify access is denied; test one allowed read/action and one forbidden API mutation; check MFA, audit events, session invalidation, and alerting. Revoke staff access promptly when duties change.

Mistakes to avoid: sharing owner credentials; assigning a broad role for convenience; manually editing roles in SQL; re-running `admin:create` to troubleshoot an existing owner; or treating a successful UI render as proof that API authorization is correct.

## Failure analysis

The current repository had no demo buttons, demo account seed, `DEMO_ADMIN` role, or customer order-history route. The existing administrator flow expects MFA, and every dashboard/API access is checked against a database role and permissions. These are likely causes of earlier failed attempts; without deployment logs or the earlier patches, they cannot be asserted as the historical root cause.

| Failure mode | How to detect it | Safe correction |
|---|---|---|
| Role mismatch or enum missing | Auth rejects the identity, Prisma rejects role writes, or dashboard returns 403 | Apply the additive migration before the application rollout; seed only `DEMO_ADMIN`; verify the exact role in the isolated DB |
| Demo account not marked or disabled | Demo button returns a generic unavailable message | Run `npm run demo:seed` against the dedicated demo DB; verify `isDemo`, role, `disabledAt`, and customer email verification |
| Unsafe database/environment | Buttons may render if only the UI flag is set, but API sign-in/checkout fails closed; production config reports invalid demo mode | Use the separate demo DB and remove SMTP, webhook, bank details, and standard checkout flags; do not weaken the guard |
| MFA/route guard mismatch | A demo admin session is empty or `/api/admin/dashboard` returns 403 | Use the demo button, not password login; verify `DEMO_MODE`, database name, seeded `DEMO_ADMIN`, and the additive schema |
| Missing demo operation | Dashboard section/action is absent or endpoint returns 403 | Verify the seeded `DEMO_ADMIN`, valid isolated database, and exact sandbox permission; staff/security controls intentionally remain unavailable |
| Stale/disabled session | Session user ID becomes empty after role/password/disable change | Sign out and sign in again; confirm `authVersion` and `disabledAt`; do not manually edit cookies |
| Redirect/cookie problem | Sign-in succeeds but returns to login or a wrong host | Check each app's API rewrite, `NEXTAUTH_URL`, callback host, HTTPS and cookie domain; isolate demo host and secret from production |
| Empty catalog/checkout options | Product list or quote has no selectable data | Run the guarded demo seed after migrations; confirm fixtures are published and the demo zone is active |
| Checkout button disabled | Quote is valid but no demo order can be created | Keep standard checkout false; enable `DEMO_CHECKOUT_ENABLED` only with the expiry secret and running expiry worker |
| Demo notifications are not sent | Queue remains queued in demo | This is intentional; delivery and retry are blocked. Do not add production recipients to make the demo appear successful |
| Integration test refuses to run | `TEST_DATABASE_URL` absent or name is not `degems_test_<suffix>` | Configure a disposable dedicated integration DB. Never point integration tests at preview, demo, staging, or production data |

## Verification plan

Run the unit/build checks from the repository root:

```sh
npm run db:generate
npx prisma validate
npm run lint
npm run typecheck
npm run test:unit
npm run build
```

Run database integration tests only against a disposable PostgreSQL database named `degems_test_<suffix>`:

```sh
npm run test:integration
```

Required focused scenarios:

- **Unit:** demo DB-name parsing; reject production DB, standard checkout, SMTP, webhook, and bank settings; require expiry secret for demo checkout; reject malformed demo account emails.
- **Authentication:** button login accepts only the enabled `isDemo` account with the matching role; an unmarked, disabled, unverified customer or role-mismatched account is rejected; login outside demo mode is rejected; `DEMO_ADMIN` session works only in the isolated demo environment.
- **RBAC:** `DEMO_ADMIN` can use synthetic catalog/inventory/order/delivery/fulfillment/payment-simulation/notification/audit actions but cannot manage customer access, staff, or security. `CUSTOMER` remains denied admin routes.
- **API integration:** customer order history is filtered by the authenticated `userId`; missing session returns 401; admin/non-customer returns 403; DemoAdmin reads allowed dashboard data but every mutation endpoint returns 403.
- **Checkout integration:** quote is read-only; demo order creation is disabled by default; enabling it requires a valid isolated demo environment, expiry secret, and running worker; invoices do not request payment; simulated settlement uses the shared transaction and rejects expired/missing reservations; notification dispatch never reaches providers.
- **Manual data reset:** resets are operator-initiated, not automatic. Stop the demo apps and expiry worker, take a backup if interactive work must be retained, and restore the isolated demo database from its known synthetic seed/snapshot. Do not point reset/restore commands at the configured project database or a production database. Start the apps and worker only after rechecking the `degems_demo_*` database and disabled external integrations.
- **Regression:** normal customer credentials, verified registration, password reset, admin MFA, existing staff roles, order idempotency, payment confirmation, inventory reservation, and disabled production checkout retain their existing behavior.
- **Manual browser smoke:** test each button, wrong-environment failure, callback redirect, add/remove cart, quote, demo order, account order list, sign-out, and direct forbidden API calls. The repository currently has no browser E2E suite, so do not mark this check complete based only on unit tests/builds.

## Rollback

1. Set `DEMO_CHECKOUT_ENABLED=false` first to stop new demo orders.
2. Set `DEMO_MODE=false` on the demo API and both demo UIs, then restart them. The public buttons disappear and the API refuses passwordless demo sign-in.
3. For immediate session invalidation, rotate only the demo deployment's `NEXTAUTH_SECRET` and restart the demo apps. Do not rotate production secrets.
4. Roll back application images if needed, but keep the additive `DEMO_ADMIN` enum and `isDemo` column. Previous application code ignores them; do not run a down migration or remove populated role/marker data as routine rollback.
5. Keep the demo database isolated or decommission that exact database only after verifying the target, preserving any required audit/retention records, and obtaining operational approval. Never run cleanup against a wildcard or production database.

The migration is backward-compatible for existing application versions because the column defaults to `false` and the enum value is additive. Applying it before the new code avoids a window where the new auth callback queries a missing column. Rollback is application/configuration-first; schema rollback is not required.
