import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { PaymentRequestError, settlePendingOrderPayment } from '@api/lib/payment-settlement';
import { recordOrderStatus, recordPaymentStatus } from '@api/lib/metrics';
import { prisma } from '@api/lib/prisma';
import { calculateReturnRefundAmount, restockReturnedItems } from '@api/lib/return-refund-allocation';

const PAYSTACK_API = 'https://api.paystack.co';
const PAYSTACK_PROVIDER = 'paystack';

type PaystackInitializeResponse = {
  authorization_url: string;
  access_code: string;
  reference: string;
};

type PaystackTransaction = {
  id: number;
  reference: string;
  status: string;
  amount: number;
  currency: string;
  paid_at: string | null;
};

export class PaystackRequestError extends Error {
  constructor(message: string, readonly status = 502) {
    super(message);
    this.name = 'PaystackRequestError';
  }
}

export function isPaystackEnabled(env: Record<string, string | undefined> = process.env) {
  return env.PAYSTACK_ENABLED === 'true';
}

export function toPaystackMinorUnits(amountKobo: number) {
  if (!Number.isSafeInteger(amountKobo) || amountKobo <= 0) {
    throw new PaymentRequestError('Payment amount must be a positive whole-kobo integer.', 400);
  }
  return amountKobo;
}

