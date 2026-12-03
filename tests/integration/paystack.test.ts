import { createHmac, randomUUID } from 'node:crypto';
import { PrismaClient } from '@prisma/client';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { guestCheckoutSchema } from '@api/lib/checkout-validation';
import { cancelOrder } from '@api/lib/order-cancellation';
import { expirePendingOrders, createPendingOrder } from '@api/lib/orders';
import { confirmOrderPayment, reportBankTransfer } from '@api/lib/payments';
import {
  createPaystackRefund,
  initializePaystackPayment,
  receivePaystackWebhook,
  reconcilePendingPaystackPayments,
  verifyAndSettlePaystackAttempt,
} from '@api/lib/paystack';
import { prisma } from '@api/lib/prisma';

const database = new PrismaClient();
const secretKey = `sk_test_${'p'.repeat(32)}`;
let adminId = '';

beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || !/^degems_test_[a-z0-9_]+$/.test(decodeURIComponent(new URL(databaseUrl).pathname.slice(1)))) {
    throw new Error('Paystack integration tests must use an isolated degems_test_<suffix> database.');
  }
  vi.stubEnv('PAYSTACK_ENABLED', 'true');
  vi.stubEnv('PAYSTACK_SECRET_KEY', secretKey);
  vi.stubEnv('NEXTAUTH_SECRET', 'paystack-integration-test-secret-0123456789');
  await database.$connect();
  const admin = await database.user.create({
    data: { email: `paystack-admin-${randomUUID()}@example.test`, role: 'ADMIN' },
  });
  adminId = admin.id;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  if (adminId) await database.user.delete({ where: { id: adminId } });
  await database.$disconnect();
  await prisma.$disconnect();
  vi.unstubAllEnvs();
});

