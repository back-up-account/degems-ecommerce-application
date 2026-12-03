import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  isPaystackEnabled,
  toPaystackMinorUnits,
  verifyPaystackWebhookSignature,
} from '@api/lib/paystack';
import { PaymentRequestError } from '@api/lib/payment-settlement';

describe('Paystack payment boundaries', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('keeps Paystack disabled unless the explicit feature flag is true', () => {
    expect(isPaystackEnabled({})).toBe(false);
    expect(isPaystackEnabled({ PAYSTACK_ENABLED: 'false' })).toBe(false);
    expect(isPaystackEnabled({ PAYSTACK_ENABLED: 'true' })).toBe(true);
  });

  it('uses integer kobo directly as provider minor units', () => {
    expect(toPaystackMinorUnits(12_345)).toBe(12_345);
    expect(() => toPaystackMinorUnits(12.5)).toThrow(PaymentRequestError);
    expect(() => toPaystackMinorUnits(0)).toThrow(PaymentRequestError);
  });

  it('verifies the exact raw webhook bytes with HMAC-SHA512', () => {
    const secret = 'sk_test_unit_test_secret';
    const body = '{"event":"charge.success","data":{"reference":"DG-PAY-1"}}';
    const signature = createHmac('sha512', secret).update(body).digest('hex');

    expect(verifyPaystackWebhookSignature(body, signature, secret)).toBe(true);
    expect(verifyPaystackWebhookSignature(`${body} `, signature, secret)).toBe(false);
    expect(verifyPaystackWebhookSignature(body, 'not-a-signature', secret)).toBe(false);
  });
});
