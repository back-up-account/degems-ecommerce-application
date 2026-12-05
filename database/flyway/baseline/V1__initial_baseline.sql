-- Enum labels retain the PostgreSQL ordering produced by the ordered Prisma migrations.
CREATE TYPE "UserRole" AS ENUM ('CUSTOMER', 'ADMIN', 'CATALOG_STAFF', 'INVENTORY_STAFF', 'FULFILLMENT_STAFF', 'FINANCE_STAFF', 'DEMO_ADMIN', 'PACKAGING_STAFF', 'DISPATCH_MANAGER', 'RIDER');

-- CreateEnum
CREATE TYPE "FulfillmentEventStatus" AS ENUM ('PAYMENT_CONFIRMED', 'AWAITING_PROCESSING', 'FORWARD_TO_PACKAGING', 'PACKAGING_IN_PROGRESS', 'READY_FOR_DISPATCH', 'DISPATCH_ASSIGNED', 'DISPATCHED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'DELIVERY_FAILED', 'RESCHEDULED', 'DISPATCH_ACCEPTED');

-- CreateEnum
CREATE TYPE "PackagingStatus" AS ENUM ('ASSIGNED', 'IN_PROGRESS', 'ISSUE_REPORTED', 'COMPLETED', 'READY_FOR_DISPATCH');

-- CreateEnum
CREATE TYPE "DispatchAssignmentStatus" AS ENUM ('ASSIGNED', 'ACCEPTED', 'COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY', 'DELIVERED', 'FAILED', 'RESCHEDULED', 'REASSIGNED');

-- CreateEnum
CREATE TYPE "DeliveryAttemptStatus" AS ENUM ('SUCCESSFUL', 'CUSTOMER_UNAVAILABLE', 'INCORRECT_ADDRESS', 'FAILED', 'RESCHEDULED');

-- CreateEnum
CREATE TYPE "PromotionDiscountType" AS ENUM ('PERCENTAGE', 'AMOUNT_OFF');

-- CreateEnum
CREATE TYPE "PromotionCampaignStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'PAUSED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "StorefrontBannerType" AS ENUM ('GREETING', 'FESTIVE', 'PROMOTION', 'NEW_PRODUCT', 'ANNOUNCEMENT');

-- CreateEnum
CREATE TYPE "StorefrontBannerPlacement" AS ENUM ('HOME_HERO', 'HOME_ANNOUNCEMENT', 'CATALOG_TOP');

-- CreateEnum
CREATE TYPE "StorefrontBannerStatus" AS ENUM ('DRAFT', 'PUBLISHED', 'PAUSED', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "User" (
    "id" UUID NOT NULL,
    "name" TEXT,
    "email" TEXT NOT NULL,
    "emailVerified" TIMESTAMP(3),
    "password" TEXT,
    "image" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'CUSTOMER',
    "isDemo" BOOLEAN NOT NULL DEFAULT false,
    "disabledAt" TIMESTAMP(3),
    "staffSetupRequired" BOOLEAN NOT NULL DEFAULT false,
    "staffSetupExpiresAt" TIMESTAMP(3),
    "authVersion" INTEGER NOT NULL DEFAULT 0,
    "mfaSecret" TEXT,
    "mfaEnabledAt" TIMESTAMP(3),
    "mfaLastStep" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdminAuthThrottle" (
    "userId" UUID NOT NULL,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "windowStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedUntil" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdminAuthThrottle_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "AdminRecoveryCode" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "usedAt" TIMESTAMP(3),

    CONSTRAINT "AdminRecoveryCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Account" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "providerAccountId" TEXT NOT NULL,
    "refresh_token" TEXT,
    "access_token" TEXT,
    "expires_at" INTEGER,
    "token_type" TEXT,
    "scope" TEXT,
    "id_token" TEXT,
    "session_state" TEXT,

    CONSTRAINT "Account_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" UUID NOT NULL,
    "sessionToken" TEXT NOT NULL,
    "userId" UUID NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VerificationToken" (
    "identifier" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL
);

-- CreateTable
CREATE TABLE "PendingAccount" (
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PendingAccount_pkey" PRIMARY KEY ("email")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Product" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "shortDescription" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "compareAtPrice" INTEGER,
    "image" TEXT NOT NULL,
    "gallery" JSONB,
    "subcategory" TEXT,
    "sku" TEXT NOT NULL,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "categoryId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Product_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Cart" (
    "id" UUID NOT NULL,
    "guestToken" TEXT,
    "userId" UUID,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryZone" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "deliveryFee" INTEGER NOT NULL,
    "estimatedDeliveryEnabled" BOOLEAN NOT NULL DEFAULT false,
    "estimatedDeliveryMinBusinessDays" INTEGER NOT NULL DEFAULT 2,
    "estimatedDeliveryMaxBusinessDays" INTEGER NOT NULL DEFAULT 3,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DeliveryZone_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ShippingSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "freeShippingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "pickupStationsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "freeShippingThreshold" INTEGER NOT NULL DEFAULT 5000000,
    "deliveryDeadlineDays" INTEGER NOT NULL DEFAULT 3,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShippingSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PickupLocation" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "instructions" TEXT,
    "openingHours" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PickupLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartItem" (
    "id" UUID NOT NULL,
    "cartId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "variantId" UUID,
    "lineKey" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CartItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductVariant" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "sku" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "attributes" JSONB,
    "price" INTEGER,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductVariant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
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

    CONSTRAINT "PromotionCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PromotionTarget" (
    "id" UUID NOT NULL,
    "campaignId" UUID NOT NULL,
    "categoryId" UUID,
    "productId" UUID,
    "variantId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PromotionTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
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

    CONSTRAINT "StorefrontBanner_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Order" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "cartId" UUID,
    "idempotencyKey" TEXT,
    "customerName" TEXT,
    "customerEmail" TEXT,
    "customerPhone" TEXT,
    "deliveryMethod" TEXT,
    "deliveryFee" INTEGER NOT NULL DEFAULT 0,
    "deliveryZoneId" UUID,
    "deliveryZoneName" TEXT,
    "deliveryAddress" TEXT,
    "estimatedDeliveryMinBusinessDays" INTEGER,
    "estimatedDeliveryMaxBusinessDays" INTEGER,
    "pickupLocationId" UUID,
    "pickupLocationSnapshot" JSONB,
    "deliveryDeadlineAt" TIMESTAMPTZ(3),
    "dispatchProvider" TEXT,
    "dispatchReference" TEXT,
    "cancellationReason" TEXT,
    "cancelledAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'pending',
    "total" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "productId" UUID,
    "variantId" UUID,
    "variantName" TEXT,
    "name" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" INTEGER NOT NULL,
    "regularUnitPrice" INTEGER,
    "promotionDiscount" INTEGER NOT NULL DEFAULT 0,
    "promotionCampaignId" UUID,
    "promotionCampaignName" TEXT,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryReservation" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "variantId" UUID,
    "lineKey" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "releasedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InvoiceAccess" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvoiceAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FulfillmentEvent" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "sourceAuditLogId" UUID,
    "status" "FulfillmentEventStatus" NOT NULL,
    "customerVisible" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "actorId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FulfillmentEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderPackaging" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "assignedStaffId" UUID,
    "status" "PackagingStatus" NOT NULL DEFAULT 'ASSIGNED',
    "issueNote" TEXT,
    "assignedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "readyAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderPackaging_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "OrderPackaging_orderId_key" UNIQUE ("orderId")
);

-- CreateTable
CREATE TABLE "DispatchRider" (
    "id" UUID NOT NULL,
    "userId" UUID,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "vehicleType" TEXT,
    "vehiclePlate" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DispatchRider_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DispatchAssignment" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "riderId" UUID NOT NULL,
    "assignedById" UUID NOT NULL,
    "status" "DispatchAssignmentStatus" NOT NULL DEFAULT 'ASSIGNED',
    "dispatchAt" TIMESTAMPTZ(3),
    "acceptedAt" TIMESTAMPTZ(3),
    "collectedAt" TIMESTAMPTZ(3),
    "deliveredAt" TIMESTAMPTZ(3),
    "reassignedFrom" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DispatchAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryAttempt" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "riderId" UUID,
    "actorId" UUID,
    "status" "DeliveryAttemptStatus" NOT NULL,
    "note" TEXT,
    "rescheduledAt" TIMESTAMPTZ(3),
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryHandover" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "actorId" UUID,
    "recipientName" TEXT,
    "confirmationCodeHash" TEXT,
    "proofReference" TEXT,
    "handedOverAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryHandover_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeliveryHandover_orderId_key" UNIQUE ("orderId")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "method" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "amount" INTEGER NOT NULL,
    "provider" TEXT,
    "bankTransferReference" TEXT,
    "confirmedAt" TIMESTAMP(3),
    "confirmedById" UUID,
    "refundReference" TEXT,
    "refundedAt" TIMESTAMP(3),
    "refundedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAttempt" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "providerTransactionId" TEXT,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "receivedAmount" INTEGER,
    "receivedCurrency" TEXT,
    "providerPaidAt" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'initializing',
    "authorizationUrl" TEXT,
    "accessCode" TEXT,
    "lastInitializationAttemptAt" TIMESTAMP(3),
    "lastVerifiedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentProviderEvent" (
    "id" UUID NOT NULL,
    "paymentId" UUID,
    "attemptId" UUID,
    "provider" TEXT NOT NULL,
    "eventHash" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "reference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'received',
    "payloadSummary" JSONB,
    "processingError" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentProviderEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentReconciliationLog" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "attemptId" UUID,
    "actorId" UUID,
    "action" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentReconciliationLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentRefund" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "attemptId" UUID,
    "initiatedById" UUID,
    "provider" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "providerRefundId" TEXT,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'NGN',
    "status" TEXT NOT NULL DEFAULT 'pending',
    "providerStatus" TEXT,
    "failureMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "PaymentRefund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "orderId" UUID,
    "eventType" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "recipient" TEXT,
    "payload" JSONB,
    "secretPayload" TEXT,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lockedAt" TIMESTAMP(3),
    "sentAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorId" UUID,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "AdminAuthThrottle_lockedUntil_idx" ON "AdminAuthThrottle"("lockedUntil");

-- CreateIndex
CREATE UNIQUE INDEX "AdminRecoveryCode_tokenHash_key" ON "AdminRecoveryCode"("tokenHash");

-- CreateIndex
CREATE INDEX "AdminRecoveryCode_userId_usedAt_idx" ON "AdminRecoveryCode"("userId", "usedAt");

-- CreateIndex
CREATE UNIQUE INDEX "Account_provider_providerAccountId_key" ON "Account"("provider", "providerAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_sessionToken_key" ON "Session"("sessionToken");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_token_key" ON "VerificationToken"("token");

-- CreateIndex
CREATE UNIQUE INDEX "VerificationToken_identifier_token_key" ON "VerificationToken"("identifier", "token");

-- CreateIndex
CREATE INDEX "PendingAccount_expiresAt_idx" ON "PendingAccount"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_key" ON "Category"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Product_slug_key" ON "Product"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "Product_sku_key" ON "Product"("sku");

-- CreateIndex
CREATE INDEX "Product_published_featured_createdAt_idx" ON "Product"("published", "featured", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_guestToken_key" ON "Cart"("guestToken");

-- CreateIndex
CREATE UNIQUE INDEX "Cart_userId_key" ON "Cart"("userId");

-- CreateIndex
CREATE INDEX "Cart_expiresAt_idx" ON "Cart"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryZone_name_key" ON "DeliveryZone"("name");

-- CreateIndex
CREATE INDEX "DeliveryZone_active_name_idx" ON "DeliveryZone"("active", "name");

-- CreateIndex
CREATE UNIQUE INDEX "PickupLocation_name_key" ON "PickupLocation"("name");

-- CreateIndex
CREATE INDEX "PickupLocation_active_name_idx" ON "PickupLocation"("active", "name");

-- CreateIndex
CREATE INDEX "CartItem_productId_idx" ON "CartItem"("productId");

-- CreateIndex
CREATE INDEX "CartItem_variantId_idx" ON "CartItem"("variantId");

-- CreateIndex
CREATE UNIQUE INDEX "CartItem_cartId_lineKey_key" ON "CartItem"("cartId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "ProductVariant_sku_key" ON "ProductVariant"("sku");

-- CreateIndex
CREATE INDEX "ProductVariant_productId_idx" ON "ProductVariant"("productId");

-- CreateIndex
CREATE INDEX "PromotionCampaign_status_startsAt_endsAt_idx" ON "PromotionCampaign"("status", "startsAt", "endsAt");

-- CreateIndex
CREATE INDEX "PromotionTarget_categoryId_idx" ON "PromotionTarget"("categoryId");

-- CreateIndex
CREATE INDEX "PromotionTarget_productId_idx" ON "PromotionTarget"("productId");

-- CreateIndex
CREATE INDEX "PromotionTarget_variantId_idx" ON "PromotionTarget"("variantId");

-- CreateIndex
CREATE INDEX "PromotionTarget_campaignId_idx" ON "PromotionTarget"("campaignId");

-- CreateIndex
CREATE INDEX "StorefrontBanner_status_placement_startsAt_endsAt_displayOrder_" ON "StorefrontBanner"("status", "placement", "startsAt", "endsAt", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Order_idempotencyKey_key" ON "Order"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Order_status_expiresAt_idx" ON "Order"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "Order_deliveryDeadlineAt_status_idx" ON "Order"("deliveryDeadlineAt", "status");

-- CreateIndex
CREATE INDEX "Order_pickupLocationId_idx" ON "Order"("pickupLocationId");

-- CreateIndex
CREATE INDEX "InventoryReservation_variantId_idx" ON "InventoryReservation"("variantId");

-- CreateIndex
CREATE INDEX "InventoryReservation_expiresAt_releasedAt_idx" ON "InventoryReservation"("expiresAt", "releasedAt");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryReservation_orderId_lineKey_key" ON "InventoryReservation"("orderId", "lineKey");

-- CreateIndex
CREATE UNIQUE INDEX "InvoiceAccess_tokenHash_key" ON "InvoiceAccess"("tokenHash");

-- CreateIndex
CREATE INDEX "InvoiceAccess_orderId_createdAt_idx" ON "InvoiceAccess"("orderId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "FulfillmentEvent_sourceAuditLogId_key" ON "FulfillmentEvent"("sourceAuditLogId");

-- CreateIndex
CREATE INDEX "FulfillmentEvent_orderId_createdAt_idx" ON "FulfillmentEvent"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "FulfillmentEvent_status_createdAt_idx" ON "FulfillmentEvent"("status", "createdAt");

-- CreateIndex
CREATE INDEX "OrderPackaging_status_assignedAt_idx" ON "OrderPackaging"("status", "assignedAt");

-- CreateIndex
CREATE INDEX "OrderPackaging_assignedStaffId_status_idx" ON "OrderPackaging"("assignedStaffId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DispatchRider_userId_key" ON "DispatchRider"("userId");

-- CreateIndex
CREATE INDEX "DispatchRider_active_name_idx" ON "DispatchRider"("active", "name");

-- CreateIndex
CREATE INDEX "DispatchAssignment_orderId_createdAt_idx" ON "DispatchAssignment"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "DispatchAssignment_riderId_status_idx" ON "DispatchAssignment"("riderId", "status");

-- CreateIndex
CREATE INDEX "DispatchAssignment_assignedById_createdAt_idx" ON "DispatchAssignment"("assignedById", "createdAt");

-- CreateIndex
CREATE INDEX "DeliveryAttempt_orderId_occurredAt_idx" ON "DeliveryAttempt"("orderId", "occurredAt");

-- CreateIndex
CREATE INDEX "DeliveryAttempt_riderId_occurredAt_idx" ON "DeliveryAttempt"("riderId", "occurredAt");

-- CreateIndex
CREATE INDEX "DeliveryHandover_actorId_handedOverAt_idx" ON "DeliveryHandover"("actorId", "handedOverAt");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_orderId_key" ON "Payment"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_reference_key" ON "Payment"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_bankTransferReference_key" ON "Payment"("bankTransferReference");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_refundReference_key" ON "Payment"("refundReference");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_reference_key" ON "PaymentAttempt"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_providerTransactionId_key" ON "PaymentAttempt"("providerTransactionId");

-- CreateIndex
CREATE INDEX "PaymentAttempt_orderId_createdAt_idx" ON "PaymentAttempt"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentAttempt_provider_status_lastVerifiedAt_idx" ON "PaymentAttempt"("provider", "status", "lastVerifiedAt");

-- CreateIndex
CREATE INDEX "PaymentProviderEvent_provider_status_receivedAt_idx" ON "PaymentProviderEvent"("provider", "status", "receivedAt");

-- CreateIndex
CREATE INDEX "PaymentProviderEvent_paymentId_receivedAt_idx" ON "PaymentProviderEvent"("paymentId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentProviderEvent_provider_eventHash_key" ON "PaymentProviderEvent"("provider", "eventHash");

-- CreateIndex
CREATE INDEX "PaymentReconciliationLog_orderId_createdAt_idx" ON "PaymentReconciliationLog"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentReconciliationLog_paymentId_createdAt_idx" ON "PaymentReconciliationLog"("paymentId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentReconciliationLog_action_result_createdAt_idx" ON "PaymentReconciliationLog"("action", "result", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRefund_reference_key" ON "PaymentRefund"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRefund_providerRefundId_key" ON "PaymentRefund"("providerRefundId");

-- CreateIndex
CREATE INDEX "PaymentRefund_paymentId_createdAt_idx" ON "PaymentRefund"("paymentId", "createdAt");

-- CreateIndex
CREATE INDEX "PaymentRefund_provider_status_updatedAt_idx" ON "PaymentRefund"("provider", "status", "updatedAt");

-- CreateIndex
CREATE INDEX "Notification_status_availableAt_createdAt_idx" ON "Notification"("status", "availableAt", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_orderId_createdAt_idx" ON "Notification"("orderId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_createdAt_idx" ON "AuditLog"("entityType", "entityId", "createdAt");

-- AddForeignKey
ALTER TABLE "AdminAuthThrottle" ADD CONSTRAINT "AdminAuthThrottle_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdminRecoveryCode" ADD CONSTRAINT "AdminRecoveryCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Account" ADD CONSTRAINT "Account_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductVariant" ADD CONSTRAINT "ProductVariant_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionTarget" ADD CONSTRAINT "PromotionTarget_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "PromotionCampaign"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionTarget" ADD CONSTRAINT "PromotionTarget_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionTarget" ADD CONSTRAINT "PromotionTarget_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PromotionTarget" ADD CONSTRAINT "PromotionTarget_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_deliveryZoneId_fkey" FOREIGN KEY ("deliveryZoneId") REFERENCES "DeliveryZone"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Order" ADD CONSTRAINT "Order_pickupLocationId_fkey" FOREIGN KEY ("pickupLocationId") REFERENCES "PickupLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_promotionCampaignId_fkey" FOREIGN KEY ("promotionCampaignId") REFERENCES "PromotionCampaign"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryReservation" ADD CONSTRAINT "InventoryReservation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryReservation" ADD CONSTRAINT "InventoryReservation_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryReservation" ADD CONSTRAINT "InventoryReservation_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ProductVariant"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InvoiceAccess" ADD CONSTRAINT "InvoiceAccess_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FulfillmentEvent" ADD CONSTRAINT "FulfillmentEvent_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FulfillmentEvent" ADD CONSTRAINT "FulfillmentEvent_sourceAuditLogId_fkey" FOREIGN KEY ("sourceAuditLogId") REFERENCES "AuditLog"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FulfillmentEvent" ADD CONSTRAINT "FulfillmentEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPackaging" ADD CONSTRAINT "OrderPackaging_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderPackaging" ADD CONSTRAINT "OrderPackaging_assignedStaffId_fkey" FOREIGN KEY ("assignedStaffId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchRider" ADD CONSTRAINT "DispatchRider_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchAssignment" ADD CONSTRAINT "DispatchAssignment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchAssignment" ADD CONSTRAINT "DispatchAssignment_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "DispatchRider"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DispatchAssignment" ADD CONSTRAINT "DispatchAssignment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryAttempt" ADD CONSTRAINT "DeliveryAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryAttempt" ADD CONSTRAINT "DeliveryAttempt_riderId_fkey" FOREIGN KEY ("riderId") REFERENCES "DispatchRider"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryAttempt" ADD CONSTRAINT "DeliveryAttempt_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryHandover" ADD CONSTRAINT "DeliveryHandover_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryHandover" ADD CONSTRAINT "DeliveryHandover_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_confirmedById_fkey" FOREIGN KEY ("confirmedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_refundedById_fkey" FOREIGN KEY ("refundedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProviderEvent" ADD CONSTRAINT "PaymentProviderEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentProviderEvent" ADD CONSTRAINT "PaymentProviderEvent_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReconciliationLog" ADD CONSTRAINT "PaymentReconciliationLog_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReconciliationLog" ADD CONSTRAINT "PaymentReconciliationLog_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReconciliationLog" ADD CONSTRAINT "PaymentReconciliationLog_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentReconciliationLog" ADD CONSTRAINT "PaymentReconciliationLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Check constraints added outside the Prisma data model by migrations 14-20.
ALTER TABLE "ShippingSettings"
    ADD CONSTRAINT "ShippingSettings_freeShippingThreshold_check"
    CHECK ("freeShippingThreshold" >= 0);

ALTER TABLE "ShippingSettings"
    ADD CONSTRAINT "ShippingSettings_valid_delivery_deadline"
    CHECK ("deliveryDeadlineDays" BETWEEN 1 AND 30);

ALTER TABLE "PickupLocation"
    ADD CONSTRAINT "PickupLocation_latitude_check"
    CHECK ("latitude" IS NULL OR ("latitude" >= -90 AND "latitude" <= 90));

ALTER TABLE "PickupLocation"
    ADD CONSTRAINT "PickupLocation_longitude_check"
    CHECK ("longitude" IS NULL OR ("longitude" >= -180 AND "longitude" <= 180));

ALTER TABLE "DeliveryZone"
    ADD CONSTRAINT "DeliveryZone_estimatedDelivery_days_check"
    CHECK (
        "estimatedDeliveryMinBusinessDays" >= 1
        AND "estimatedDeliveryMaxBusinessDays" >= "estimatedDeliveryMinBusinessDays"
        AND "estimatedDeliveryMaxBusinessDays" <= 30
    );

ALTER TABLE "Order"
    ADD CONSTRAINT "Order_estimatedDelivery_days_check"
    CHECK (
        ("estimatedDeliveryMinBusinessDays" IS NULL AND "estimatedDeliveryMaxBusinessDays" IS NULL)
        OR (
            "estimatedDeliveryMinBusinessDays" IS NOT NULL
            AND "estimatedDeliveryMaxBusinessDays" IS NOT NULL
            AND "estimatedDeliveryMinBusinessDays" >= 1
            AND "estimatedDeliveryMaxBusinessDays" >= "estimatedDeliveryMinBusinessDays"
            AND "estimatedDeliveryMaxBusinessDays" <= 30
        )
    );

ALTER TABLE "PaymentAttempt"
    ADD CONSTRAINT "PaymentAttempt_amount_check"
    CHECK ("amount" > 0);

ALTER TABLE "PaymentAttempt"
    ADD CONSTRAINT "PaymentAttempt_receivedAmount_check"
    CHECK ("receivedAmount" IS NULL OR "receivedAmount" >= 0);

ALTER TABLE "PaymentRefund"
    ADD CONSTRAINT "PaymentRefund_amount_check"
    CHECK ("amount" > 0);

ALTER TABLE "PromotionCampaign"
    ADD CONSTRAINT "PromotionCampaign_valid_discount"
    CHECK (
        ("discountType" = 'PERCENTAGE' AND "discountValue" BETWEEN 1 AND 9999)
        OR ("discountType" = 'AMOUNT_OFF' AND "discountValue" > 0)
    );

ALTER TABLE "PromotionCampaign"
    ADD CONSTRAINT "PromotionCampaign_valid_schedule"
    CHECK ("startsAt" < "endsAt");

ALTER TABLE "PromotionTarget"
    ADD CONSTRAINT "PromotionTarget_one_scope"
    CHECK (
        ("categoryId" IS NOT NULL AND "productId" IS NULL AND "variantId" IS NULL)
        OR ("categoryId" IS NULL AND "productId" IS NOT NULL)
    );

ALTER TABLE "OrderItem"
    ADD CONSTRAINT "OrderItem_nonnegative_promotion_discount"
    CHECK ("promotionDiscount" >= 0);

ALTER TABLE "OrderItem"
    ADD CONSTRAINT "OrderItem_promotion_price_snapshot"
    CHECK (
        "regularUnitPrice" IS NULL
        OR "regularUnitPrice" = "unitPrice" + "promotionDiscount"
    );

ALTER TABLE "StorefrontBanner"
    ADD CONSTRAINT "StorefrontBanner_valid_schedule"
    CHECK ("startsAt" < "endsAt");

ALTER TABLE "StorefrontBanner"
    ADD CONSTRAINT "StorefrontBanner_nonnegative_order"
    CHECK ("displayOrder" >= 0);

ALTER TABLE "StorefrontBanner"
    ADD CONSTRAINT "StorefrontBanner_valid_cta"
    CHECK (
        ("ctaLabel" IS NULL AND "ctaUrl" IS NULL)
        OR ("ctaLabel" IS NOT NULL AND "ctaUrl" IS NOT NULL)
    );

-- Partial indexes are migration-defined invariants and are not represented in Prisma schema.prisma.
CREATE UNIQUE INDEX "PaymentAttempt_one_active_per_order_key"
    ON "PaymentAttempt"("orderId")
    WHERE "status" IN ('initializing', 'pending', 'verified', 'reconciliation_required');

CREATE UNIQUE INDEX "DispatchAssignment_one_active_per_order_idx"
    ON "DispatchAssignment"("orderId")
    WHERE "status" IN ('ASSIGNED', 'ACCEPTED', 'COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY');

CREATE UNIQUE INDEX "PromotionTarget_campaign_category_key"
    ON "PromotionTarget"("campaignId", "categoryId")
    WHERE "categoryId" IS NOT NULL;

CREATE UNIQUE INDEX "PromotionTarget_campaign_product_key"
    ON "PromotionTarget"("campaignId", "productId")
    WHERE "productId" IS NOT NULL AND "variantId" IS NULL;

CREATE UNIQUE INDEX "PromotionTarget_campaign_variant_key"
    ON "PromotionTarget"("campaignId", "variantId")
    WHERE "variantId" IS NOT NULL;

-- Migration 14 inserts this default settings row on an empty installation.
INSERT INTO "ShippingSettings" ("id", "freeShippingEnabled", "pickupStationsEnabled", "freeShippingThreshold")
VALUES (1, false, false, 5000000);
