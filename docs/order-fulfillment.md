# Order fulfillment, packaging, dispatch, and tracking

This phase extends the existing order and payment workflow. It does not replace `Order`, `Payment`, inventory reservation, quote, or checkout models.

## Stage status

1. **Schema and migration:** complete.
2. **Backend fulfillment APIs:** complete.
3. **Admin fulfillment UI:** complete.
4. **Customer tracking:** complete.
5. **Demo verification:** complete in the isolated demo database.
6. **Dispatch backend security foundation:** implemented; the new additive migration has not been applied.
7. **Rider account onboarding and linkage:** implemented; accounts use the existing staff invitation and MFA setup flow.
8. **Dedicated rider interface:** implemented in `apps/dispatch`; production routing requires the dispatch hostname and a TLS certificate that covers it.

## Database additions

Migration `20261118100000_order_fulfillment` adds:

- `FulfillmentEvent` customer-visible and internal status history.
- `OrderPackaging` assignments and packaging progress.
- `DispatchRider` rider records.
- `DispatchAssignment` assignment, acceptance, collection, and rider lifecycle.
- `DeliveryAttempt` failed, unavailable, incorrect-address, and reschedule records.
- `DeliveryHandover` immutable handover confirmation with a hashed confirmation code.
- `Order.deliveryDeadlineAt`.
- `ShippingSettings.deliveryDeadlineDays`, defaulting to three calendar days.
- Staff roles `PACKAGING_STAFF`, `DISPATCH_MANAGER`, and `RIDER`.

Migration `20261118110000_dispatch_security_integrity` adds the internal
`DISPATCH_ACCEPTED` fulfillment event and a PostgreSQL partial unique index
that permits at most one active dispatch assignment per order. The migration
must be applied through the normal deployment process before deploying code
that writes the new event.

Existing orders are backfilled with a deadline three days after confirmed payment when available, or three days after order creation otherwise. Existing order status strings remain compatible.

## Backend workflow

Confirmed payment is required before fulfillment operations.

The detailed workflow is:

1. An administrator assigns a confirmed order to an eligible packaging staff member.
2. Start packaging.
3. Report an issue or complete packaging.
4. Mark ready for dispatch.
5. For door delivery, assign or reassign an eligible rider.
6. Rider accepts assignment.
7. Rider collects the package.
8. Mark in transit.
9. Mark out for delivery.
10. Record failed/rescheduled attempts if needed.
11. Confirm rider handover and mark delivered. Pickup orders instead use an explicit pickup handover after packaging is ready.

All mutations run transactionally and record actor, role, order, assignment, and state-transition details in the existing audit and fulfillment-event tables. Duplicate handover, duplicate active assignment, invalid transitions, and unauthorized ownership changes are rejected. Failed and rescheduled attempts close the current assignment and return the order to `ready_for_dispatch`; assignment history and attempt records remain available to administrators.

Packaging assignment and reassignment use the existing `OrderPackaging` row. Only an administrator can assign eligible, fully onboarded `PACKAGING_STAFF`; reassignment preserves the event history. Packaging staff see and mutate only work assigned to their own account. The isolated demo administrator may continue its synthetic, unassigned packaging simulation.

Door-delivery rider assignment requires both `Order.status = ready_for_dispatch` and `OrderPackaging.status = READY_FOR_DISPATCH`. Pickup orders do not receive rider assignments and must be explicitly handed over through the pickup action.

Riders must authenticate as an enabled, MFA-enrolled `RIDER` user linked to an active `DispatchRider` record. Rider requests are constrained to that linked rider and current assignment. Rider responses exclude customer email, payment data, internal notes, rider-private data, proof references, and confirmation-code hashes. The customer tracking response remains separately scoped to customer-owned orders and customer-visible events.

