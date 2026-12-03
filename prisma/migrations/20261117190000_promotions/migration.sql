CREATE TYPE "PromotionDiscountType" AS ENUM ('PERCENTAGE', 'AMOUNT_OFF');
CREATE TYPE "PromotionCampaignStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'PAUSED', 'WITHDRAWN');

CREATE TABLE "PromotionCampaign" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "discountType" "PromotionDiscountType" NOT NULL,
    "discountValue" INTEGER NOT NULL,
    "status" "PromotionCampaignStatus" NOT NULL DEFAULT 'DRAFT',
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PromotionCampaign_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PromotionCampaign_valid_discount" CHECK (
        ("discountType" = 'PERCENTAGE' AND "discountValue" BETWEEN 1 AND 9999)
        OR ("discountType" = 'AMOUNT_OFF' AND "discountValue" > 0)
    ),
    CONSTRAINT "PromotionCampaign_valid_schedule" CHECK ("startsAt" < "endsAt")
);

CREATE TABLE "PromotionTarget" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "categoryId" UUID,
    "productId" UUID,
    "variantId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromotionTarget_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PromotionTarget_one_scope" CHECK (
        ("categoryId" IS NOT NULL AND "productId" IS NULL AND "variantId" IS NULL)
        OR ("categoryId" IS NULL AND "productId" IS NOT NULL)
    )
);

ALTER TABLE "OrderItem"
    ADD COLUMN "regularUnitPrice" INTEGER,
    ADD COLUMN "promotionDiscount" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "promotionCampaignId" UUID,
    ADD COLUMN "promotionCampaignName" TEXT,
    ADD CONSTRAINT "OrderItem_nonnegative_promotion_discount" CHECK ("promotionDiscount" >= 0),
    ADD CONSTRAINT "OrderItem_promotion_price_snapshot" CHECK (
        "regularUnitPrice" IS NULL
        OR "regularUnitPrice" = "unitPrice" + "promotionDiscount"
    );

CREATE INDEX "PromotionCampaign_status_startsAt_endsAt_idx"
    ON "PromotionCampaign"("status", "startsAt", "endsAt");
CREATE INDEX "PromotionTarget_categoryId_idx" ON "PromotionTarget"("categoryId");
CREATE INDEX "PromotionTarget_productId_idx" ON "PromotionTarget"("productId");
CREATE INDEX "PromotionTarget_variantId_idx" ON "PromotionTarget"("variantId");
CREATE INDEX "PromotionTarget_campaignId_idx" ON "PromotionTarget"("campaignId");

CREATE UNIQUE INDEX "PromotionTarget_campaign_category_key"
    ON "PromotionTarget"("campaignId", "categoryId")
    WHERE "categoryId" IS NOT NULL;
CREATE UNIQUE INDEX "PromotionTarget_campaign_product_key"
    ON "PromotionTarget"("campaignId", "productId")
    WHERE "productId" IS NOT NULL AND "variantId" IS NULL;
CREATE UNIQUE INDEX "PromotionTarget_campaign_variant_key"
    ON "PromotionTarget"("campaignId", "variantId")
    WHERE "variantId" IS NOT NULL;

ALTER TABLE "PromotionTarget"
    ADD CONSTRAINT "PromotionTarget_campaignId_fkey"
    FOREIGN KEY ("campaignId") REFERENCES "PromotionCampaign"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PromotionTarget"
    ADD CONSTRAINT "PromotionTarget_categoryId_fkey"
    FOREIGN KEY ("categoryId") REFERENCES "Category"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PromotionTarget"
    ADD CONSTRAINT "PromotionTarget_productId_fkey"
    FOREIGN KEY ("productId") REFERENCES "Product"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PromotionTarget"
    ADD CONSTRAINT "PromotionTarget_variantId_fkey"
    FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrderItem"
    ADD CONSTRAINT "OrderItem_promotionCampaignId_fkey"
    FOREIGN KEY ("promotionCampaignId") REFERENCES "PromotionCampaign"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;