describe('Paystack payment lifecycle', () => {
  it('stores the attempt before initialization and recovers a successful payment when the webhook is missed', async () => {
    const fixture = await createPaystackOrder();
    try {
      let reference = '';
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.endsWith('/transaction/initialize')) {
          const request = JSON.parse(String(init?.body)) as { reference: string };
          reference = request.reference;
          expect(await database.paymentAttempt.findUnique({ where: { reference } })).not.toBeNull();
          throw new Error('simulated timeout after request dispatch');
        }
        return verifiedResponse(url, reference, 10_000, 'NGN', 'success', 7001);
      }));

      await expect(initializePaystackPayment(fixture.orderId, fixture.callbackUrl)).rejects.toThrow();
      const attemptsBeforeRecovery = await database.paymentAttempt.findMany({
        where: { orderId: fixture.orderId },
      });

      expect(attemptsBeforeRecovery).toHaveLength(1);
      expect(attemptsBeforeRecovery[0].reference).toBe(reference);

      const reconciliation = await reconcilePendingPaystackPayments();
      expect(reconciliation.verifiedCount).toBe(1);
      expect(await database.order.findUniqueOrThrow({ where: { id: fixture.orderId } })).toMatchObject({
        status: 'confirmed',
      });
      expect(await database.payment.findUniqueOrThrow({ where: { orderId: fixture.orderId } })).toMatchObject({
        status: 'confirmed',
        method: 'paystack',
        provider: 'paystack',
      });
      expect(await database.paymentAttempt.findUniqueOrThrow({ where: { reference } })).toMatchObject({
        status: 'verified',
        providerTransactionId: '7001',
        receivedAmount: 10_000,
        receivedCurrency: 'NGN',
      });
    } finally {
      await fixture.cleanup();
    }
  });

  it('anchors payment confirmation and the delivery deadline to Paystack paid_at', async () => {
    const fixture = await createPaystackOrder();
    const providerPaidAt = new Date(Date.now() - 1_000);
    await database.order.update({
      where: { id: fixture.orderId },
      data: { createdAt: new Date(providerPaidAt.getTime() - 60_000) },
    });
    try {
      const attempt = await createAttempt(fixture, `DG-PAY-${randomUUID().replaceAll('-', '').toUpperCase()}`);
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (
        verifiedResponse(String(input), attempt.reference, 10_000, 'NGN', 'success', 7012, providerPaidAt)
      )));

      await expect(verifyAndSettlePaystackAttempt(attempt.reference)).resolves.toMatchObject({
        status: 'confirmed',
      });
      expect(await database.payment.findUniqueOrThrow({ where: { orderId: fixture.orderId } }))
        .toMatchObject({ confirmedAt: providerPaidAt });
      expect(await database.paymentAttempt.findUniqueOrThrow({ where: { id: attempt.id } }))
        .toMatchObject({ providerPaidAt });
      expect(await database.order.findUniqueOrThrow({ where: { id: fixture.orderId } }))
        .toMatchObject({
          deliveryDeadlineAt: new Date(providerPaidAt.getTime() + 3 * 24 * 60 * 60 * 1000),
        });
    } finally {
      await fixture.cleanup();
    }
  });

  it('verifies signed webhooks and acknowledges duplicate delivery without a second settlement', async () => {
    const fixture = await createPaystackOrder();
    try {
      const attempt = await database.paymentAttempt.create({
        data: {
          paymentId: fixture.paymentId,
          orderId: fixture.orderId,
          provider: 'paystack',
          reference: `DG-PAY-${randomUUID().replaceAll('-', '').toUpperCase()}`,
          amount: 10_000,
          currency: 'NGN',
          status: 'pending',
        },
      });
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (
        verifiedResponse(String(input), attempt.reference, 10_000, 'NGN', 'success', 7002)
      )));
      const body = JSON.stringify({
        event: 'charge.success',
        data: { reference: attempt.reference, id: 7002 },
      });
      const signature = createHmac('sha512', secretKey).update(body).digest('hex');

      expect(await receivePaystackWebhook(body, signature)).toMatchObject({ accepted: true, status: 'confirmed' });
      expect(await receivePaystackWebhook(body, signature)).toMatchObject({ accepted: true, duplicate: true });
      expect(await database.paymentProviderEvent.count({
        where: { provider: 'paystack', reference: attempt.reference },
      })).toBe(1);
      expect(await database.order.findUniqueOrThrow({ where: { id: fixture.orderId } })).toMatchObject({
        status: 'confirmed',
      });
    } finally {
      await fixture.cleanup();
    }
  });

  it('does not confirm transactions with an incorrect amount or currency', async () => {
    const amountFixture = await createPaystackOrder();
    const currencyFixture = await createPaystackOrder();
    try {
      const amountAttempt = await createAttempt(
        amountFixture,
        `DG-PAY-${randomUUID().replaceAll('-', '').toUpperCase()}`,
      );
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (
        verifiedResponse(String(input), amountAttempt.reference, 9_999, 'NGN', 'success', 7003)
      )));
      await expect(verifyAndSettlePaystackAttempt(amountAttempt.reference)).resolves.toMatchObject({
        status: 'reconciliation_required',
      });
      expect(await database.order.findUniqueOrThrow({ where: { id: amountFixture.orderId } })).toMatchObject({
        status: 'pending_payment',
      });
      expect(await database.payment.findUniqueOrThrow({ where: { orderId: amountFixture.orderId } })).toMatchObject({
        status: 'reconciliation_required',
      });

      const currencyAttempt = await createAttempt(
        currencyFixture,
        `DG-PAY-${randomUUID().replaceAll('-', '').toUpperCase()}`,
      );
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (
        verifiedResponse(String(input), currencyAttempt.reference, 10_000, 'USD', 'success', 7009)
      )));
      await expect(verifyAndSettlePaystackAttempt(currencyAttempt.reference)).resolves.toMatchObject({
        status: 'reconciliation_required',
      });
      expect(await database.payment.findUniqueOrThrow({ where: { orderId: currencyFixture.orderId } })).toMatchObject({
        status: 'reconciliation_required',
      });
    } finally {
      await amountFixture.cleanup();
      await currencyFixture.cleanup();
    }
  });

  it('keeps failed and pending provider states unpaid', async () => {
    const pendingFixture = await createPaystackOrder();
    const failedFixture = await createPaystackOrder();
    try {
      const pendingAttempt = await createAttempt(
        pendingFixture,
        `DG-PAY-${randomUUID().replaceAll('-', '').toUpperCase()}`,
      );
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (
        verifiedResponse(String(input), pendingAttempt.reference, 10_000, 'NGN', 'pending', 7010)
      )));
      await expect(verifyAndSettlePaystackAttempt(pendingAttempt.reference)).resolves.toMatchObject({
        status: 'pending',
      });

      const failedAttempt = await createAttempt(
        failedFixture,
        `DG-PAY-${randomUUID().replaceAll('-', '').toUpperCase()}`,
      );
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (
        verifiedResponse(String(input), failedAttempt.reference, 10_000, 'NGN', 'failed', 7011)
      )));
      await expect(verifyAndSettlePaystackAttempt(failedAttempt.reference)).resolves.toMatchObject({
        status: 'failed',
      });
      expect(await database.order.findUniqueOrThrow({ where: { id: pendingFixture.orderId } })).toMatchObject({
        status: 'pending_payment',
      });
      expect(await database.order.findUniqueOrThrow({ where: { id: failedFixture.orderId } })).toMatchObject({
        status: 'pending_payment',
      });
    } finally {
      await pendingFixture.cleanup();
      await failedFixture.cleanup();
    }
  });

  it('records late verified payments after reservation expiry without confirming the order', async () => {
    const fixture = await createPaystackOrder();
    try {
      const attempt = await createAttempt(fixture, `DG-PAY-${randomUUID().replaceAll('-', '').toUpperCase()}`);
      const expiredAt = new Date(Date.now() - 60_000);
      await database.order.update({
        where: { id: fixture.orderId },
        data: { expiresAt: expiredAt },
      });
      await database.inventoryReservation.updateMany({
        where: { orderId: fixture.orderId },
        data: { expiresAt: expiredAt },
      });
      await expirePendingOrders();
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (
        verifiedResponse(String(input), attempt.reference, 10_000, 'NGN', 'success', 7004)
      )));

      await expect(verifyAndSettlePaystackAttempt(attempt.reference)).resolves.toMatchObject({
        status: 'reconciliation_required',
      });
      expect(await database.order.findUniqueOrThrow({ where: { id: fixture.orderId } })).toMatchObject({
        status: 'expired',
      });
      expect(await database.payment.findUniqueOrThrow({ where: { orderId: fixture.orderId } })).toMatchObject({
        status: 'reconciliation_required',
      });
      expect(await database.paymentAttempt.findUniqueOrThrow({ where: { id: attempt.id } })).toMatchObject({
        status: 'reconciliation_required',
        providerTransactionId: '7004',
      });
    } finally {
      await fixture.cleanup();
    }
  });

  it('prevents a provider transaction ID from settling two different orders', async () => {
    const first = await createPaystackOrder();
    const second = await createPaystackOrder();
    try {
      const firstAttempt = await createAttempt(first, `DG-PAY-${randomUUID().replaceAll('-', '').toUpperCase()}`);
      const secondAttempt = await createAttempt(second, `DG-PAY-${randomUUID().replaceAll('-', '').toUpperCase()}`);
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
        const reference = decodeURIComponent(String(input).split('/').at(-1) ?? '');
        return verifiedResponse(String(input), reference, 10_000, 'NGN', 'success', 7005);
      }));

      expect(await verifyAndSettlePaystackAttempt(firstAttempt.reference)).toMatchObject({ status: 'confirmed' });
      expect(await verifyAndSettlePaystackAttempt(secondAttempt.reference)).toMatchObject({
        status: 'reconciliation_required',
      });
      expect(await database.order.findUniqueOrThrow({ where: { id: second.orderId } })).toMatchObject({
        status: 'pending_payment',
      });
    } finally {
      await first.cleanup();
      await second.cleanup();
    }
  });

  it('rejects manual bank-transfer reporting and confirmation for Paystack orders', async () => {
    const fixture = await createPaystackOrder();
    try {
      await expect(reportBankTransfer({
        token: fixture.invoiceToken,
        bankTransferReference: `BANK-${randomUUID()}`,
      })).rejects.toMatchObject({ status: 409 });
      await expect(confirmOrderPayment(fixture.orderId, adminId)).rejects.toMatchObject({
        status: 409,
      });
    } finally {
      await fixture.cleanup();
    }
  });

  it('tracks a full refund only after Paystack reports it processed', async () => {
    const fixture = await createPaystackOrder();
    try {
      const attempt = await settleFixture(fixture, 7006);
      await cancelOrder(fixture.orderId, 'Paystack refund integration test', adminId);
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith('/refund')) {
          return providerResponse({ id: 8101, status: 'pending' });
        }
        throw new Error(`Unexpected Paystack request: ${String(input)}`);
      }));

      const requested = await createPaystackRefund(fixture.orderId, undefined, adminId);
      expect(requested.status).toBe('pending');
      expect(await database.payment.findUniqueOrThrow({ where: { orderId: fixture.orderId } })).toMatchObject({
        status: 'refund_pending',
      });

      const body = JSON.stringify({
        event: 'refund.processed',
        data: { id: 8101, status: 'processed', reference: attempt.reference },
      });
      const signature = createHmac('sha512', secretKey).update(body).digest('hex');
      await receivePaystackWebhook(body, signature);
      expect(await database.payment.findUniqueOrThrow({ where: { orderId: fixture.orderId } })).toMatchObject({
        status: 'refunded',
      });
      expect(await database.paymentRefund.findFirstOrThrow({
        where: { paymentId: fixture.paymentId },
      })).toMatchObject({ status: 'processed', amount: 10_000 });
    } finally {
      await fixture.cleanup();
    }
  });

  it('supports successive partial refunds and leaves failed refunds incomplete', async () => {
    const fixture = await createPaystackOrder();
    try {
      await settleFixture(fixture, 7007);
      await cancelOrder(fixture.orderId, 'Paystack partial refund integration test', adminId);
      const statuses = ['processed', 'processed'];
      let refundId = 8200;
      vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
        if (String(input).endsWith('/refund')) {
          return providerResponse({ id: refundId++, status: statuses.shift() ?? 'failed' });
        }
        throw new Error(`Unexpected Paystack request: ${String(input)}`);
      }));

      expect(await createPaystackRefund(fixture.orderId, 3_000, adminId)).toMatchObject({ status: 'processed' });
      expect(await database.payment.findUniqueOrThrow({ where: { orderId: fixture.orderId } })).toMatchObject({
        status: 'partially_refunded',
      });
      expect(await createPaystackRefund(fixture.orderId, undefined, adminId)).toMatchObject({ status: 'processed' });
      expect(await database.payment.findUniqueOrThrow({ where: { orderId: fixture.orderId } })).toMatchObject({
        status: 'refunded',
      });

      const failedFixture = await createPaystackOrder();
      try {
        await settleFixture(failedFixture, 7008);
        await cancelOrder(failedFixture.orderId, 'Paystack failed refund test', adminId);
        vi.stubGlobal('fetch', vi.fn(async () => providerResponse({ id: 8203, status: 'failed' })));
        expect(await createPaystackRefund(failedFixture.orderId, undefined, adminId)).toMatchObject({ status: 'failed' });
        expect(await database.payment.findUniqueOrThrow({ where: { orderId: failedFixture.orderId } })).toMatchObject({
          status: 'refund_pending',
        });
      } finally {
        await failedFixture.cleanup();
      }
    } finally {
      await fixture.cleanup();
    }
  });
});

