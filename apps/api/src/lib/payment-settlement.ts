import { Prisma } from '@prisma/client';
import { enqueueOrderNotification } from '@api/lib/notifications';
import { calculateDeliveryDeadline, MAX_DELIVERY_DEADLINE_DAYS } from '@api/lib/delivery-deadline';

export class PaymentRequestError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'PaymentRequestError';
  }
}

export async function settlePendingOrderPayment(
  transaction: Prisma.TransactionClient,
  input: {
    orderId: string;
    expectedOrderStatus: string;
    expectedPaymentStatus: string;
    expectedMethod: string;
    actorId: string | null;
    auditAction: string;
    auditDetails: Prisma.InputJsonObject;
    now?: Date;
    paymentConfirmedAt?: Date;
  },
) {
  const now = input.now ?? new Date();
  const paymentConfirmedAt = input.paymentConfirmedAt ?? now;
  const shippingSettings = await transaction.shippingSettings.findUnique({
    where: { id: 1 },
    select: { deliveryDeadlineDays: true },
  });
  const configuredDays = Math.min(
    shippingSettings?.deliveryDeadlineDays ?? MAX_DELIVERY_DEADLINE_DAYS,
    MAX_DELIVERY_DEADLINE_DAYS,
  );
  const order = await transaction.order.findUnique({
    where: { id: input.orderId },
    include: { payment: true, items: true, reservations: true },
  });
  if (!order?.payment) throw new PaymentRequestError('Order or payment record not found.', 404);
  const deliveryDeadlineAt = calculateDeliveryDeadline(
    paymentConfirmedAt,
    configuredDays,
    order.deliveryDeadlineAt,
  );
  if (order.status === 'confirmed' && order.payment.status === 'confirmed') {
    return { status: 'confirmed' as const, alreadyConfirmed: true };
  }
  if (order.status !== input.expectedOrderStatus
    || order.payment.status !== input.expectedPaymentStatus
    || order.payment.method !== input.expectedMethod) {
    throw new PaymentRequestError('Order or payment is not in a confirmable state.', 409);
  }
  if (!order.expiresAt || order.expiresAt <= now) {
    throw new PaymentRequestError('The reservation expired. Resolve inventory availability before confirming.', 409);
  }

  const activeReservations = order.reservations.filter((reservation) => (
    reservation.releasedAt === null
    && reservation.expiresAt > now
    && order.items.some((item) => (
      item.productId === reservation.productId
      && item.variantId === reservation.variantId
      && item.quantity === reservation.quantity
    ))
  ));
  if (order.items.length === 0 || activeReservations.length !== order.items.length) {
    throw new PaymentRequestError('Inventory reservation is missing or expired. Resolve the order manually.', 409);
  }

  const paymentUpdated = await transaction.payment.updateMany({
    where: { id: order.payment.id, status: input.expectedPaymentStatus, method: input.expectedMethod },
    data: { status: 'confirmed', confirmedAt: paymentConfirmedAt, confirmedById: input.actorId },
  });
  const orderUpdated = await transaction.order.updateMany({
    where: {
      id: order.id,
      status: input.expectedOrderStatus,
      expiresAt: { gt: now },
    },
    data: { status: 'confirmed', deliveryDeadlineAt },
  });
  if (paymentUpdated.count !== 1 || orderUpdated.count !== 1) {
    throw new PaymentRequestError('Payment status changed at the same time. Reload and verify the order.', 409);
  }

  await transaction.auditLog.create({
    data: {
      actorId: input.actorId,
      action: input.auditAction,
      entityType: 'Order',
      entityId: order.id,
      details: { paymentId: order.payment.id, amountKobo: order.payment.amount, ...input.auditDetails },
    },
  });
  await transaction.fulfillmentEvent.create({
    data: {
      orderId: order.id,
      status: 'PAYMENT_CONFIRMED',
      actorId: input.actorId,
      customerVisible: true,
      description: 'Payment was confirmed successfully.',
    },
  });
  await enqueueOrderNotification(transaction, {
    orderId: order.id,
    eventType: 'payment_confirmed',
    channel: 'webhook',
  });
  if (order.customerEmail) {
    await enqueueOrderNotification(transaction, {
      orderId: order.id,
      eventType: 'payment_confirmed',
      channel: 'email',
      recipient: order.customerEmail,
    });
  }

  return { status: 'confirmed' as const, alreadyConfirmed: false };
}
