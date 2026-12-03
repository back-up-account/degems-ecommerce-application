import { describe, expect, it } from 'vitest';
import {
  calculateEffectivePrice,
  promotionTargetsItem,
} from '@api/lib/pricing';

describe('effective campaign pricing', () => {
  it('applies percentage discounts in whole kobo using floor rounding', () => {
    expect(calculateEffectivePrice(1_003, {
      id: 'campaign-1',
      name: 'Seasonal sale',
      discountType: 'PERCENTAGE',
      discountValue: 3_333,
    })).toEqual({
      regularPrice: 1_003,
      price: 669,
      discountAmount: 334,
      discountPercentage: 33,
      promotionCampaignId: 'campaign-1',
      promotionCampaignName: 'Seasonal sale',
    });
  });

  it('applies fixed kobo discounts and rejects discounts that erase the price', () => {
    expect(calculateEffectivePrice(1_000, {
      id: 'campaign-2',
      name: 'Fixed saving',
      discountType: 'AMOUNT_OFF',
      discountValue: 125,
    }).price).toBe(875);
    expect(() => calculateEffectivePrice(100, {
      id: 'campaign-3',
      name: 'Invalid fixed saving',
      discountType: 'AMOUNT_OFF',
      discountValue: 100,
    })).toThrow(/positive selling price/);
  });
});

describe('promotion target matching', () => {
  const product = { productId: 'product-1', categoryId: 'category-1', variantId: 'variant-1' };

  it('matches catalogue and product-wide targets to all eligible variants', () => {
    expect(promotionTargetsItem({
      targets: [{ categoryId: 'category-1', productId: null, variantId: null }],
    }, product)).toBe(true);
    expect(promotionTargetsItem({
      targets: [{ categoryId: null, productId: 'product-1', variantId: null }],
    }, product)).toBe(true);
  });

  it('matches variant targets only to the selected variant', () => {
    const campaign = {
      targets: [{ categoryId: null, productId: 'product-1', variantId: 'variant-1' }],
    };
    expect(promotionTargetsItem(campaign, product)).toBe(true);
    expect(promotionTargetsItem(campaign, { ...product, variantId: 'variant-2' })).toBe(false);
  });
});
