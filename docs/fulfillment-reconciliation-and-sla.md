# Fulfillment history reconciliation and delivery SLA

The reconciliation migration is schema-only: it adds audit provenance for imported fulfillment events and permits historical packaging rows without an assignment timestamp. It does not update orders, shipping settings, payment records, or customer data. Do not apply it to production without the normal backup, review, and deployment approvals.

## Dry run and review

After the schema migration has been applied to the intended database, run:

```sh
node scripts/reconcile-fulfillment-history.mjs
```

Dry-run is the default. It reports order IDs, fulfillment state, proposed packaging/event changes, deadline corrections, and manual-review flags. It does not include customer contact information or payment references.

The script only considers orders created before the configured fulfillment cutover. It uses existing audit evidence or dispatch assignments to reconstruct readiness, imports only supported legacy audit events, and does not invent rider assignments. Delivered orders stay terminal; missing handover evidence and conflicting/unsupported states are flagged for Admin review.

## Apply a reviewed order

Apply is limited to one explicitly selected order and requires an active MFA-enabled administrator, the exact database name, and a reviewed dry-run:

```sh
node scripts/reconcile-fulfillment-history.mjs \
  --apply \
  --order-id <order-uuid> \
  --actor-id <admin-uuid> \
  --confirm-database-name <database-name>
```

The script records an audit event for each changed order/deadline and uses unique source-audit provenance so reruns do not duplicate imported fulfillment events. Orders flagged for manual review are never changed by `--apply`; resolve them through the normal Admin workflow first. Production writes are blocked unless `--allow-production` is supplied; that flag is a technical safeguard, not business approval. Obtain separate written authorization before any production data correction. Do not batch-apply without reviewing each result.

## Three-day deadline behavior

Payment settlement anchors the delivery deadline to Paystack's verified `paid_at` when it is a valid timestamp no later than verification time. If the provider timestamp is absent or unusable, the server verification time is used. Bank-transfer confirmation and demo settlement use their confirmation time. Reservation expiry continues to use the server's verification/settlement time.

A deadline already between payment confirmation and the configured maximum is preserved. A missing, pre-payment, or over-limit deadline is set to the configured maximum, which cannot exceed three calendar days. API validation rejects future settings above three days, and settlement caps legacy settings at three days.

The reconciliation dry run reports historical confirmed orders whose deadline is missing, predates the payment anchor, or exceeds the three-day maximum. Corrections are per-order, audited, and require explicit apply; no production order is changed by the migration or by a dry run.

## Customer tracking and notifications

Customer tracking is sorted by event time. Failed attempts and rescheduled attempts use their persisted attempt timestamps; the customer sees the new appointment time, not the rider's internal attempt note. A later retry is reflected as the latest progress rather than being hidden by an earlier enum's position.

Fulfillment notifications include the specific status, and reschedule notifications include the appointment time. The outbox retries delivery at least once. SMTP/webhook acceptance followed by a lost acknowledgement can still result in a duplicate external message; exactly-once delivery requires provider-side idempotency.

One-time delivery codes, signature capture, and proof-of-delivery file storage remain out of scope for this stage.
