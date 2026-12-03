import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { transactionRunner, settlePayment, recordOrderStatus, recordPaymentStatus } = vi.hoisted(() => ({
  transactionRunner: vi.fn(),
  settlePayment: vi.fn(),
  recordOrderStatus: vi.fn(),
  recordPaymentStatus: vi.fn(),
}));

vi.mock('@api/lib/prisma', () => ({
  prisma: { $transaction: transactionRunner },
}));
vi.mock('@api/lib/payment-settlement', () => ({
  PaymentRequestError: class PaymentRequestError extends Error {
    constructor(message: string, readonly status: number) {
      super(message);
    }
  },
  settlePendingOrderPayment: settlePayment,
}));
vi.mock('@api/lib/orders', () => ({ hashInvoiceToken: vi.fn() }));
vi.mock('@api/lib/metrics', () => ({
  recordOrderStatus,
  recordPaymentStatus,
}));
vi.mock('@api/lib/notifications', () => ({ enqueueOrderNotification: vi.fn() }));

import { simulateDemoOrderPayment } from '@api/lib/payments';

const transaction = {
  order: {
    findUnique: vi.fn(),
  },
};

describe('demo payment simulation', () => {
  beforeEach(() => {
    vi.stubEnv('DEMO_MODE', 'true');
    vi.stubEnv('DEMO_CHECKOUT_ENABLED', 'true');
    vi.stubEnv('CHECKOUT_ORDERS_ENABLED', 'false');
    vi.stubEnv('DATABASE_URL', 'postgresql://demo:demo@127.0.0.1/degems_demo_test');
    vi.stubEnv('NOTIFICATION_WEBHOOK_URL', '');
    vi.stubEnv('SMTP_HOST', '');
    vi.stubEnv('SMTP_PORT', '');
    vi.stubEnv('SMTP_USER', '');
    vi.stubEnv('SMTP_PASSWORD', '');
    vi.stubEnv('SMTP_FROM', '');
    vi.stubEnv('DEGEMS_BANK_NAME', '');
    vi.stubEnv('DEGEMS_BANK_ACCOUNT_NAME', '');
    vi.stubEnv('DEGEMS_BANK_ACCOUNT_NUMBER', '');
    transaction.order.findUnique.mockResolvedValue({ payment: { method: 'demo' } });
    transactionRunner.mockImplementation(async (callback) => callback(transaction));
    settlePayment.mockResolvedValue({ status: 'confirmed', alreadyConfirmed: false });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it('settles only a demo payment through the shared atomic settlement helper', async () => {
    const result = await simulateDemoOrderPayment('order-id', 'admin-id');

    expect(result).toEqual({ status: 'confirmed', alreadyConfirmed: false });
    expect(settlePayment).toHaveBeenCalledWith(transaction, expect.objectContaining({
      orderId: 'order-id',
      expectedOrderStatus: 'pending_payment',
      expectedPaymentStatus: 'pending',
      expectedMethod: 'demo',
      actorId: 'admin-id',
      auditAction: 'demo.payment.simulated',
    }));
    expect(recordOrderStatus).toHaveBeenCalledWith('confirmed');
    expect(recordPaymentStatus).toHaveBeenCalledWith('confirmed', 'demo');
  });

  it('fails closed outside the enabled isolated demo environment', async () => {
    vi.stubEnv('DEMO_CHECKOUT_ENABLED', 'false');

    await expect(simulateDemoOrderPayment('order-id', 'admin-id')).rejects.toMatchObject({ status: 403 });

    expect(transactionRunner).not.toHaveBeenCalled();
  });

  it('rejects a non-demo payment before invoking settlement', async () => {
    transaction.order.findUnique.mockResolvedValue({ payment: { method: 'bank_transfer' } });

    await expect(simulateDemoOrderPayment('order-id', 'admin-id')).rejects.toMatchObject({ status: 409 });

    expect(settlePayment).not.toHaveBeenCalled();
  });
});
