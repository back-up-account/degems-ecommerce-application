import { describe, expect, it } from 'vitest';
import { calculateDeliveryDeadline } from '@api/lib/delivery-deadline';

describe('delivery deadline calculation', () => {
  const paymentConfirmedAt = new Date('2026-11-18T10:00:00.000Z');

  it('anchors the maximum deadline to the actual payment confirmation time', () => {
    expect(calculateDeliveryDeadline(paymentConfirmedAt, 3, null).toISOString())
      .toBe('2026-11-21T10:00:00.000Z');
  });

  it('preserves an existing deadline within the valid payment-relative window', () => {
    const existingDeadlineAt = new Date('2026-11-20T10:00:00.000Z');
    expect(calculateDeliveryDeadline(paymentConfirmedAt, 3, existingDeadlineAt)).toBe(existingDeadlineAt);
  });

  it('replaces an expired or over-three-day deadline with the maximum commitment', () => {
    expect(calculateDeliveryDeadline(
      paymentConfirmedAt,
      3,
      new Date('2026-11-18T09:59:59.999Z'),
    ).toISOString()).toBe('2026-11-21T10:00:00.000Z');
    expect(calculateDeliveryDeadline(
      paymentConfirmedAt,
      3,
      paymentConfirmedAt,
    ).toISOString()).toBe('2026-11-21T10:00:00.000Z');
    expect(calculateDeliveryDeadline(
      paymentConfirmedAt,
      3,
      new Date('2026-11-22T10:00:00.000Z'),
    ).toISOString()).toBe('2026-11-21T10:00:00.000Z');
  });

  it('honors a stricter configured commitment and rejects invalid settings', () => {
    expect(calculateDeliveryDeadline(paymentConfirmedAt, 2, null).toISOString())
      .toBe('2026-11-20T10:00:00.000Z');
    expect(() => calculateDeliveryDeadline(paymentConfirmedAt, 4, null)).toThrow(RangeError);
    expect(() => calculateDeliveryDeadline(paymentConfirmedAt, 0, null)).toThrow(RangeError);
  });
});