export function verifyPaystackWebhookSignature(
  rawBody: string | Buffer,
  signature: string | null,
  secretKey: string,
) {
  if (!signature || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = createHmac('sha512', secretKey).update(rawBody).digest();
  const supplied = Buffer.from(signature, 'hex');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export async function initializePaystackPayment(orderId: string, callbackUrl: string) {
  if (!isPaystackEnabled()) {
    throw new PaystackRequestError('Paystack payments are disabled.', 503);
  }
  let callback: URL;
  try {
    callback = new URL(callbackUrl);
  } catch {
    throw new PaystackRequestError('Paystack invoice callback is not configured securely.', 503);
  }
  if (callback.protocol !== 'https:' || !callback.pathname.startsWith('/invoice/')) {
    throw new PaystackRequestError('Paystack invoice callback is not configured securely.', 503);
  }
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { payment: { include: { attempts: { orderBy: { createdAt: 'desc' }, take: 1 } } } },
  });
  if (!order?.payment) throw new PaymentRequestError('Order or payment record not found.', 404);
  if (order.payment.method !== PAYSTACK_PROVIDER) {
    throw new PaymentRequestError('This order is not using Paystack.', 409);
  }
  if (order.status !== 'pending_payment' || order.payment.status !== 'pending'
    || !order.expiresAt || order.expiresAt <= new Date()) {
    throw new PaymentRequestError('This payment window is closed.', 409);
  }
  if (order.currency !== 'NGN' || order.payment.amount !== order.total
    || !Number.isSafeInteger(order.payment.amount) || order.payment.amount <= 0) {
    throw new PaymentRequestError('The order amount or currency is not payable through Paystack.', 409);
  }
  if (!order.customerEmail) {
    throw new PaymentRequestError('A customer email is required for Paystack checkout.', 400);
  }

  const { attempt, shouldInitialize } = await prisma.$transaction(async (transaction) => {
    const currentOrder = await transaction.order.findUnique({
      where: { id: orderId },
      include: { payment: { include: { attempts: { orderBy: { createdAt: 'desc' }, take: 1 } } } },
    });
    if (!currentOrder?.payment || currentOrder.payment.method !== PAYSTACK_PROVIDER
      || currentOrder.status !== 'pending_payment'
      || currentOrder.payment.status !== 'pending'
      || !currentOrder.expiresAt || currentOrder.expiresAt <= new Date()) {
      throw new PaymentRequestError('This payment window is closed.', 409);
    }

    const latest = currentOrder.payment.attempts[0];
    if (latest && latest.status !== 'failed') {
      if (latest.authorizationUrl) return { attempt: latest, shouldInitialize: false };
      const recentRequest = latest.lastInitializationAttemptAt
        && Date.now() - latest.lastInitializationAttemptAt.getTime() < 15_000;
      if (recentRequest) return { attempt: latest, shouldInitialize: false };
      return {
        attempt: await transaction.paymentAttempt.update({
          where: { id: latest.id },
          data: { lastInitializationAttemptAt: new Date(), status: 'initializing' },
        }),
        shouldInitialize: true,
      };
    }

    const newAttempt = await transaction.paymentAttempt.create({
      data: {
        paymentId: currentOrder.payment.id,
        orderId: currentOrder.id,
        provider: PAYSTACK_PROVIDER,
        reference: `DG-PAY-${randomBytes(12).toString('hex').toUpperCase()}`,
        amount: currentOrder.payment.amount,
        currency: currentOrder.currency,
        status: 'initializing',
        lastInitializationAttemptAt: new Date(),
      },
    });
    return { attempt: newAttempt, shouldInitialize: true };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  if (attempt.authorizationUrl) {
    return {
      status: attempt.status,
      reference: attempt.reference,
      authorizationUrl: attempt.authorizationUrl,
    };
  }
  if (attempt.status === 'verified' || attempt.status === 'reconciliation_required') {
    return { status: attempt.status, reference: attempt.reference, authorizationUrl: null };
  }
  if (!shouldInitialize) {
    return { status: attempt.status, reference: attempt.reference, authorizationUrl: null };
  }

  try {
    const response = await paystackRequest<PaystackInitializeResponse>('/transaction/initialize', {
      method: 'POST',
      body: JSON.stringify({
        email: order.customerEmail,
        amount: toPaystackMinorUnits(attempt.amount),
        currency: 'NGN',
        reference: attempt.reference,
        callback_url: callbackUrl,
        channels: ['bank_transfer'],
        metadata: { order_id: order.id },
      }),
    });
    if (response.reference !== attempt.reference
      || typeof response.authorization_url !== 'string'
      || typeof response.access_code !== 'string') {
      throw new PaystackRequestError('Paystack returned a different transaction reference.');
    }
    const authorization = new URL(response.authorization_url);
    if (authorization.protocol !== 'https:' || authorization.hostname !== 'checkout.paystack.com') {
      throw new PaystackRequestError('Paystack returned an unexpected checkout URL.');
    }
    const updated = await prisma.paymentAttempt.update({
      where: { id: attempt.id },
      data: {
        authorizationUrl: response.authorization_url,
        accessCode: response.access_code,
        status: 'pending',
        lastError: null,
      },
    });
    return {
      status: updated.status,
      reference: updated.reference,
      authorizationUrl: updated.authorizationUrl,
    };
  } catch (error) {
    await prisma.paymentAttempt.updateMany({
      where: { id: attempt.id, authorizationUrl: null },
      data: { lastError: 'Initialization is unresolved; retry the same reference or reconcile it.' },
    });
    throw error;
  }
}

export async function verifyAndSettlePaystackAttempt(
  reference: string,
  options: { actorId?: string | null; force?: boolean } = {},
) {
  const attempt = await prisma.paymentAttempt.findUnique({
    where: { reference },
    include: { payment: true, order: true },
  });
  if (!attempt || attempt.provider !== PAYSTACK_PROVIDER) {
    throw new PaymentRequestError('Paystack payment attempt not found.', 404);
  }
  if (attempt.payment.status === 'confirmed' && attempt.order.status === 'confirmed') {
    return { status: 'confirmed' as const, alreadyConfirmed: true };
  }
  if (options.force !== true && attempt.lastVerifiedAt
    && Date.now() - attempt.lastVerifiedAt.getTime() < 15_000) {
    return { status: attempt.status, alreadyConfirmed: false, throttled: true };
  }

  const transaction = await verifyPaystackTransaction(reference);
  if (transaction.reference !== attempt.reference) {
    return recordPaystackMismatch(attempt.id, 'reference_mismatch', {
      expected: attempt.reference,
      received: transaction.reference,
    }, undefined, options.actorId);
  }
  if (!Number.isSafeInteger(transaction.amount) || transaction.amount !== attempt.amount
    || transaction.currency !== 'NGN' || attempt.currency !== 'NGN') {
    return recordPaystackMismatch(attempt.id, 'amount_or_currency_mismatch', {
      expectedAmountKobo: attempt.amount,
      receivedAmountKobo: transaction.amount,
      expectedCurrency: attempt.currency,
      receivedCurrency: transaction.currency,
    }, transaction, options.actorId);
  }
  if (transaction.status !== 'success') {
    const status = transaction.status === 'failed' || transaction.status === 'abandoned'
      ? 'failed'
      : 'pending';
    try {
      await prisma.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          status,
          providerTransactionId: String(transaction.id),
          receivedAmount: transaction.amount,
          receivedCurrency: transaction.currency,
          providerPaidAt: transaction.paid_at ? new Date(transaction.paid_at) : null,
          lastVerifiedAt: new Date(),
          lastError: null,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return recordPaystackMismatch(attempt.id, 'duplicate_provider_transaction', {
          providerTransactionId: String(transaction.id),
        }, transaction, options.actorId);
      }
      throw error;
    }
    return { status, alreadyConfirmed: false };
  }

  try {
    const result = await prisma.$transaction(async (database) => {
      const currentAttempt = await database.paymentAttempt.findUnique({
        where: { id: attempt.id },
        include: { payment: true, order: true },
      });
      if (!currentAttempt) throw new PaymentRequestError('Paystack payment attempt not found.', 404);
      if (currentAttempt.payment.status === 'confirmed' && currentAttempt.order.status === 'confirmed') {
        return { status: 'confirmed' as const, alreadyConfirmed: true };
      }

      const now = new Date();
      const providerPaidAt = transaction.paid_at ? new Date(transaction.paid_at) : null;
      const paymentConfirmedAt = providerPaidAt
        && Number.isFinite(providerPaidAt.getTime())
        && providerPaidAt <= now
        ? providerPaidAt
        : now;
      await database.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          providerTransactionId: String(transaction.id),
          receivedAmount: transaction.amount,
          receivedCurrency: transaction.currency,
          providerPaidAt: providerPaidAt && Number.isFinite(providerPaidAt.getTime()) && providerPaidAt <= now
            ? providerPaidAt
            : null,
          status: 'verified',
          lastVerifiedAt: now,
          lastError: null,
        },
      });
      const settled = await settlePendingOrderPayment(database, {
        orderId: currentAttempt.orderId,
        expectedOrderStatus: 'pending_payment',
        expectedPaymentStatus: 'pending',
        expectedMethod: PAYSTACK_PROVIDER,
        actorId: null,
        auditAction: 'order.payment.paystack_verified',
        auditDetails: {
          provider: PAYSTACK_PROVIDER,
          providerReference: reference,
          providerTransactionId: String(transaction.id),
          paidAt: paymentConfirmedAt.toISOString(),
          providerPaidAtUsed: paymentConfirmedAt !== now,
        },
        now,
        paymentConfirmedAt,
      });
      return settled;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

    if (!result.alreadyConfirmed) {
      recordOrderStatus('confirmed');
      recordPaymentStatus('confirmed', PAYSTACK_PROVIDER);
    }
    return result;
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return recordPaystackMismatch(attempt.id, 'duplicate_provider_transaction', {
        providerTransactionId: String(transaction.id),
      }, transaction, options.actorId);
    }
    if (!(error instanceof PaymentRequestError) || error.status !== 409) throw error;
    return recordPaystackMismatch(attempt.id, 'order_requires_reconciliation', {
      reason: error.message,
      providerTransactionId: String(transaction.id),
    }, transaction, options.actorId);
  }
}

