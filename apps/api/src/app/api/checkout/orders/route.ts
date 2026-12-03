import { Prisma } from '@prisma/client';
import { getServerSession } from 'next-auth';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authConfig } from '@api/lib/auth';
import { getBankTransferDetails } from '@api/lib/bank-transfer';
import { getCurrentCartId } from '@api/lib/cart';
import { guestCheckoutSchema } from '@api/lib/checkout-validation';
import { DeliveryZoneUnavailableError, PickupLocationUnavailableError } from '@api/lib/delivery';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { createPendingOrder, OrderRequestError } from '@api/lib/orders';
import { isDemoEnvironment } from '@api/lib/demo-environment';
import { isPaystackEnabled } from '@api/lib/paystack';
import { prisma } from '@api/lib/prisma';

const idempotencyKeySchema = z.string().uuid();

async function postCheckoutOrder(request: Request) {
  if (!process.env.DATABASE_URL) {
    return NextResponse.json({ message: 'Product database is not configured.' }, { status: 503 });
  }

  const session = await getServerSession(authConfig);
  if (!session?.user.id) {
    return NextResponse.json({ message: 'Sign in to your customer account before placing an order.' }, { status: 401 });
  }
  if (session.user.role !== 'CUSTOMER') {
    return NextResponse.json({ message: 'A customer account is required to place an order.' }, { status: 403 });
  }

  const expirySecret = process.env.ORDER_EXPIRY_SECRET;
  const demoMode = process.env.DEMO_MODE === 'true';
  const demoCheckoutEnabled = demoMode
    && isDemoEnvironment()
    && process.env.DEMO_CHECKOUT_ENABLED === 'true';
  if ((demoMode
    ? !demoCheckoutEnabled || !expirySecret || expirySecret.length < 32
    : process.env.CHECKOUT_ORDERS_ENABLED !== 'true' || !expirySecret || expirySecret.length < 32)) {
    return NextResponse.json(
      { message: demoMode
        ? 'Demo checkout is unavailable until the isolated demo environment and expiry operations are configured.'
        : 'Order placement is disabled until payment and reservation-expiry operations are configured.' },
      { status: 503 },
    );
  }
  const parsed = await parseCheckoutRequest(request);
  if (parsed instanceof NextResponse) return parsed;
  const paymentMethod = demoMode ? 'demo' : parsed.paymentMethod;
  if (paymentMethod === 'bank_transfer' && !getBankTransferDetails()) {
    return NextResponse.json({ message: 'Bank transfer instructions are not configured.' }, { status: 503 });
  }
  if (paymentMethod === 'paystack' && !isPaystackEnabled()) {
    return NextResponse.json({ message: 'Paystack checkout is not enabled.' }, { status: 503 });
  }

  const idempotencyKey = idempotencyKeySchema.safeParse(request.headers.get('idempotency-key'));
  if (!idempotencyKey.success) {
    return NextResponse.json({ message: 'A valid Idempotency-Key header is required.' }, { status: 400 });
  }

  const cartId = await getCurrentCartId();
  if (!cartId) {
    return NextResponse.json({ message: 'Your cart is empty or has expired.' }, { status: 409 });
  }
  const accountCart = await prisma.cart.findUnique({
    where: { userId: session.user.id },
    select: { id: true },
  });
  if (accountCart?.id !== cartId) {
    return NextResponse.json({ message: 'Your cart could not be matched to your signed-in account. Refresh the cart and try again.' }, { status: 409 });
  }

  try {
    const result = await createPendingOrder({
      cartId,
      idempotencyKey: idempotencyKey.data,
      customer: parsed.customer,
      quoteToken: parsed.quoteToken,
      paymentMethod,
    });
    return NextResponse.json(
      { order: result.order },
      { status: result.created ? 201 : 200, headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (error) {
    if (error instanceof OrderRequestError) {
      return NextResponse.json({ message: error.message }, { status: error.status });
    }

    if (error instanceof DeliveryZoneUnavailableError) {
      return NextResponse.json({ message: error.message }, { status: 409 });
    }

    if (error instanceof PickupLocationUnavailableError) {
      return NextResponse.json({ message: error.message }, { status: 409 });
    }

    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2034') {
      return NextResponse.json(
        { message: 'Inventory changed during checkout. Retry with the same Idempotency-Key.' },
        { status: 409 },
      );
    }

    throw error;
  }
}

async function parseCheckoutRequest(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: 'Request body must be valid JSON.' }, { status: 400 });
  }

  const quoteTokenCandidate = typeof body === 'object' && body !== null && 'quoteToken' in body
    ? body.quoteToken
    : undefined;
  const quoteToken = z.string().max(4096).regex(/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/)
    .optional().safeParse(quoteTokenCandidate);
  if (!quoteToken.success) {
    return NextResponse.json({ message: 'Checkout quote is invalid. Review your order and request a new quote.' }, { status: 400 });
  }

  const paymentMethodCandidate = typeof body === 'object' && body !== null && 'paymentMethod' in body
    ? body.paymentMethod
    : undefined;
  const paymentMethod = z.enum(['bank_transfer', 'paystack']).optional().safeParse(paymentMethodCandidate);
  if (!paymentMethod.success) {
    return NextResponse.json({ message: 'Choose a supported payment method.' }, { status: 400 });
  }

  const parsed = guestCheckoutSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { message: 'Check your contact and delivery details.', errors: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }
  return {
    customer: parsed.data,
    quoteToken: quoteToken.data,
    paymentMethod: paymentMethod.data ?? 'bank_transfer',
  };
}

export const POST = instrumentHttpHandler('/api/checkout/orders', 'POST', postCheckoutOrder);
