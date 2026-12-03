ALTER TABLE "DeliveryZone"
ADD COLUMN "estimatedDeliveryEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "estimatedDeliveryMinBusinessDays" INTEGER NOT NULL DEFAULT 2,
ADD COLUMN "estimatedDeliveryMaxBusinessDays" INTEGER NOT NULL DEFAULT 3,
ADD CONSTRAINT "DeliveryZone_estimatedDelivery_days_check"
CHECK (
    "estimatedDeliveryMinBusinessDays" >= 1
    AND "estimatedDeliveryMaxBusinessDays" >= "estimatedDeliveryMinBusinessDays"
    AND "estimatedDeliveryMaxBusinessDays" <= 30
) NOT VALID;

ALTER TABLE "Order"
ADD COLUMN "estimatedDeliveryMinBusinessDays" INTEGER,
ADD COLUMN "estimatedDeliveryMaxBusinessDays" INTEGER,
ADD CONSTRAINT "Order_estimatedDelivery_days_check"
CHECK (
    ("estimatedDeliveryMinBusinessDays" IS NULL AND "estimatedDeliveryMaxBusinessDays" IS NULL)
    OR (
        "estimatedDeliveryMinBusinessDays" IS NOT NULL
        AND "estimatedDeliveryMaxBusinessDays" IS NOT NULL
        AND
        "estimatedDeliveryMinBusinessDays" >= 1
        AND "estimatedDeliveryMaxBusinessDays" >= "estimatedDeliveryMinBusinessDays"
        AND "estimatedDeliveryMaxBusinessDays" <= 30
    )
) NOT VALID;

ALTER TABLE "DeliveryZone"
VALIDATE CONSTRAINT "DeliveryZone_estimatedDelivery_days_check";

ALTER TABLE "Order"
VALIDATE CONSTRAINT "Order_estimatedDelivery_days_check";
