import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { authConfig } from '@api/lib/auth';
import { mergeDeliveryAttemptTrackingEvents } from '@api/lib/customer-tracking';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';

async function getAccountOrders() {
  const session = await getServerSession(authConfig);
  if (!session?.user.id) {
    return NextResponse.json({ message: 'Sign in to view your orders.' }, {
      status: 401,
      headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' },
    });
  }
  if (session.user.role !== 'CUSTOMER') {
    return NextResponse.json({ message: 'Customer access is required to view these orders.' }, {
      status: 403,
      headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' },
    });
  }

  const orders = await prisma.order.findMany({
    where: { userId: session.user.id },
    orderBy: { createdAt: 'desc' },
    take: 50,
    select: {
      id: true,
      status: true,
      total: true,
      currency: true,
      createdAt: true,
      deliveryMethod: true,
      deliveryZoneName: true,
      deliveryDeadlineAt: true,
      payment: { select: { status: true, confirmedAt: true } },
      fulfillmentEvents: {
        where: { customerVisible: true },
        orderBy: { createdAt: 'asc' },
        select: { status: true, description: true, createdAt: true },
      },
      deliveryAttempts: {
        where: { status: { in: ['FAILED', 'CUSTOMER_UNAVAILABLE', 'INCORRECT_ADDRESS', 'RESCHEDULED'] } },
        orderBy: { occurredAt: 'asc' },
        select: { status: true, occurredAt: true, rescheduledAt: true },
      },
      items: {
        select: {
          id: true,
          name: true,
          variantName: true,
          quantity: true,
          unitPrice: true,
        },
      },
      returnRequests: {
        where: { status: { in: ['PENDING', 'APPROVED', 'REFUNDED'] } },
        select: { items: { select: { orderItemId: true, quantity: true } } },
      },
    },
  });

  const trackingOrders = orders.map(({ fulfillmentEvents, deliveryAttempts, payment, returnRequests, ...order }) => {
    const paymentEvent = payment?.status === 'confirmed'
      ? [{
        status: 'PAYMENT_CONFIRMED',
        description: 'Payment was confirmed successfully.',
        createdAt: (payment.confirmedAt ?? order.createdAt).toISOString(),
      }]
      : [];
    const combinedEvents = mergeDeliveryAttemptTrackingEvents(
      [...paymentEvent, ...fulfillmentEvents],
      deliveryAttempts,
    );
    let paymentConfirmationIncluded = false;
    const tracking = combinedEvents.filter((event) => {
      if (event.status !== 'PAYMENT_CONFIRMED') return true;
      if (paymentConfirmationIncluded) return false;
      paymentConfirmationIncluded = true;
      return true;
    });
    return {
      ...order,
      payment,
      tracking,
      canReturn: order.status === 'delivered' || combinedEvents.some((event) => event.status === 'DELIVERED'),
      items: order.items.map((item) => {
        const alreadyRequested = returnRequests.reduce((quantity, request) => (
          quantity + request.items
            .filter((returned) => returned.orderItemId === item.id)
            .reduce((sum, returned) => sum + returned.quantity, 0)
        ), 0);
        return { ...item, returnableQuantity: Math.max(0, item.quantity - alreadyRequested) };
      }),
    };
  });

  return NextResponse.json({ orders: trackingOrders }, {
    headers: { 'Cache-Control': 'private, no-store, max-age=0, must-revalidate' },
  });
}

export const GET = instrumentHttpHandler('/api/account/orders', 'GET', getAccountOrders);
