import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import type { GuestCheckoutDetails } from '@api/lib/checkout-validation';
import type { PickupLocationSummary } from '@api/lib/delivery';

type CheckoutQuoteLine = {
  productId: string;
  variantId: string | null;
  quantity: number;
  unitPrice: number;
};

type CheckoutQuoteContext = {
  cartId: string;
  customer: GuestCheckoutDetails;
  items: CheckoutQuoteLine[];
  delivery: {
    deliveryMethod: 'pickup' | 'door_delivery';
    deliveryFee: number;
    deliveryZoneId: string | null;
    deliveryZoneName: string | null;
    deliveryAddress: string | null;
    pickupLocationId: string | null;
    pickupLocationSnapshot: PickupLocationSummary | null;
    estimatedDeliveryMinBusinessDays: number | null;
    estimatedDeliveryMaxBusinessDays: number | null;
    estimatedDeliveryStartDate: string | null;
    estimatedDeliveryEndDate: string | null;
  };
  subtotal: number;
  deliveryFee: number;
  couponCode?: string | null;
  couponDiscount?: number;
  total: number;
};

const claimsSchema = z.object({
  version: z.literal(1),
  cartId: z.string().uuid(),
  cartFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  deliveryFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  subtotal: z.number().int().nonnegative(),
  deliveryFee: z.number().int().nonnegative(),
  couponCode: z.string().nullable().optional(),
  couponDiscount: z.number().int().nonnegative().optional(),
  total: z.number().int().nonnegative(),
  expiresAt: z.number().int().positive(),
}).strict();

export class CheckoutQuoteChangedError extends Error {
  constructor() {
    super('Your cart or delivery price changed. Review the latest quote and try again.');
    this.name = 'CheckoutQuoteChangedError';
  }
}

function getSigningSecret() {
  const secret = process.env.NEXTAUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error('NEXTAUTH_SECRET must contain at least 32 characters to sign checkout quotes.');
  }
  return createHmac('sha256', secret).update('degems-checkout-quote:v1').digest();
}

function fingerprint(value: unknown) {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

function getCartFingerprint(items: CheckoutQuoteLine[]) {
  const normalizedItems = [...items]
    .map(({ productId, variantId, quantity, unitPrice }) => ({
      productId,
      variantId,
      quantity,
      unitPrice,
    }))
    .sort((left, right) => left.productId.localeCompare(right.productId)
      || (left.variantId ?? '').localeCompare(right.variantId ?? ''));
  return fingerprint(normalizedItems);
}

function getDeliveryFingerprint(context: CheckoutQuoteContext) {
  const selection = context.customer.deliveryMethod === 'pickup'
    ? { deliveryMethod: context.customer.deliveryMethod, pickupLocationId: context.customer.pickupLocationId ?? null }
    : {
      deliveryMethod: context.customer.deliveryMethod,
      deliveryZoneId: context.customer.deliveryZoneId,
      deliveryAddress: context.customer.deliveryAddress,
    };
  return fingerprint({ selection, delivery: context.delivery });
}

export function createCheckoutQuoteToken(context: CheckoutQuoteContext, now = Date.now()) {
  const expiresAt = now + 10 * 60 * 1000;
  const claims = {
    version: 1 as const,
    cartId: context.cartId,
    cartFingerprint: getCartFingerprint(context.items),
    deliveryFingerprint: getDeliveryFingerprint(context),
    subtotal: context.subtotal,
    deliveryFee: context.deliveryFee,
    couponCode: context.couponCode ?? null,
    couponDiscount: context.couponDiscount ?? 0,
    total: context.total,
    expiresAt,
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const signature = createHmac('sha256', getSigningSecret()).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export function assertCheckoutQuoteToken(
  token: string,
  context: CheckoutQuoteContext,
  now = Date.now(),
) {
  const [payload, signature, ...extraParts] = token.split('.');
  if (!payload || !signature || extraParts.length > 0) throw new CheckoutQuoteChangedError();

  const expectedSignature = createHmac('sha256', getSigningSecret()).update(payload).digest();
  const actualSignature = Buffer.from(signature, 'base64url');
  if (actualSignature.length !== expectedSignature.length
    || !timingSafeEqual(actualSignature, expectedSignature)) {
    throw new CheckoutQuoteChangedError();
  }

  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    throw new CheckoutQuoteChangedError();
  }

  const parsed = claimsSchema.safeParse(decoded);
  if (!parsed.success || parsed.data.expiresAt <= now) throw new CheckoutQuoteChangedError();

  const claims = parsed.data;
  if (claims.cartId !== context.cartId
    || claims.cartFingerprint !== getCartFingerprint(context.items)
    || claims.deliveryFingerprint !== getDeliveryFingerprint(context)
    || claims.subtotal !== context.subtotal
    || claims.deliveryFee !== context.deliveryFee
    || (claims.couponCode ?? null) !== (context.couponCode ?? null)
    || (claims.couponDiscount ?? 0) !== (context.couponDiscount ?? 0)
    || claims.total !== context.total) {
    throw new CheckoutQuoteChangedError();
  }
}