async function createPaystackOrder() {
  const unique = randomUUID();
  const category = await database.category.create({
    data: { name: `Paystack ${unique}`, slug: `paystack-${unique}`, description: 'Payment test fixture' },
  });
  const product = await database.product.create({
    data: {
      name: `Paystack product ${unique}`,
      slug: `paystack-product-${unique}`,
      shortDescription: 'Payment test fixture',
      description: 'Payment test fixture',
      price: 10_000,
      image: 'https://example.test/paystack.png',
      sku: `PAYSTACK-${unique}`,
      stock: 3,
      published: true,
      categoryId: category.id,
    },
  });
  const cart = await database.cart.create({
    data: {
      guestToken: `paystack-${unique}`,
      expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      items: {
        create: { productId: product.id, lineKey: `product:${product.id}`, quantity: 1 },
      },
    },
  });
  const created = await createPendingOrder({
    cartId: cart.id,
    idempotencyKey: randomUUID(),
    customer: guestCheckoutSchema.parse({
      fullName: 'Paystack Test Customer',
      email: `paystack-${unique}@example.test`,
      phone: '08012345678',
      deliveryMethod: 'pickup',
    }),
    paymentMethod: 'paystack',
  });
  const orderId = created.order.id;
  const invoiceToken = created.order.invoiceUrl.split('/').at(-1) ?? '';
  const payment = await database.payment.findUniqueOrThrow({ where: { orderId } });

  return {
    orderId,
    paymentId: payment.id,
    invoiceToken,
    callbackUrl: `https://store.example.test/invoice/${invoiceToken}`,
    async cleanup() {
      await database.notification.deleteMany({ where: { orderId } });
      await database.auditLog.deleteMany({ where: { entityId: orderId } });
      await database.order.delete({ where: { id: orderId } });
      await database.cart.delete({ where: { id: cart.id } });
      await database.product.delete({ where: { id: product.id } });
      await database.category.delete({ where: { id: category.id } });
    },
  };
}