Administrators invite rider users from **Staff Roles** using the `RIDER` role. The rider must complete the existing password and MFA onboarding before the account appears in the Admin fulfillment account-linking control. Only an administrator can link accounts; removing the `RIDER` role detaches the account from its dispatch-rider record and is audit logged. A rider account cannot be linked to a different rider record with assignment history; create a new record instead, so a new login cannot see past deliveries. New assignments are limited to active rider records with a completed, linked rider account.

An isolated demo environment may continue using unlinked synthetic riders for Admin-only simulation; demo riders do not gain access to the rider API.

## API

- `GET/PATCH /api/admin/fulfillment`
- `GET/PATCH /api/rider/deliveries` is the rider-only surface. `PATCH` requires an `assignmentId`; the backend checks its ownership again inside the fulfillment transaction.
- `PATCH /api/admin/orders/fulfillment` remains as a compatibility route but rejects legacy status mutations with `409`; it cannot bypass packaging, dispatch assignment, or handover.
- `GET /api/account/orders` includes customer-visible `tracking` events and `deliveryDeadlineAt`.

The Admin fulfillment API requires administrator, demo administrator, packaging, or dispatch-manager permissions as appropriate. Packaging staff receive a restricted assigned-work response that omits payment references, order totals, and item prices. Riders have no Admin-dashboard or Admin-fulfillment permission; dispatch progress mutations through the Admin API require `dispatch.manage`.

## Admin UI

The `Fulfilment & dispatch` section provides:

- Paid-order monitoring.
- Status/date/rider filters.
- Approaching-deadline and overdue highlighting.
- Order detail expansion.
- Eligible packaging staff assignment/reassignment, packaging progress, and issue reporting.
- Rider creation and reassignment.
- Dispatch-manager controls for rider acceptance, collection, transit, out-for-delivery, failed-attempt, reschedule, and handover.

Controls are backed by server-side permissions:

- `PACKAGING_STAFF`: a dedicated packaging workspace with only assigned work, necessary customer/delivery details, product quantities, status controls, and timestamps/history. No general order list, payment administration, payment references, prices, or staff-management access.
- `DISPATCH_MANAGER`: rider and dispatch assignment.
- `RIDER`: no Admin dashboard permission; only assigned rider deliveries and progress through `/api/rider/deliveries`.
- `ADMIN` and sandbox `DEMO_ADMIN`: permitted demo/operational fulfillment actions.

## Rider dispatch interface

The separate `apps/dispatch` workspace is the rider-facing frontend. Its sign-in uses the existing staff credentials and MFA challenge flow; all delivery data and updates come from `GET/PATCH /api/rider/deliveries`. The API authorizes the current linked rider account and scopes assignments to that rider profile. The interface does not use Admin fulfillment, staff management, payment, or customer-order mutation APIs.

Riders can accept an assignment, confirm package collection, mark it in transit or out for delivery, report an unsuccessful attempt, and confirm handover through the existing backend transitions. The backend records actor/timestamps, customer-visible fulfillment events, and notification-outbox events. Delivery completion uses the existing handover confirmation flow; this interface does not collect images, signatures, or other proof files.

The current `Order` model and rider response do not contain a delivery-instructions field. The interface therefore labels instructions as not recorded; collecting customer instructions would require a separately scoped checkout/model change. Local development uses port 3004 with `npm run dev:dispatch`. Container routing uses `DISPATCH_DOMAIN`, and DNS plus a TLS certificate covering that host must be provisioned before deployment.

## Customer tracking

The account order UI maps fulfillment events to:

1. Payment confirmed.
2. Order processing.
3. Packaging in progress.
4. Ready for dispatch.
5. Dispatched.
6. In transit.
7. Out for delivery.
8. Delivered.

The response excludes rider phone, proof reference, confirmation-code hash, staff notes, and assignment actor details. Only `customerVisible` events are returned.

## Notifications

Fulfillment operations use the existing notification outbox for webhook/email events. Demo mode keeps delivery disabled and records notification/audit behavior only.
