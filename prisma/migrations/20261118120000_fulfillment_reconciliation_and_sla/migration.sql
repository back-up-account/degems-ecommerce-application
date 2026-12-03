ALTER TABLE "OrderPackaging"
  ALTER COLUMN "assignedAt" DROP NOT NULL;

ALTER TABLE "FulfillmentEvent"
  ADD COLUMN "sourceAuditLogId" UUID;

CREATE UNIQUE INDEX "FulfillmentEvent_sourceAuditLogId_key"
  ON "FulfillmentEvent"("sourceAuditLogId");

ALTER TABLE "FulfillmentEvent"
  ADD CONSTRAINT "FulfillmentEvent_sourceAuditLogId_fkey"
  FOREIGN KEY ("sourceAuditLogId") REFERENCES "AuditLog"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
