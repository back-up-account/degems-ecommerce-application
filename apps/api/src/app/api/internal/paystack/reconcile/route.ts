import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { reconcilePendingPaystackPayments } from '@api/lib/paystack';

async function postReconcilePaystack(request: Request) {
  const secret = process.env.PAYSTACK_RECONCILIATION_SECRET;
  if (!secret || secret.length < 32) {
    return NextResponse.json({ message: 'Paystack reconciliation is not configured.' }, { status: 503 });
  }

  const authorization = request.headers.get('authorization') ?? '';
  const supplied = Buffer.from(authorization.startsWith('Bearer ') ? authorization.slice(7) : '');
  const expected = Buffer.from(secret);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
    return NextResponse.json({ message: 'Unauthorized.' }, { status: 401 });
  }

  return NextResponse.json(await reconcilePendingPaystackPayments());
}

export const POST = instrumentHttpHandler(
  '/api/internal/paystack/reconcile',
  'POST',
  postReconcilePaystack,
);
