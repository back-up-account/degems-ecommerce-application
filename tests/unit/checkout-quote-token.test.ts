import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertCheckoutQuoteToken,
  CheckoutQuoteChangedError,
  createCheckoutQuoteToken,
} from '@api/lib/checkout-quote-token';
import type { GuestCheckoutDetails } from '@api/lib/checkout-validation';

const customer = {
  fullName: 'Test Customer',
  email: 'test@example.test',
  phone: '+2348012345678',
  deliveryMethod: 'door_delivery',
  deliveryZoneId: '00000000-0000-4000-8000-000000000001',
  deliveryAddress: '12 Test Street, Lagos',
} satisfies GuestCheckoutDetails;

const context = {
  cartId: '00000000-0000-4000-8000-000000000002',
  customer,
  items: [{
    productId: '00000000-0000-4000-8000-000000000003',
    variantId: null,
    quantity: 1,
    unitPrice: 5_000_000,
  }],
  delivery: {
    deliveryMethod: 'door_delivery',
    deliveryFee: 0,
    deliveryZoneId: '00000000-0000-4000-8000-000000000001',
    deliveryZoneName: 'Lagos',
    deliveryAddress: '12 Test Street, Lagos',
    pickupLocationId: null,
    pickupLocationSnapshot: null,
    estimatedDeliveryMinBusinessDays: 2,
    estimatedDeliveryMaxBusinessDays: 3,
    estimatedDeliveryStartDate: '2026-11-18',
    estimatedDeliveryEndDate: '2026-11-19',
  },
  subtotal: 5_000_000,
  deliveryFee: 0,
  total: 5_000_000,
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('checkout quote tokens', () => {
  it('accepts a current quote for the same cart and delivery selection', () => {
    vi.stubEnv('NEXTAUTH_SECRET', 'test-secret-with-more-than-thirty-two-characters');
    const now = 1_800_000_000_000;
    const token = createCheckoutQuoteToken(context, now);

    expect(() => assertCheckoutQuoteToken(token, context, now + 1)).not.toThrow();
  });

  it('rejects changed totals and modified token signatures', () => {
    vi.stubEnv('NEXTAUTH_SECRET', 'test-secret-with-more-than-thirty-two-characters');
    const token = createCheckoutQuoteToken(context);

    expect(() => assertCheckoutQuoteToken(token, { ...context, deliveryFee: 250_000, total: 5_250_000 }))
      .toThrow(CheckoutQuoteChangedError);
    const [payload, signature] = token.split('.');
    const tamperedSignature = `${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
    expect(() => assertCheckoutQuoteToken(`${payload}.${tamperedSignature}`, context))
      .toThrow(CheckoutQuoteChangedError);
  });

  it('rejects changed cart contents and delivery details even when totals match', () => {
    vi.stubEnv('NEXTAUTH_SECRET', 'test-secret-with-more-than-thirty-two-characters');
    const token = createCheckoutQuoteToken(context);

    expect(() => assertCheckoutQuoteToken(token, {
      ...context,
      items: [{ ...context.items[0], quantity: 2 }],
    })).toThrow(CheckoutQuoteChangedError);
    expect(() => assertCheckoutQuoteToken(token, {
      ...context,
      delivery: { ...context.delivery, deliveryAddress: '99 New Street, Lagos' },
    })).toThrow(CheckoutQuoteChangedError);
    expect(() => assertCheckoutQuoteToken(token, {
      ...context,
      delivery: { ...context.delivery, estimatedDeliveryMinBusinessDays: 3 },
    })).toThrow(CheckoutQuoteChangedError);
    expect(() => assertCheckoutQuoteToken(token, {
      ...context,
      delivery: { ...context.delivery, estimatedDeliveryStartDate: '2026-11-19' },
    })).toThrow(CheckoutQuoteChangedError);
  });

  it('rejects expired quotes', () => {
    vi.stubEnv('NEXTAUTH_SECRET', 'test-secret-with-more-than-thirty-two-characters');
    const now = 1_800_000_000_000;
    const token = createCheckoutQuoteToken(context, now);

    expect(() => assertCheckoutQuoteToken(token, context, now + 10 * 60 * 1000))
      .toThrow(CheckoutQuoteChangedError);
  });
});
