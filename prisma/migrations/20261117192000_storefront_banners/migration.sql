CREATE TYPE "StorefrontBannerType" AS ENUM (
    'GREETING',
    'FESTIVE',
    'PROMOTION',
    'NEW_PRODUCT',
    'ANNOUNCEMENT'
);
CREATE TYPE "StorefrontBannerPlacement" AS ENUM (
    'HOME_HERO',
    'HOME_ANNOUNCEMENT',
    'CATALOG_TOP'
);
CREATE TYPE "StorefrontBannerStatus" AS ENUM (
    'DRAFT',
    'PUBLISHED',
    'PAUSED',
    'WITHDRAWN'
);

CREATE TABLE "StorefrontBanner" (
    "id" UUID NOT NULL,
    "headline" TEXT NOT NULL,
    "description" TEXT,
    "type" "StorefrontBannerType" NOT NULL,
    "imageUrl" TEXT,
    "backgroundColor" TEXT,
    "ctaLabel" TEXT,
    "ctaUrl" TEXT,
    "placement" "StorefrontBannerPlacement" NOT NULL,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "status" "StorefrontBannerStatus" NOT NULL DEFAULT 'DRAFT',
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "StorefrontBanner_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "StorefrontBanner_valid_schedule" CHECK ("startsAt" < "endsAt"),
    CONSTRAINT "StorefrontBanner_nonnegative_order" CHECK ("displayOrder" >= 0),
    CONSTRAINT "StorefrontBanner_valid_cta" CHECK (
        ("ctaLabel" IS NULL AND "ctaUrl" IS NULL)
        OR ("ctaLabel" IS NOT NULL AND "ctaUrl" IS NOT NULL)
    )
);

CREATE INDEX "StorefrontBanner_status_placement_startsAt_endsAt_displayOrder_idx"
    ON "StorefrontBanner"("status", "placement", "startsAt", "endsAt", "displayOrder");
