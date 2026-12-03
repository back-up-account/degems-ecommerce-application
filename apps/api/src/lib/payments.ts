import { Prisma } from '@prisma/client';
import { recordOrderStatus, recordPaymentStatus } from '@api/lib/metrics';
import { enqueueOrderNotification } from '@api/lib/notifications';
import { prisma } from '@api/lib/prisma';
import { hashInvoiceToken } from '@api/lib/orders';
import { isDemoEnvironment } from '@api/lib/demo-environment';
import { PaymentRequestError, settlePendingOrderPayment } from '@api/lib/payment-settlement';

export { PaymentRequestError } from '@api/lib/payment-settlement';

export async function reportBankTransfer(input: {
  token: string;
  bankTransferReference: string;
}) {
  const invoice = await prisma.invoiceAccess.findUnique({
    where: { tokenHash: hashInvoiceToken(input.token) },
    include: { order: { include: { payment: true } } },
  });
  if (!invoice?.order.payment) throw new PaymentRequestError('Invoice not found.', 404);

  const { order } = invoice;
  const { payment } = order;
  if (!payment) throw new PaymentRequestError('Invoice not found.', 404);
  if (payment.method !== 'bank_transfer') {
    throw new PaymentRequestError('This invoice does not accept manual bank-transfer reports.', 409);
  }
  if (order.status === 'expired' || (order.expiresAt && order.expiresAt <= new Date())) {
    throw new PaymentRequestError('This payment window has expired. Contact DEGEMS support before transferring.', 410);
  }

  if (payment.status === 'under_review' && payment.bankTransferReference === input.bankTransferReference) {
    return { status: 'under_review' as const, message: 'Your transfer reference is already under review.' };
  }
  if (payment.status !== 'pending' || order.status !== 'pending_payment') {
    throw new PaymentRequestError('This invoice is no longer accepting transfer reports.', 409);
  }

  await prisma.$transaction(async (transaction) => {
    const orderUpdated = await transaction.order.updateMany({
      where: { id: order.id, status: 'pending_payment', expiresAt: { gt: new Date() } },
      data: { status: 'payment_under_review' },
    });
    if (orderUpdated.count !== 1) {
      throw new PaymentRequestError('This invoice is no longer accepting transfer reports.', 409);
    }

    const paymentUpdated = await transaction.payment.updateMany({
      where: { id: payment.id, status: 'pending' },
      data: { status: 'under_review', bankTransferReference: input.bankTransferReference },
    });
    if (paymentUpdated.count !== 1) {
      throw new PaymentRequestError('This invoice is no longer accepting transfer reports.', 409);
    }

    await enqueueOrderNotification(transaction, {
      orderId: order.id,
      eventType: 'payment_under_review',
      channel: 'webhook',
      payload: { transferReference: input.bankTransferReference },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  recordOrderStatus('payment_under_review');
  recordPaymentStatus('under_review', payment.method);
  return {
    status: 'under_review' as const,
    message: 'Transfer reference submitted. Payment is not confirmed until DEGEMS verifies receipt.',
  };
}

export async function confirmOrderPayment(orderId: string, adminId: string) {
  const result = await prisma.$transaction(async (transaction) => {
    const order = await transaction.order.findUnique({
      where: { id: orderId },
      include: { payment: true },
    });
    if (!order?.payment) throw new PaymentRequestError('Order or payment record not found.', 404);

    if (order.payment.method !== 'bank_transfer') {
      throw new PaymentRequestError('Only manual bank transfers can be confirmed through this workflow.', 409);
    }
    if (order.status === 'confirmed' && order.payment.status === 'confirmed') {
      return { status: 'confirmed' as const, alreadyConfirmed: true };
    }
    if (order.status !== 'payment_under_review' || order.payment.status !== 'under_review') {
      throw new PaymentRequestError('Only a transfer under review can be confirmed.', 409);
    }
    if (!order.payment.bankTransferReference) {
      throw new PaymentRequestError('A customer transfer reference is required before review.', 409);
    }

    return settlePendingOrderPayment(transaction, {
      orderId: order.id,
      expectedOrderStatus: 'payment_under_review',
      expectedPaymentStatus: 'under_review',
      expectedMethod: 'bank_transfer',
      actorId: adminId,
      auditAction: 'order.payment.confirmed',
      auditDetails: {},
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  if (!result.alreadyConfirmed) {
    recordOrderStatus('confirmed');
    recordPaymentStatus('confirmed', 'bank_transfer');
  }
  return result;
}

export async function simulateDemoOrderPayment(orderId: string, adminId: string) {
  if (!isDemoEnvironment() || process.env.DEMO_CHECKOUT_ENABLED !== 'true') {
    throw new PaymentRequestError('Demo payment simulation is unavailable.', 403);
  }

  const result = await prisma.$transaction(async (transaction) => {
    const order = await transaction.order.findUnique({
      where: { id: orderId },
      select: { payment: { select: { method: true } } },
    });
    if (!order?.payment) throw new PaymentRequestError('Order or payment record not found.', 404);
    if (order.payment.method !== 'demo') {
      throw new PaymentRequestError('Only demo orders can use simulated payment.', 409);
    }

    return settlePendingOrderPayment(transaction, {
      orderId,
      expectedOrderStatus: 'pending_payment',
      expectedPaymentStatus: 'pending',
      expectedMethod: 'demo',
      actorId: adminId,
      auditAction: 'demo.payment.simulated',
      auditDetails: { simulated: true, source: 'demo_admin' },
    });
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });

  if (!result.alreadyConfirmed) {
    recordOrderStatus('confirmed');
    recordPaymentStatus('confirmed', 'demo');
  }
  return result;
}