async function createAttempt(fixture: Awaited<ReturnType<typeof createPaystackOrder>>, reference: string) {
  return database.paymentAttempt.create({
    data: {
      paymentId: fixture.paymentId,
      orderId: fixture.orderId,
      provider: 'paystack',
      reference,
      amount: 10_000,
      currency: 'NGN',
      status: 'pending',
    },
  });
}

async function settleFixture(fixture: Awaited<ReturnType<typeof createPaystackOrder>>, transactionId: number) {
  const attempt = await createAttempt(fixture, `DG-PAY-${randomUUID().replaceAll('-', '').toUpperCase()}`);
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => (
    verifiedResponse(String(input), attempt.reference, 10_000, 'NGN', 'success', transactionId)
  )));
  await verifyAndSettlePaystackAttempt(attempt.reference);
  return attempt;
}

function verifiedResponse(
  url: string,
  reference: string,
  amount: number,
  currency: string,
  status: string,
  id: number,
  paidAt = new Date(),
) {
  expect(url).toContain('/transaction/verify/');
  expect(url).toContain(encodeURIComponent(reference));
  return providerResponse({
    id,
    reference,
    amount,
    currency,
    status,
    paid_at: paidAt.toISOString(),
  });
}

function providerResponse(data: unknown) {
  return new Response(JSON.stringify({ status: true, message: 'ok', data }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}
