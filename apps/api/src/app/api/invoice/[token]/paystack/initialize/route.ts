import { NextResponse } from 'next/server';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { hashInvoiceToken } from '@api/lib/orders';
import { PaymentRequestError } from '@api/lib/payment-settlement';
import { initializePaystackPayment, isPaystackEnabled, PaystackRequestError } from '@api/lib/paystack';
import { prisma } from '@api/lib/prisma';

async function postInitializePaystack(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  if (!isPaystackEnabled()) {
    return NextResponse.json({ message: 'Paystack checkout is not enabled.' }, { status: 503 });
  }
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return NextResponse.json({ message: 'Invoice not found.' }, { status: 404 });
  }

  const invoice = await prisma.invoiceAccess.findUnique({
    where: { tokenHash: hashInvoiceToken(token) },
    select: { orderId: true },
  });
  if (!invoice) return NextResponse.json({ message: 'Invoice not found.' }, { status: 404 });

  const callbackOrigin = process.env.PAYSTACK_CALLBACK_ORIGIN;
  if (!callbackOrigin) {
    return NextResponse.json({ message: 'Paystack checkout is not configured.' }, { status: 503 });
  }

  try {
    const callbackUrl = new URL(`/invoice/${encodeURIComponent(token)}`, callbackOrigin);
    const result = await initializePaystackPayment(invoice.orderId, callbackUrl.toString());
    return NextResponse.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (error instanceof PaymentRequestError || error instanceof PaystackRequestError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    throw error;
  }
}

export const POST = instrumentHttpHandler(
  '/api/invoice/[token]/paystack/initialize',
  'POST',
  postInitializePaystack,
);
