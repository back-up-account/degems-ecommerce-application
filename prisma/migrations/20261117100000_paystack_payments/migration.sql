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

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaymentAttempt_amount_check" CHECK ("amount" > 0),
    CONSTRAINT "PaymentAttempt_receivedAmount_check" CHECK ("receivedAmount" IS NULL OR "receivedAmount" >= 0),
    CONSTRAINT "PaymentAttempt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PaymentAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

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

    CONSTRAINT "PaymentProviderEvent_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaymentProviderEvent_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PaymentProviderEvent_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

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

    CONSTRAINT "PaymentReconciliationLog_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaymentReconciliationLog_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PaymentReconciliationLog_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PaymentReconciliationLog_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PaymentReconciliationLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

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

    CONSTRAINT "PaymentRefund_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PaymentRefund_amount_check" CHECK ("amount" > 0),
    CONSTRAINT "PaymentRefund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PaymentRefund_attemptId_fkey" FOREIGN KEY ("attemptId") REFERENCES "PaymentAttempt"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PaymentRefund_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "PaymentAttempt_reference_key" ON "PaymentAttempt"("reference");
CREATE UNIQUE INDEX "PaymentAttempt_providerTransactionId_key" ON "PaymentAttempt"("providerTransactionId");
CREATE UNIQUE INDEX "PaymentAttempt_one_active_per_order_key"
    ON "PaymentAttempt"("orderId")
    WHERE "status" IN ('initializing', 'pending', 'verified', 'reconciliation_required');
CREATE INDEX "PaymentAttempt_orderId_createdAt_idx" ON "PaymentAttempt"("orderId", "createdAt");
CREATE INDEX "PaymentAttempt_provider_status_lastVerifiedAt_idx" ON "PaymentAttempt"("provider", "status", "lastVerifiedAt");

CREATE UNIQUE INDEX "PaymentProviderEvent_provider_eventHash_key" ON "PaymentProviderEvent"("provider", "eventHash");
CREATE INDEX "PaymentProviderEvent_provider_status_receivedAt_idx" ON "PaymentProviderEvent"("provider", "status", "receivedAt");
CREATE INDEX "PaymentProviderEvent_paymentId_receivedAt_idx" ON "PaymentProviderEvent"("paymentId", "receivedAt");

CREATE INDEX "PaymentReconciliationLog_orderId_createdAt_idx" ON "PaymentReconciliationLog"("orderId", "createdAt");
CREATE INDEX "PaymentReconciliationLog_paymentId_createdAt_idx" ON "PaymentReconciliationLog"("paymentId", "createdAt");
CREATE INDEX "PaymentReconciliationLog_action_result_createdAt_idx" ON "PaymentReconciliationLog"("action", "result", "createdAt");

CREATE UNIQUE INDEX "PaymentRefund_reference_key" ON "PaymentRefund"("reference");
CREATE UNIQUE INDEX "PaymentRefund_providerRefundId_key" ON "PaymentRefund"("providerRefundId");
CREATE INDEX "PaymentRefund_paymentId_createdAt_idx" ON "PaymentRefund"("paymentId", "createdAt");
CREATE INDEX "PaymentRefund_provider_status_updatedAt_idx" ON "PaymentRefund"("provider", "status", "updatedAt");

