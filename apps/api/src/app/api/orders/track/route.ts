import { NextResponse } from 'next/server';
import { z } from 'zod';
import { calculateDeliveryCalendarRange } from '@api/lib/delivery-estimate';
import { mergeDeliveryAttemptTrackingEvents } from '@api/lib/customer-tracking';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { hashInvoiceToken } from '@api/lib/orders';
import { publicApiThrottle } from '@api/lib/public-api-throttle';
import { prisma } from '@api/lib/prisma';

const requestSchema = z.object({ token: z.string().regex(/^[A-Za-z0-9_-]{43}$/) }).strict();

async function postTrackOrder(request: Request) {
  const throttled = await publicApiThrottle(request, 'order-tracking', 10, 15 * 60 * 1000);
  if (throttled) return throttled;

  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > 1024) return invalidTrackingResponse();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return invalidTrackingResponse();
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return invalidTrackingResponse();
  }

  const access = await prisma.invoiceAccess.findUnique({
    where: { tokenHash: hashInvoiceToken(parsed.data.token) },
    select: {
      order: {
        select: {
          id: true,
          status: true,
          createdAt: true,
          estimatedDeliveryMinBusinessDays: true,
          estimatedDeliveryMaxBusinessDays: true,
          payment: { select: { status: true, confirmedAt: true } },
          fulfillmentEvents: {
            where: { customerVisible: true },
            orderBy: { createdAt: 'asc' },
            select: { status: true, description: true, createdAt: true },
          },
          dispatchAssignments: {
            orderBy: { createdAt: 'asc' },
            select: {
              status: true,
              createdAt: true,
              dispatchAt: true,
              collectedAt: true,
              deliveredAt: true,
              updatedAt: true,
            },
          },
          deliveryAttempts: {
            where: { status: { in: ['FAILED', 'CUSTOMER_UNAVAILABLE', 'INCORRECT_ADDRESS', 'RESCHEDULED'] } },
            orderBy: { occurredAt: 'asc' },
            select: { status: true, occurredAt: true, rescheduledAt: true },
          },
        },
      },
    },
  });
  const order = access?.order;
  if (!order) return invalidTrackingResponse();

  const dispatchEvents = order.dispatchAssignments.flatMap((assignment) => {
    const stages = [
      { status: 'DISPATCH_ASSIGNED', at: assignment.createdAt },
      ...(assignment.dispatchAt ? [{ status: 'DISPATCHED', at: assignment.dispatchAt }] : []),
      ...(assignment.collectedAt ? [{ status: 'IN_TRANSIT', at: assignment.collectedAt }] : []),
      ...(assignment.status === 'OUT_FOR_DELIVERY' ? [{ status: 'OUT_FOR_DELIVERY', at: assignment.updatedAt }] : []),
      ...(assignment.deliveredAt ? [{ status: 'DELIVERED', at: assignment.deliveredAt }] : []),
    ];
    return stages.map((event) => ({
      status: event.status,
      description: null,
      createdAt: event.at,
    }));
  });
  const paymentEvents = order.payment?.status === 'confirmed'
    ? [{
      status: 'PAYMENT_CONFIRMED',
      description: 'Payment was confirmed successfully.',
      createdAt: order.payment.confirmedAt ?? order.createdAt,
    }]
    : [];
  const timeline = mergeDeliveryAttemptTrackingEvents(
    [...paymentEvents, ...order.fulfillmentEvents, ...dispatchEvents],
    order.deliveryAttempts,
  );
  const estimate = order.payment?.confirmedAt
    && order.estimatedDeliveryMinBusinessDays
    && order.estimatedDeliveryMaxBusinessDays
    ? calculateDeliveryCalendarRange(
      order.estimatedDeliveryMinBusinessDays,
      order.estimatedDeliveryMaxBusinessDays,
      order.payment.confirmedAt,
    )
    : null;

  return NextResponse.json({
    order: {
      reference: order.id.slice(0, 8).toUpperCase(),
      status: order.status,
      createdAt: order.createdAt,
      timeline,
      estimate,
    },
  }, {
    headers: {
      'Cache-Control': 'private, no-store, max-age=0, must-revalidate',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex',
    },
  });
}

function invalidTrackingResponse() {
  return NextResponse.json(
    { message: 'Tracking details are invalid or unavailable.' },
    {
      status: 404,
      headers: {
        'Cache-Control': 'private, no-store',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex',
      },
    },
  );
}

export const POST = instrumentHttpHandler('/api/orders/track', 'POST', postTrackOrder);
