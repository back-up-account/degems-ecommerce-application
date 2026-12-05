import { NextResponse } from 'next/server';
import { getBankTransferDetails } from '@api/lib/bank-transfer';
import { hashInvoiceToken } from '@api/lib/orders';
import { calculateDeliveryCalendarRange } from '@api/lib/delivery-estimate';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { prisma } from '@api/lib/prisma';
import { isPaystackEnabled } from '@api/lib/paystack';
import { publicApiThrottle } from '@api/lib/public-api-throttle';

async function getInvoice(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const throttled = await publicApiThrottle(request, 'invoice-lookups', 20, 15 * 60 * 1000);
  if (throttled) return throttled;
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return NextResponse.json(
      { message: 'Invoice not found.' },
      { status: 404, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' } },
    );
  }

  const access = await prisma.invoiceAccess.findUnique({
    where: { tokenHash: hashInvoiceToken(token) },
    select: {
      order: {
        select: {
          id: true,
          createdAt: true,
          expiresAt: true,
          status: true,
          customerName: true,
          customerEmail: true,
          customerPhone: true,
          deliveryMethod: true,
          deliveryFee: true,
          deliveryZoneName: true,
          deliveryAddress: true,
          estimatedDeliveryMinBusinessDays: true,
          estimatedDeliveryMaxBusinessDays: true,
          pickupLocationSnapshot: true,
          total: true,
          couponCode: true,
          couponDiscount: true,
          items: {
            select: { id: true, name: true, variantName: true, quantity: true, unitPrice: true },
          },
          payment: {
            select: {
              status: true,
              method: true,
              reference: true,
              confirmedAt: true,
              attempts: {
                where: { provider: 'paystack' },
                orderBy: { createdAt: 'desc' },
                take: 1,
                select: {
                  status: true,
                  reference: true,
                  authorizationUrl: true,
                  lastVerifiedAt: true,
                },
              },
            },
          },
        },
      },
    },
  });

  const order = access?.order;
  if (!order?.payment) {
    return NextResponse.json(
      { message: 'Invoice not found.' },
      { status: 404, headers: { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex' } },
    );
  }

  const showDeliveryEstimate = order.status !== 'cancelled' && order.status !== 'expired';
  const estimateAnchor = !showDeliveryEstimate
    ? null
    : order.payment.confirmedAt ?? new Date();
  const estimateDates = estimateAnchor
    && order.estimatedDeliveryMinBusinessDays !== null
    && order.estimatedDeliveryMaxBusinessDays !== null
    ? calculateDeliveryCalendarRange(
      order.estimatedDeliveryMinBusinessDays,
      order.estimatedDeliveryMaxBusinessDays,
      estimateAnchor,
    )
    : null;

  return NextResponse.json({
    order: {
      ...order,
      estimatedDeliveryStartDate: estimateDates?.startDate ?? null,
      estimatedDeliveryEndDate: estimateDates?.endDate ?? null,
    },
    bankDetails: getBankTransferDetails(),
    paystackEnabled: isPaystackEnabled(),
  }, {
    headers: {
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex',
    },
  });
}

export const GET = instrumentHttpHandler('/api/invoice/[token]', 'GET', getInvoice);
