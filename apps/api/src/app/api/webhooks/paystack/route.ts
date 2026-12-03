import { NextResponse } from 'next/server';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { PaymentRequestError } from '@api/lib/payment-settlement';
import { PaystackRequestError, receivePaystackWebhook } from '@api/lib/paystack';

async function postPaystackWebhook(request: Request) {
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > 1_048_576) {
    return NextResponse.json({ message: 'Webhook payload is too large.' }, { status: 413 });
  }
  const rawBody = Buffer.from(await request.arrayBuffer());
  if (rawBody.byteLength > 1_048_576) {
    return NextResponse.json({ message: 'Webhook payload is too large.' }, { status: 413 });
  }
  try {
    const result = await receivePaystackWebhook(rawBody, request.headers.get('x-paystack-signature'));
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof PaymentRequestError || error instanceof PaystackRequestError) {
      return NextResponse.json(
        { message: error.message },
        { status: error instanceof PaystackRequestError ? 503 : error.status },
      );
    }
    throw error;
  }
}

export const POST = instrumentHttpHandler('/api/webhooks/paystack', 'POST', postPaystackWebhook);
