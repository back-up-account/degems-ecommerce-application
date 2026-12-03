import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeAdminPermission } from '@api/lib/admin-api-auth';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { PaymentRequestError } from '@api/lib/payment-settlement';
import { PaystackRequestError, verifyAndSettlePaystackAttempt } from '@api/lib/paystack';
import { prisma } from '@api/lib/prisma';

const requestSchema = z.object({ orderId: z.string().uuid() }).strict();

async function postReconcilePaystackOrder(request: Request) {
  const authorization = await authorizeAdminPermission('payments.confirm');
  if ('response' in authorization) return authorization.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: 'Enter a valid order ID.' }, { status: 400 });
  }

  const order = await prisma.order.findUnique({
    where: { id: parsed.data.orderId },
    include: { payment: { include: { attempts: { orderBy: { createdAt: 'desc' }, take: 1 } } } },
  });
  const attempt = order?.payment?.attempts[0];
  if (!order?.payment || order.payment.method !== 'paystack' || !attempt) {
    return NextResponse.json({ message: 'A Paystack payment attempt was not found for this order.' }, { status: 404 });
  }

  let result: { status: string; alreadyConfirmed?: boolean; throttled?: boolean };
  try {
    result = await verifyAndSettlePaystackAttempt(attempt.reference, {
      actorId: authorization.userId,
      force: true,
    });
  } catch (error) {
    await prisma.paymentReconciliationLog.create({
      data: {
        orderId: order.id,
        paymentId: order.payment.id,
        attemptId: attempt.id,
        actorId: authorization.userId,
        action: 'paystack.admin.reconcile',
        result: 'verification_failed',
        details: { message: error instanceof Error ? error.message : 'Provider verification failed.' },
      },
    });
    if (error instanceof PaymentRequestError || error instanceof PaystackRequestError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }
    throw error;
  }

  await prisma.paymentReconciliationLog.create({
    data: {
      orderId: order.id,
      paymentId: order.payment.id,
      attemptId: attempt.id,
      actorId: authorization.userId,
      action: 'paystack.admin.reconcile',
      result: result.status,
      details: { reference: attempt.reference, throttled: result.throttled ?? false },
    },
  });
  return NextResponse.json(result);
}

export const POST = instrumentHttpHandler(
  '/api/admin/orders/paystack-reconcile',
  'POST',
  postReconcilePaystackOrder,
);
