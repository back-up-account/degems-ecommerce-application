# Promotions and storefront banners

This feature extends the existing Product, ProductVariant, cart, quote, order, Admin UI, and public catalogue flows. It does not create another product or order model.

## Pricing rules

- `Product.price` and optional `ProductVariant.price` remain the regular selling prices, stored in integer kobo.
- `Product.compareAtPrice` remains an informational reference price. It is not a campaign and does not change checkout totals.
- `PromotionCampaign` stores a percentage discount in basis points or a fixed discount in kobo. `PromotionTarget` selects a catalogue/category, product, or active variant.
- The shared `apps/api/src/lib/pricing.ts` loader and calculator apply published campaigns only when `startsAt <= server time < endsAt`. Percentage calculations floor to whole kobo. An invalid discount that does not reduce a price or would reduce it to zero is rejected.
- Campaign publication rejects a schedule that overlaps another published campaign for any affected product/variant. Publication checks current target prices; product creation and editing also reject changes that would invalidate any published current/future campaign.
- Campaign prices are recalculated by the API for catalogue data, cart reads, quote creation, and transactional order creation. The order item retains its charged `unitPrice`, regular price, discount amount, campaign ID, and campaign-name snapshot. A stale signed quote is rejected by the existing checkout validation.
- The storefront shows regular and effective prices, a discount label, cart line totals, and the campaign name. Variant prices update when a shopper selects an option.

## Campaign workflow

1. In `/admin`, choose **Promotional campaigns** and create a draft.
2. Choose a percentage or fixed-NGN amount, effective start/end times, and one or more category, product, or active variant targets.
3. Use **Preview prices** to review illustrative results. The server is authoritative and rechecks every eligible price at publication time.
4. Save the draft. It remains invisible and has no pricing effect.
5. An owner `ADMIN` publishes the campaign. Catalog staff can create and edit only draft or paused campaigns; they cannot publish, pause, or withdraw.
6. An owner can pause a published campaign to stop future prices immediately, or withdraw it. A paused campaign can be edited and republished; withdrawn campaigns are terminal.

Periods are start-inclusive and end-exclusive. An expired record may retain `PUBLISHED` status, but it no longer influences customer prices. Schedule conflicts are evaluated against published campaigns whose periods overlap, including future scheduled periods. Adjacent periods do not overlap. Multiple targets inside one campaign are treated as a single discount, not stacked discounts.

## Banner workflow

1. In `/admin`, choose **Banners & announcements** and create a draft.
2. Select an announcement type, headline/description, optional HTTPS image, optional background color, CTA, placement, display order, and schedule.
3. Upload images through the existing S3/ImageKit product-image service or provide an HTTPS URL. The API validates the image URL and restricts CTA destinations to a local path or HTTPS URL.
4. Preview the draft, then save it. Drafts and paused banners are excluded from the public endpoint.
5. An owner `ADMIN` publishes, pauses, or withdraws content. Catalog staff can manage drafts but not publish them.

The public `GET /api/banners?placement=...` endpoint serves only published banners whose server-time window is active. Supported placements:

- `HOME_HERO` — above the homepage hero section
- `HOME_ANNOUNCEMENT` — between the homepage hero and product collection
- `CATALOG_TOP` — above the product catalogue

The storefront requests these placements without caching. Each response is limited to six banners ordered by `displayOrder`, then creation time. Expired banners are hidden automatically; their admin status is derived as expired without a background job.

## APIs and authorization

- `GET/POST/PATCH /api/admin/promotions` — campaign list, draft creation, draft updates, and owner-only publish/pause/withdraw.
- `GET/POST/PATCH /api/admin/banners` — banner list, draft creation, draft updates, and owner-only publish/pause/withdraw.
- `GET /api/banners?placement=HOME_HERO|HOME_ANNOUNCEMENT|CATALOG_TOP` — public scheduled content.
- Existing `GET /api/catalog/products`, cart, quote, and order APIs use the shared pricing engine; clients cannot supply an authoritative discount amount.
- `campaigns.manage` and `banners.manage` permit catalog staff and the isolated demo admin to manage drafts. `campaigns.publish` and `banners.publish` are restricted to owner `ADMIN`. Permission checks are enforced at the API boundary.
- Creation, edits, and status changes are written to `AuditLog`.

## Database and rollout

The feature adds:

- `20261117190000_promotions`: campaign/target tables and enums, plus additive order-item pricing snapshots.
- `20261117192000_storefront_banners`: banner table and enums.

Generate Prisma Client, review the migration target and take a verified backup, then deploy the migrations once using the documented deployment process (`npm run db:generate` followed by `npm run db:migrate`). Do not use `db:push` for this change and do not apply migrations to an unverified production or shared database. If the migrations have not been applied, campaign/banner APIs cannot operate against a database missing these tables.

No new environment variables are required. Banner uploads reuse the existing server-side S3/ImageKit configuration. Publishing campaigns and banners requires an owner account with MFA; payment settings and the manual bank-transfer workflow are unchanged.

## Validation and limitations

Unit coverage verifies kobo rounding, fixed discount bounds, and catalogue/product/variant target matching. Workspace TypeScript checks and unit tests do not replace database-backed integration tests for transaction isolation, migration deployment, or the end-to-end Admin-to-storefront flow. Run `npm run test:integration` only with `TEST_DATABASE_URL` pointed at a dedicated disposable test database. Do not claim production readiness until the migrations, integration tests, and Admin/storefront browser review have passed in staging.
