import type { CouponDiscountType, Prisma } from '@prisma/client';

export type CouponRules = {
  discountType: CouponDiscountType;
  discountValue: number;
  minimumSubtotal: number;
  maximumDiscount: number | null;
  usageLimit: number | null;
  usageCount: number;
  active: boolean;
  startsAt: Date;
  endsAt: Date;
};

export class CouponValidationError extends Error {
  constructor(message: string, readonly status = 400) {
    super(message);
    this.name = 'CouponValidationError';
  }
}

export function calculateCouponDiscount(
  coupon: CouponRules,
  subtotal: number,
  deliveryFee: number,
  at = new Date(),
) {
  if (!coupon.active || coupon.startsAt > at || coupon.endsAt <= at) {
    throw new CouponValidationError('This coupon is not currently valid.', 409);
  }

  if (coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit) {
    throw new CouponValidationError('This coupon has reached its usage limit.', 409);
  }
  if (subtotal < coupon.minimumSubtotal) {
    throw new CouponValidationError('Your order does not meet this coupon’s minimum spend.', 409);
  }
  if (![subtotal, deliveryFee].every((value) => Number.isSafeInteger(value) && value >= 0)) {
    throw new CouponValidationError('The order total is invalid.');
  }
  if (coupon.discountType === 'FREE_SHIPPING') {
    if (deliveryFee <= 0) throw new CouponValidationError('Free-shipping coupons apply to paid door delivery only.', 409);
    return deliveryFee;
  }
  if ((coupon.discountType === 'PERCENTAGE' && (coupon.discountValue <= 0 || coupon.discountValue >= 10_000))
    || (coupon.discountType === 'AMOUNT_OFF' && coupon.discountValue <= 0)) {
    throw new CouponValidationError('This coupon has invalid discount settings.', 409);
  }

  const rawDiscount = coupon.discountType === 'PERCENTAGE'
    ? Math.floor((subtotal * coupon.discountValue) / 10_000)
    : coupon.discountValue;
  if (!Number.isSafeInteger(rawDiscount) || rawDiscount <= 0) {
    throw new CouponValidationError('This coupon does not produce a valid discount.');
  }
  const cappedDiscount = coupon.maximumDiscount === null
    ? rawDiscount
    : Math.min(rawDiscount, coupon.maximumDiscount);
  const discount = Math.min(cappedDiscount, subtotal - 1);
  if (discount <= 0) throw new CouponValidationError('This coupon cannot reduce the order below a payable amount.', 409);
  return discount;
}

export async function releaseCouponRedemption(
  transaction: Pick<Prisma.TransactionClient, 'coupon' | 'couponRedemption'>,
  orderId: string,
) {
  const redemption = await transaction.couponRedemption.findUnique({
    where: { orderId },
    select: { id: true, couponId: true },
  });
  if (!redemption) return false;
  const deleted = await transaction.couponRedemption.deleteMany({ where: { id: redemption.id } });
  if (deleted.count !== 1) return false;
  const updated = await transaction.coupon.updateMany({
    where: { id: redemption.couponId, usageCount: { gt: 0 } },
    data: { usageCount: { decrement: 1 } },
  });
  if (updated.count !== 1) throw new Error('Coupon usage count could not be released.');
  return true;
}
