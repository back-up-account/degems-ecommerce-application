import { describe, expect, it } from 'vitest';
import { calculateCouponDiscount, CouponValidationError } from '@api/lib/coupons';

const now = new Date('2026-12-01T10:00:00.000Z');
const coupon = {
  discountType: 'PERCENTAGE' as const,
  discountValue: 1500,
  minimumSubtotal: 100_000,
  maximumDiscount: 50_000,
  usageLimit: 5,
  usageCount: 1,
  active: true,
  startsAt: new Date('2026-11-01T00:00:00.000Z'),
  endsAt: new Date('2027-01-01T00:00:00.000Z'),
};

describe('coupon discount calculation', () => {
  it('applies percentage discounts and respects the maximum discount', () => {
    expect(calculateCouponDiscount(coupon, 1_000_000, 20_000, now)).toBe(50_000);
  });

  it('supports fixed discounts and free shipping', () => {
    expect(calculateCouponDiscount({ ...coupon, discountType: 'AMOUNT_OFF', discountValue: 12_500 }, 100_000, 20_000, now)).toBe(12_500);
    expect(calculateCouponDiscount({ ...coupon, discountType: 'FREE_SHIPPING' }, 100_000, 20_000, now)).toBe(20_000);
  });

  it('rejects expired, exhausted, and below-minimum coupons', () => {
    expect(() => calculateCouponDiscount({ ...coupon, endsAt: now }, 200_000, 0, now)).toThrow(CouponValidationError);
    expect(() => calculateCouponDiscount({ ...coupon, usageCount: 5 }, 200_000, 0, now)).toThrow(/usage limit/);
    expect(() => calculateCouponDiscount(coupon, 99_999, 0, now)).toThrow(/minimum spend/);
  });

  it('never allows a coupon to make merchandise free', () => {
    expect(calculateCouponDiscount({
      ...coupon,
      discountType: 'AMOUNT_OFF',
      discountValue: 100_000,
      maximumDiscount: null,
    }, 100_000, 20_000, now)).toBe(99_999);
  });
});