export async function reconcilePendingPaystackPayments(batchSize = 100) {
  const candidates = await prisma.paymentAttempt.findMany({
    where: {
      provider: PAYSTACK_PROVIDER,
      status: { in: ['initializing', 'pending'] },
    },
    orderBy: [{ lastVerifiedAt: 'asc' }, { createdAt: 'asc' }],
    take: batchSize,
    select: { id: true, reference: true },
  });
  let verifiedCount = 0;
  let failedCount = 0;

  for (const candidate of candidates) {
    try {
      const result = await verifyAndSettlePaystackAttempt(candidate.reference, { force: true });
      if (result.status === 'confirmed') verifiedCount += 1;
    } catch {
      failedCount += 1;
      await prisma.paymentAttempt.updateMany({
        where: { id: candidate.id, status: { in: ['initializing', 'pending'] } },
        data: { lastError: 'Automatic verification failed; retry during the next reconciliation run.' },
      });
    }
  }
  return { checkedCount: candidates.length, verifiedCount, failedCount };
}

export async function receivePaystackWebhook(rawBody: string | Buffer, signature: string | null) {
  const secretKey = getPaystackSecretKey();
  if (!verifyPaystackWebhookSignature(rawBody, signature, secretKey)) {
    throw new PaymentRequestError('Invalid webhook signature.', 401);
  }

  const rawBodyText = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody;
  let payload: unknown;
  try {
    payload = JSON.parse(rawBodyText);
  } catch {
    throw new PaymentRequestError('Webhook body must be valid JSON.', 400);
  }
  if (!isRecord(payload)) throw new PaymentRequestError('Webhook body is invalid.', 400);
  const eventType = typeof payload.event === 'string' ? payload.event : 'invalid_payload';
  const data = isRecord(payload.data) ? payload.data : null;
  const reference = data && typeof data.reference === 'string' ? data.reference : null;
  const providerTransactionId = data && (typeof data.id === 'number' || typeof data.id === 'string')
    ? String(data.id)
    : null;
  const eventHash = createHash('sha256').update(rawBody).digest('hex');
  const attempt = reference
    ? await prisma.paymentAttempt.findUnique({
      where: { reference },
      select: { id: true, paymentId: true, orderId: true },
    })
    : null;
  const refund = eventType.startsWith('refund.') && providerTransactionId
    ? await prisma.paymentRefund.findUnique({
      where: { providerRefundId: providerTransactionId },
      select: { id: true, paymentId: true, attemptId: true },
    })
    : null;

  let event = await prisma.paymentProviderEvent.findUnique({
    where: { provider_eventHash: { provider: PAYSTACK_PROVIDER, eventHash } },
  });
  if (!event) {
    try {
      event = await prisma.paymentProviderEvent.create({
        data: {
          provider: PAYSTACK_PROVIDER,
          eventHash,
          eventType,
          reference,
          paymentId: attempt?.paymentId ?? refund?.paymentId ?? null,
          attemptId: attempt?.id ?? refund?.attemptId ?? null,
          status: attempt || refund ? 'received' : 'unmatched',
          payloadSummary: {
            reference,
            providerTransactionId,
          },
          processedAt: attempt || refund ? null : new Date(),
        },
      });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      event = await prisma.paymentProviderEvent.findUniqueOrThrow({
        where: { provider_eventHash: { provider: PAYSTACK_PROVIDER, eventHash } },
      });
    }
  }
  if (event.status === 'processed' || event.status === 'unmatched') {
    return { accepted: true, duplicate: true, status: event.status };
  }
  if (eventType.startsWith('refund.')) {
    if (!refund || !providerTransactionId) {
      await prisma.paymentProviderEvent.update({
        where: { id: event.id },
        data: { status: 'unmatched', processedAt: new Date() },
      });
      return { accepted: true, duplicate: false, status: 'unmatched' };
    }
    const providerStatus = data && typeof data.status === 'string' ? data.status : eventType.slice('refund.'.length);
    await updatePaystackRefundStatus(refund.id, providerStatus, providerTransactionId);
    await prisma.paymentProviderEvent.update({
      where: { id: event.id },
      data: { status: 'processed', processedAt: new Date(), processingError: null },
    });
    return { accepted: true, duplicate: false, status: providerStatus };
  }
  if (eventType.startsWith('charge.dispute.')) {
    if (!attempt || !reference) {
      await prisma.paymentProviderEvent.update({
        where: { id: event.id },
        data: { status: 'unmatched', processedAt: new Date() },
      });
      return { accepted: true, duplicate: false, status: 'unmatched' };
    }
    await prisma.$transaction(async (database) => {
      await database.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: 'reconciliation_required', lastError: 'Paystack dispute requires finance review.' },
      });
      await database.payment.updateMany({
        where: { id: attempt.paymentId, status: { in: ['pending', 'confirmed'] } },
        data: { status: 'reconciliation_required' },
      });
      await database.paymentReconciliationLog.create({
        data: {
          orderId: attempt.orderId,
          paymentId: attempt.paymentId,
          attemptId: attempt.id,
          action: 'paystack.dispute',
          result: eventType,
          details: { reference, providerTransactionId },
        },
      });
      await database.paymentProviderEvent.update({
        where: { id: event.id },
        data: { status: 'processed', processedAt: new Date(), processingError: null },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    return { accepted: true, duplicate: false, status: 'reconciliation_required' };
  }
  if (!attempt || !reference) return { accepted: true, duplicate: false, status: 'unmatched' };

  if (eventType === 'charge.success') {
    try {
      const verification = await verifyAndSettlePaystackAttempt(reference, { force: true });
      await prisma.paymentProviderEvent.update({
        where: { id: event.id },
        data: { status: 'processed', processedAt: new Date(), processingError: null },
      });
      return { accepted: true, duplicate: false, status: verification.status };
    } catch (error) {
      await prisma.paymentProviderEvent.update({
        where: { id: event.id },
        data: { status: 'failed', processingError: 'Server-side transaction verification failed; retry required.' },
      });
      throw error;
    }
  }

  await prisma.paymentProviderEvent.update({
    where: { id: event.id },
    data: { status: 'processed', processedAt: new Date() },
  });
  return { accepted: true, duplicate: false, status: eventType };
}

export async function verifyPaystackTransaction(reference: string) {
  const response = await paystackRequest<PaystackTransaction>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
  );
  if (!response || typeof response.reference !== 'string' || typeof response.status !== 'string'
    || !Number.isSafeInteger(response.amount) || typeof response.currency !== 'string'
    || (typeof response.id !== 'number' && typeof response.id !== 'string')) {
    throw new PaystackRequestError('Paystack returned an invalid transaction verification response.');
  }
  return response;
}

