import { NextResponse } from 'next/server';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { hashInvoiceToken } from '@api/lib/orders';
import { PaymentRequestError } from '@api/lib/payment-settlement';
import { PaystackRequestError, verifyAndSettlePaystackAttempt } from '@api/lib/paystack';
import { prisma } from '@api/lib/prisma';

async function postVerifyPaystack(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return NextResponse.json({ message: 'Invoice not found.' }, { status: 404 });
  }

  const invoice = await prisma.invoiceAccess.findUnique({
    where: { tokenHash: hashInvoiceToken(token) },
    select: {
      order: {
        select: {
          payment: {
            select: {
              attempts: { orderBy: { createdAt: 'desc' }, take: 1 },
            },
          },
        },
      },
    },
  });
  const attempt = invoice?.order.payment?.attempts[0];
  if (!attempt) return NextResponse.json({ message: 'Paystack payment attempt not found.' }, { status: 404 });

  try {
    const result = await verifyAndSettlePaystackAttempt(attempt.reference);
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof PaymentRequestError || error instanceof PaystackRequestError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    throw error;
  }
}

export const POST = instrumentHttpHandler(
  '/api/invoice/[token]/paystack/verify',
  'POST',
  postVerifyPaystack,
);
