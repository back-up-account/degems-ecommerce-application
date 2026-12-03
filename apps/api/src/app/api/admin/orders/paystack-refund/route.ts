import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeAdminPermission } from '@api/lib/admin-api-auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { PaymentRequestError } from '@api/lib/payment-settlement';
import { createPaystackRefund, PaystackRequestError } from '@api/lib/paystack';

const requestSchema = z.object({
  orderId: z.string().uuid(),
  amountKobo: z.number().int().positive().max(2_147_483_647).optional(),
}).strict();

async function postPaystackRefund(request: Request) {
  const authorization = await authorizeAdminPermission('payments.refund');
  if ('response' in authorization) return authorization.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Enter a valid order ID and optional whole-kobo refund amount.' }, { status: 400 });
  }

  try {
    return NextResponse.json(await createPaystackRefund(
      parsed.data.orderId,
      parsed.data.amountKobo,
      authorization.userId,
    ));
  } catch (error) {
    if (error instanceof PaymentRequestError || error instanceof PaystackRequestError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    throw error;
  }
}

export const POST = instrumentHttpHandler(
  '/api/admin/orders/paystack-refund',
  'POST',
  postPaystackRefund,
);
