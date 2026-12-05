# Canonical PostgreSQL schema report

## Scope and evidence

This report records the empty-database schema after applying the complete,
tracked Prisma migration chain at repository commit
`751a6bf0d6a7e353588fd22e1615943d18a939e5` (23 migrations), reconciled against
`prisma/schema.prisma`. The migration files, in timestamp order, are the DDL
authority: where Prisma's current model omits a migration-defined PostgreSQL
detail, the baseline preserves the migration result. No production or
development database was consulted.

The complete executable definition is
[`database/flyway/baseline/V1__initial_baseline.sql`](../../database/flyway/baseline/V1__initial_baseline.sql).
It includes 35 tables, 350 columns, 10 enums, 79 index statements, 34
primary-key indexes, two table-level unique constraints and their backing
indexes, 56 foreign keys, and 17 CHECK constraints (115 catalog indexes in
total). There are no application sequences. The baseline also retains the
single `ShippingSettings` row inserted by the migration chain.

## Tables

`Account`, `AdminAuthThrottle`, `AdminRecoveryCode`, `AuditLog`, `Cart`,
`CartItem`, `Category`, `DeliveryAttempt`, `DeliveryHandover`, `DeliveryZone`,
`DispatchAssignment`, `DispatchRider`, `FulfillmentEvent`,
`InventoryReservation`, `InvoiceAccess`, `Notification`, `Order`, `OrderItem`,
`OrderPackaging`, `Payment`, `PaymentAttempt`, `PaymentProviderEvent`,
`PaymentReconciliationLog`, `PaymentRefund`, `PendingAccount`,
`PickupLocation`, `Product`, `ProductVariant`, `PromotionCampaign`,
`PromotionTarget`, `Session`, `ShippingSettings`, `StorefrontBanner`, `User`,
and `VerificationToken`.

The baseline DDL specifies every column, PostgreSQL type, nullability, and
database default. All table primary keys, migration-defined unique indexes,
ordinary indexes, and foreign keys (including their `ON DELETE` and `ON UPDATE`
actions) are declared there. The `Order_pickupLocationId_idx` index is retained
from its migration even though no index annotation for it appears in the
current Prisma model. PostgreSQL UUID values remain client-generated as in the
Prisma chain; no `uuid` database default or identity/serial sequence is
introduced.

## Enums and PostgreSQL label order

PostgreSQL enum order is preserved from the `ALTER TYPE ... ADD VALUE`
sequence, rather than inferred from the possibly differently ordered Prisma
enum declarations.

| Enum | Labels, in PostgreSQL order |
|---|---|
| `UserRole` | `CUSTOMER`, `ADMIN`, `CATALOG_STAFF`, `INVENTORY_STAFF`, `FULFILLMENT_STAFF`, `FINANCE_STAFF`, `DEMO_ADMIN`, `PACKAGING_STAFF`, `DISPATCH_MANAGER`, `RIDER` |
| `FulfillmentEventStatus` | `PAYMENT_CONFIRMED`, `AWAITING_PROCESSING`, `FORWARD_TO_PACKAGING`, `PACKAGING_IN_PROGRESS`, `READY_FOR_DISPATCH`, `DISPATCH_ASSIGNED`, `DISPATCHED`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`, `DELIVERED`, `DELIVERY_FAILED`, `RESCHEDULED`, `DISPATCH_ACCEPTED` |
| `PackagingStatus` | `ASSIGNED`, `IN_PROGRESS`, `ISSUE_REPORTED`, `COMPLETED`, `READY_FOR_DISPATCH` |
| `DispatchAssignmentStatus` | `ASSIGNED`, `ACCEPTED`, `COLLECTED`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`, `DELIVERED`, `FAILED`, `RESCHEDULED`, `REASSIGNED` |
| `DeliveryAttemptStatus` | `SUCCESSFUL`, `CUSTOMER_UNAVAILABLE`, `INCORRECT_ADDRESS`, `FAILED`, `RESCHEDULED` |
| `PromotionDiscountType` | `PERCENTAGE`, `AMOUNT_OFF` |
| `PromotionCampaignStatus` | `DRAFT`, `PUBLISHED`, `PAUSED`, `WITHDRAWN` |
| `StorefrontBannerType` | `GREETING`, `FESTIVE`, `PROMOTION`, `NEW_PRODUCT`, `ANNOUNCEMENT` |
| `StorefrontBannerPlacement` | `HOME_HERO`, `HOME_ANNOUNCEMENT`, `CATALOG_TOP` |
| `StorefrontBannerStatus` | `DRAFT`, `PUBLISHED`, `PAUSED`, `WITHDRAWN` |