export async function createPaystackRefund(
  orderId: string,
  amountKobo: number | undefined,
  actorId: string,
  returnRequestId?: string,
) {
  if (!Number.isSafeInteger(amountKobo ?? 0)
    || (amountKobo !== undefined && (amountKobo <= 0 || amountKobo > 2_147_483_647))) {
    throw new PaymentRequestError('Refund amount must be a positive whole-kobo integer.', 400);
  }
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: true,
      payment: {
        include: {
          attempts: {
            where: { status: { in: ['verified', 'reconciliation_required'] }, provider: PAYSTACK_PROVIDER },
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
          refunds: true,
        },
      },
    },
  });
  if (!order?.payment) throw new PaymentRequestError('Order or payment record not found.', 404);
  const returnRequest = returnRequestId
    ? await prisma.returnRequest.findFirst({
      where: { id: returnRequestId, orderId, status: 'APPROVED' },
      include: { items: true },
    })
    : null;
  if (returnRequestId && !returnRequest) {
    throw new PaymentRequestError('An approved return request is required before refunding.', 409);
  }
  if (returnRequest
    ? order.status !== 'delivered'
    : order.status !== 'cancelled') {
    throw new PaymentRequestError(returnRequest
      ? 'Only a delivered order with an approved return can be refunded.'
      : 'Only a cancelled Paystack order can be refunded through Paystack.', 409);
  }
  if (order.payment.method !== PAYSTACK_PROVIDER) {
    throw new PaymentRequestError('This payment must be refunded through its original payment method.', 409);
  }
  if (!['refund_pending', 'confirmed', 'partially_refunded'].includes(order.payment.status)) {
    throw new PaymentRequestError('This payment is not eligible for a refund.', 409);
  }
  const attempt = order.payment.attempts[0];
  if (!attempt) throw new PaymentRequestError('Verified Paystack transaction details are unavailable.', 409);
  if (attempt.receivedCurrency !== 'NGN' || attempt.receivedAmount === null) {
    throw new PaymentRequestError('The provider amount or currency needs manual review before an automated refund.', 409);
  }
  const refundableAmount = attempt.receivedAmount;

  const refund = await prisma.$transaction(async (database) => {
    const existing = await database.paymentRefund.findMany({
      where: { paymentId: order.payment!.id },
      include: { returnRequest: { include: { items: true } } },
    });
    if (existing.some((item) => ['initializing', 'pending', 'processing', 'needs-attention', 'verification_required'].includes(item.status))) {
      throw new PaymentRequestError('A previous Paystack refund is unresolved. Reconcile it before starting another.', 409);
    }
    const completedAmount = existing
      .filter((item) => item.status === 'processed')
      .reduce((sum, item) => sum + item.amount, 0);
    const remaining = refundableAmount - completedAmount;
    let returnAmount: number | undefined;
    if (returnRequest) {
      const coupon = order.couponCode
        ? await database.coupon.findUnique({ where: { code: order.couponCode }, select: { discountType: true } })
        : null;
      try {
        returnAmount = calculateReturnRefundAmount(
          order.items,
          returnRequest.items,
          existing
            .filter((item) => item.status === 'processed')
            .flatMap((item) => item.returnRequest?.items ?? []),
          order.couponDiscount,
          coupon?.discountType === 'FREE_SHIPPING',
        );
      } catch (error) {
        if (error instanceof RangeError) {
          throw new PaymentRequestError('The return quantity or refund allocation is no longer valid.', 409);
        }
        throw error;
      }
    }
    const amount = returnAmount ?? amountKobo ?? remaining;
    if (returnAmount !== undefined && amountKobo !== undefined && amountKobo !== returnAmount) {
      throw new PaymentRequestError('Refund amount does not match the return allocation.', 409);
    }
    if (amount <= 0 || amount > remaining) {
      throw new PaymentRequestError('Refund amount exceeds the remaining refundable balance.', 409);
    }
    const created = await database.paymentRefund.create({
      data: {
        paymentId: order.payment!.id,
        attemptId: attempt.id,
        returnRequestId: returnRequest?.id,
        initiatedById: actorId,
        provider: PAYSTACK_PROVIDER,
        reference: `DG-REF-${randomBytes(12).toString('hex').toUpperCase()}`,
        amount,
        currency: 'NGN',
        status: 'initializing',
      },
    });
    await database.paymentReconciliationLog.create({
      data: {
        orderId: order.id,
        paymentId: order.payment!.id,
        attemptId: attempt.id,
        actorId,
        action: 'paystack.refund.initiated',
        result: 'pending',
        details: { refundId: created.id, amountKobo: amount, reference: created.reference },
      },
    });
    return created;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  try {
    const providerResponse = await paystackRequest<{
      id: number | string;
      status?: string;
      transaction?: { id?: number | string };
    }>('/refund', {
      method: 'POST',
      body: JSON.stringify({
        transaction: attempt.providerTransactionId ?? attempt.reference,
        amount: refund.amount,
      }),
    });
    if (typeof providerResponse.id !== 'number' && typeof providerResponse.id !== 'string') {
      throw new PaystackRequestError('Paystack returned an invalid refund response.');
    }
    return await updatePaystackRefundStatus(
      refund.id,
      providerResponse.status ?? 'pending',
      String(providerResponse.id),
      actorId,
    );
  } catch (error) {
    await prisma.paymentRefund.update({
      where: { id: refund.id },
      data: {
        status: 'verification_required',
        failureMessage: 'Refund initiation outcome is ambiguous; check the Paystack dashboard before retrying.',
      },
    });
    await prisma.paymentReconciliationLog.create({
      data: {
        orderId,
        paymentId: order.payment.id,
        attemptId: attempt.id,
        actorId,
        action: 'paystack.refund.initiation',
        result: 'verification_required',
        details: { refundId: refund.id, error: error instanceof Error ? error.message : 'Provider request failed.' },
      },
    });
    if (error instanceof PaymentRequestError) throw error;
    throw new PaystackRequestError('Refund outcome is not yet known. Reconcile it in Paystack before retrying.');
  }
}

async function recordPaystackMismatch(
  attemptId: string,
  reason: string,
  details: Prisma.InputJsonObject,
  transaction?: PaystackTransaction,
  actorId?: string | null,
) {
  const attempt = await prisma.paymentAttempt.findUnique({
    where: { id: attemptId },
    include: { payment: true },
  });
  if (!attempt) throw new PaymentRequestError('Paystack payment attempt not found.', 404);
  await prisma.$transaction(async (database) => {
    const conflictingAttempt = transaction
      ? await database.paymentAttempt.findFirst({
        where: { id: { not: attemptId }, providerTransactionId: String(transaction.id) },
        select: { id: true },
      })
      : null;
    await database.paymentAttempt.update({
      where: { id: attemptId },
      data: {
        status: 'reconciliation_required',
        providerTransactionId: transaction && !conflictingAttempt ? String(transaction.id) : undefined,
        receivedAmount: transaction && transaction.amount <= 2_147_483_647
          ? transaction.amount
          : undefined,
        receivedCurrency: transaction?.currency,
        providerPaidAt: transaction?.paid_at ? new Date(transaction.paid_at) : undefined,
        lastVerifiedAt: transaction ? new Date() : attempt.lastVerifiedAt,
        lastError: reason,
      },
    });
    await database.payment.updateMany({
      where: { id: attempt.paymentId, status: { in: ['pending', 'expired'] } },
      data: { status: 'reconciliation_required' },
    });
    await database.paymentReconciliationLog.create({
      data: {
        orderId: attempt.orderId,
        paymentId: attempt.paymentId,
        attemptId,
        actorId: actorId ?? null,
        action: 'paystack.verification',
        result: reason,
        details: {
          ...details,
          ...(conflictingAttempt ? { duplicateTransactionAttemptId: conflictingAttempt.id } : {}),
        },
      },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  return { status: 'reconciliation_required' as const, alreadyConfirmed: false };
}

async function updatePaystackRefundStatus(
  refundId: string,
  providerStatus: string,
  providerRefundId?: string,
  actorId?: string,
) {
  const normalizedStatus = ['processed', 'failed', 'pending', 'processing', 'needs-attention'].includes(providerStatus)
    ? providerStatus
    : 'pending';
  return prisma.$transaction(async (database) => {
    const refund = await database.paymentRefund.findUnique({
      where: { id: refundId },
      include: {
        payment: true,
        attempt: true,
        returnRequest: { include: { items: true } },
      },
    });
    if (!refund) throw new PaymentRequestError('Paystack refund was not found.', 404);
    if (refund.status === 'processed'
      || (refund.status === 'failed' && normalizedStatus !== 'processed')) {
      return { status: refund.status, refundId };
    }
    const completedAt = normalizedStatus === 'processed' ? new Date() : null;
    const changed = await database.paymentRefund.updateMany({
      where: { id: refundId, status: refund.status },
      data: {
        providerRefundId,
        providerStatus,
        status: normalizedStatus,
        completedAt,
        failureMessage: normalizedStatus === 'failed' ? 'Paystack reported that the refund failed.' : null,
      },
    });
    if (changed.count !== 1) return { status: refund.status, refundId };
    let inventory = { restockedQuantity: 0, unstockableQuantity: 0 };
    if (normalizedStatus === 'processed' && refund.returnRequestId) {
      const markedRefunded = await database.returnRequest.updateMany({
        where: { id: refund.returnRequestId, status: 'APPROVED' },
        data: { status: 'REFUNDED', decidedAt: completedAt },
      });
      if (markedRefunded.count !== 1 || !refund.returnRequest) {
        throw new PaymentRequestError('Return status changed before the refund was completed.', 409);
      }
      const orderItems = await database.orderItem.findMany({
        where: { orderId: refund.payment.orderId },
      });
      inventory = await restockReturnedItems(database, orderItems, refund.returnRequest.items);
      await database.auditLog.create({
        data: {
          actorId: actorId ?? refund.initiatedById,
          action: 'return.refunded',
          entityType: 'ReturnRequest',
          entityId: refund.returnRequestId,
          details: {
            refundId,
            amountKobo: refund.amount,
            reference: refund.reference,
            restockedQuantity: inventory.restockedQuantity,
            unstockableQuantity: inventory.unstockableQuantity,
          },
        },
      });
    }

    if (normalizedStatus === 'processed' || normalizedStatus === 'failed') {
      const refunds = await database.paymentRefund.findMany({
        where: { paymentId: refund.paymentId },
      });
      const totalCompleted = refunds.reduce(
        (sum, item) => sum + (item.id === refund.id
          ? normalizedStatus === 'processed' ? item.amount : 0
          : item.status === 'processed' ? item.amount : 0),
        0,
      );
      const providerRefundableAmount = refund.attempt?.receivedAmount ?? refund.payment.amount;
      const paymentStatus = totalCompleted >= providerRefundableAmount
        ? 'refunded'
        : totalCompleted > 0
          ? 'partially_refunded'
          : normalizedStatus === 'failed'
            ? 'refund_pending'
            : refund.payment.status;
      await database.payment.update({
        where: { id: refund.paymentId },
        data: {
          status: paymentStatus,
          ...(paymentStatus === 'refunded'
            ? {
              refundReference: refund.reference,
              refundedAt: completedAt,
              refundedById: actorId ?? refund.initiatedById,
            }
            : {}),
        },
      });
    }
    await database.paymentReconciliationLog.create({
      data: {
        orderId: refund.payment.orderId,
        paymentId: refund.paymentId,
        attemptId: refund.attemptId,
        actorId: actorId ?? refund.initiatedById,
        action: 'paystack.refund.status',
        result: normalizedStatus,
        details: {
          refundId,
          providerRefundId: providerRefundId ?? refund.providerRefundId,
          providerStatus,
          amountKobo: refund.amount,
          restockedQuantity: inventory.restockedQuantity,
          unstockableQuantity: inventory.unstockableQuantity,
        },
      },
    });
    return { status: normalizedStatus, refundId };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

async function paystackRequest<T>(path: string, init: RequestInit = {}) {
  const secretKey = getPaystackSecretKey();
  let response: Response;
  try {
    response = await fetch(`${PAYSTACK_API}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...init.headers,
      },
      cache: 'no-store',
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new PaystackRequestError('Paystack could not be reached. The stored reference is safe to retry.');
  }

  let body: unknown;
  try {
    body = await response.json();
  } catch {
    throw new PaystackRequestError('Paystack returned an unreadable response.');
  }
  if (!response.ok || !isRecord(body) || body.status !== true) {
    throw new PaystackRequestError(
      isRecord(body) && typeof body.message === 'string'
        ? `Paystack request failed: ${body.message}`
        : 'Paystack request failed.',
      response.status >= 400 && response.status < 600 ? response.status : 502,
    );
  }
  return body.data as T;
}

function getPaystackSecretKey() {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;
  if (!secretKey || !/^sk_(test|live)_[A-Za-z0-9]{20,}$/.test(secretKey)) {
    throw new PaystackRequestError('Paystack server credentials are not configured.', 503);
  }
  return secretKey;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
