ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'PACKAGING_STAFF';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'DISPATCH_MANAGER';
ALTER TYPE "UserRole" ADD VALUE IF NOT EXISTS 'RIDER';

CREATE TYPE "FulfillmentEventStatus" AS ENUM (
  'PAYMENT_CONFIRMED',
  'AWAITING_PROCESSING',
  'FORWARD_TO_PACKAGING',
  'PACKAGING_IN_PROGRESS',
  'READY_FOR_DISPATCH',
  'DISPATCH_ASSIGNED',
  'DISPATCHED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
  'RESCHEDULED'
);

CREATE TYPE "PackagingStatus" AS ENUM (
  'ASSIGNED',
  'IN_PROGRESS',
  'ISSUE_REPORTED',
  'COMPLETED',
  'READY_FOR_DISPATCH'
);

CREATE TYPE "DispatchAssignmentStatus" AS ENUM (
  'ASSIGNED',
  'ACCEPTED',
  'COLLECTED',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'FAILED',
  'RESCHEDULED',
  'REASSIGNED'
);

CREATE TYPE "DeliveryAttemptStatus" AS ENUM (
  'SUCCESSFUL',
  'CUSTOMER_UNAVAILABLE',
  'INCORRECT_ADDRESS',
  'FAILED',
  'RESCHEDULED'
);

ALTER TABLE "ShippingSettings"
  ADD COLUMN "deliveryDeadlineDays" INTEGER NOT NULL DEFAULT 3;

ALTER TABLE "ShippingSettings"
  ADD CONSTRAINT "ShippingSettings_valid_delivery_deadline"
  CHECK ("deliveryDeadlineDays" BETWEEN 1 AND 30);

ALTER TABLE "Order"
  ADD COLUMN "deliveryDeadlineAt" TIMESTAMPTZ(3);

CREATE INDEX "Order_deliveryDeadlineAt_status_idx"
  ON "Order"("deliveryDeadlineAt", "status");

CREATE TABLE "FulfillmentEvent" (
  "id" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "status" "FulfillmentEventStatus" NOT NULL,
  "customerVisible" BOOLEAN NOT NULL DEFAULT TRUE,
  "description" TEXT,
  "actorId" UUID,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "FulfillmentEvent_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "FulfillmentEvent_orderId_createdAt_idx"
  ON "FulfillmentEvent"("orderId", "createdAt");
CREATE INDEX "FulfillmentEvent_status_createdAt_idx"
  ON "FulfillmentEvent"("status", "createdAt");

CREATE TABLE "OrderPackaging" (
  "id" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "assignedStaffId" UUID,
  "status" "PackagingStatus" NOT NULL DEFAULT 'ASSIGNED',
  "issueNote" TEXT,
  "assignedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "startedAt" TIMESTAMPTZ(3),
  "completedAt" TIMESTAMPTZ(3),
  "readyAt" TIMESTAMPTZ(3),
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "OrderPackaging_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "OrderPackaging_orderId_key" UNIQUE ("orderId")
);

CREATE INDEX "OrderPackaging_status_assignedAt_idx"
  ON "OrderPackaging"("status", "assignedAt");
CREATE INDEX "OrderPackaging_assignedStaffId_status_idx"
  ON "OrderPackaging"("assignedStaffId", "status");

CREATE TABLE "DispatchRider" (
  "id" UUID NOT NULL,
  "userId" UUID,
  "name" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "active" BOOLEAN NOT NULL DEFAULT TRUE,
  "vehicleType" TEXT,
  "vehiclePlate" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "DispatchRider_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "DispatchRider_userId_key" ON "DispatchRider"("userId");

CREATE INDEX "DispatchRider_active_name_idx"
  ON "DispatchRider"("active", "name");

ALTER TABLE "DispatchRider"
  ADD CONSTRAINT "DispatchRider_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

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

CREATE INDEX "DispatchAssignment_orderId_createdAt_idx"
  ON "DispatchAssignment"("orderId", "createdAt");
CREATE INDEX "DispatchAssignment_riderId_status_idx"
  ON "DispatchAssignment"("riderId", "status");
CREATE INDEX "DispatchAssignment_assignedById_createdAt_idx"
  ON "DispatchAssignment"("assignedById", "createdAt");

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

CREATE INDEX "DeliveryAttempt_orderId_occurredAt_idx"
  ON "DeliveryAttempt"("orderId", "occurredAt");
CREATE INDEX "DeliveryAttempt_riderId_occurredAt_idx"
  ON "DeliveryAttempt"("riderId", "occurredAt");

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

CREATE INDEX "DeliveryHandover_actorId_handedOverAt_idx"
  ON "DeliveryHandover"("actorId", "handedOverAt");

ALTER TABLE "FulfillmentEvent"
  ADD CONSTRAINT "FulfillmentEvent_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "FulfillmentEvent_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "OrderPackaging"
  ADD CONSTRAINT "OrderPackaging_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "OrderPackaging_assignedStaffId_fkey"
  FOREIGN KEY ("assignedStaffId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DispatchAssignment"
  ADD CONSTRAINT "DispatchAssignment_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DispatchAssignment_riderId_fkey"
  FOREIGN KEY ("riderId") REFERENCES "DispatchRider"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "DispatchAssignment_assignedById_fkey"
  FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "DeliveryAttempt"
  ADD CONSTRAINT "DeliveryAttempt_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DeliveryAttempt_riderId_fkey"
  FOREIGN KEY ("riderId") REFERENCES "DispatchRider"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  ADD CONSTRAINT "DeliveryAttempt_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "DeliveryHandover"
  ADD CONSTRAINT "DeliveryHandover_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "DeliveryHandover_actorId_fkey"
  FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "Order" o
SET "deliveryDeadlineAt" = COALESCE(
  p."confirmedAt" + INTERVAL '3 days',
  o."createdAt" + INTERVAL '3 days'
)
FROM "Payment" p
WHERE p."orderId" = o."id"
  AND o."deliveryDeadlineAt" IS NULL;

UPDATE "Order"
SET "deliveryDeadlineAt" = "createdAt" + INTERVAL '3 days'
WHERE "deliveryDeadlineAt" IS NULL;