## Migration-defined CHECK constraints

The migration chain adds checks not declared in Prisma's model. All are
installed as validated constraints in the baseline. The delivery-estimate
checks were added `NOT VALID` and explicitly validated later in their source
migration; the final baseline represents that validated state.

| Table | Constraint | Rule |
|---|---|---|
| `ShippingSettings` | `ShippingSettings_freeShippingThreshold_check` | Threshold is at least zero. |
| `ShippingSettings` | `ShippingSettings_valid_delivery_deadline` | Deadline days are between 1 and 30. |
| `PickupLocation` | `PickupLocation_latitude_check` | Latitude is null or in `[-90, 90]`. |
| `PickupLocation` | `PickupLocation_longitude_check` | Longitude is null or in `[-180, 180]`. |
| `DeliveryZone` | `DeliveryZone_estimatedDelivery_days_check` | Minimum is at least 1; maximum is at least minimum and at most 30. |
| `Order` | `Order_estimatedDelivery_days_check` | Both estimate fields are null, or both are present and in the valid range. |
| `PaymentAttempt` | `PaymentAttempt_amount_check` | Amount is positive. |
| `PaymentAttempt` | `PaymentAttempt_receivedAmount_check` | Received amount is null or nonnegative. |
| `PaymentRefund` | `PaymentRefund_amount_check` | Amount is positive. |
| `PromotionCampaign` | `PromotionCampaign_valid_discount` | Percentage is 1–9999 basis points; amount-off is positive. |
| `PromotionCampaign` | `PromotionCampaign_valid_schedule` | Start precedes end. |
| `PromotionTarget` | `PromotionTarget_one_scope` | Exactly one category or product scope is selected, or a product and variant are selected together. |
| `OrderItem` | `OrderItem_nonnegative_promotion_discount` | Promotion discount is nonnegative. |
| `OrderItem` | `OrderItem_promotion_price_snapshot` | Regular unit price is null or equals unit price plus discount. |
| `StorefrontBanner` | `StorefrontBanner_valid_schedule` | Start precedes end. |
| `StorefrontBanner` | `StorefrontBanner_nonnegative_order` | Display order is nonnegative. |
| `StorefrontBanner` | `StorefrontBanner_valid_cta` | CTA label and URL are both null or both present. |

## Partial unique indexes

These are preserved exactly from their migration predicates and are not
expressible as Prisma `@@unique` declarations:

| Index | Key | Predicate |
|---|---|---|
| `PaymentAttempt_one_active_per_order_key` | `PaymentAttempt(orderId)` | `status IN ('initializing', 'pending', 'verified', 'reconciliation_required')` |
| `DispatchAssignment_one_active_per_order_idx` | `DispatchAssignment(orderId)` | `status IN ('ASSIGNED', 'ACCEPTED', 'COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY')` |
| `PromotionTarget_campaign_category_key` | `(campaignId, categoryId)` | `categoryId IS NOT NULL` |
| `PromotionTarget_campaign_product_key` | `(campaignId, productId)` | `productId IS NOT NULL AND variantId IS NULL` |
| `PromotionTarget_campaign_variant_key` | `(campaignId, variantId)` | `variantId IS NOT NULL` |

## Schema and data caveats

- `OrderPackaging.assignedAt` is nullable with `CURRENT_TIMESTAMP` as its
  default after the later `DROP NOT NULL` migration.
- `ShippingSettings.updatedAt` retains its database
  `DEFAULT CURRENT_TIMESTAMP` from table creation, although `@updatedAt` in
  the Prisma model does not express that database default.
- The promotions, storefront, fulfillment, dispatch, delivery-attempt, and
  handover timestamps retain their migration-defined `TIMESTAMPTZ(3)` types
  even where the Prisma model omits the native type annotation.
- The initial migration inserts the default `ShippingSettings` record; the
  baseline preserves this one row. The last migration updates category data.
  With an empty database there are no category rows to update, so no category
  data is invented in the baseline.
- There are no application triggers, stored procedures, views, or sequences
  in the 23 migrations.

