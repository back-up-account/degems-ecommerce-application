CREATE TABLE "ShippingSettings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "freeShippingEnabled" BOOLEAN NOT NULL DEFAULT false,
    "pickupStationsEnabled" BOOLEAN NOT NULL DEFAULT false,
    "freeShippingThreshold" INTEGER NOT NULL DEFAULT 5000000,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShippingSettings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ShippingSettings_freeShippingThreshold_check" CHECK ("freeShippingThreshold" >= 0)
);

INSERT INTO "ShippingSettings" ("id", "freeShippingEnabled", "pickupStationsEnabled", "freeShippingThreshold")
VALUES (1, false, false, 5000000);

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

    CONSTRAINT "PickupLocation_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PickupLocation_latitude_check" CHECK ("latitude" IS NULL OR ("latitude" >= -90 AND "latitude" <= 90)),
    CONSTRAINT "PickupLocation_longitude_check" CHECK ("longitude" IS NULL OR ("longitude" >= -180 AND "longitude" <= 180))
);

CREATE UNIQUE INDEX "PickupLocation_name_key" ON "PickupLocation"("name");
CREATE INDEX "PickupLocation_active_name_idx" ON "PickupLocation"("active", "name");

ALTER TABLE "Order"
ADD COLUMN "pickupLocationId" UUID,
ADD COLUMN "pickupLocationSnapshot" JSONB;

CREATE INDEX "Order_pickupLocationId_idx" ON "Order"("pickupLocationId");

ALTER TABLE "Order"
ADD CONSTRAINT "Order_pickupLocationId_fkey"
FOREIGN KEY ("pickupLocationId") REFERENCES "PickupLocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
