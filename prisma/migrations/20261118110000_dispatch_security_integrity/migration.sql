ALTER TYPE "FulfillmentEventStatus" ADD VALUE IF NOT EXISTS 'DISPATCH_ACCEPTED';

CREATE UNIQUE INDEX "DispatchAssignment_one_active_per_order_idx"
  ON "DispatchAssignment"("orderId")
  WHERE "status" IN ('ASSIGNED', 'ACCEPTED', 'COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY');
