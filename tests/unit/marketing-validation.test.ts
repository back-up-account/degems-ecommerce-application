import { describe, expect, it } from 'vitest';
import { storefrontBannerInputSchema } from '@api/lib/banner-validation';
import { promotionCampaignInputSchema } from '@api/lib/promotion-validation';

const start = '2027-01-01T00:00:00.000Z';
const end = '2027-01-02T00:00:00.000Z';
const productId = 'c53df2c5-58f6-4e51-987a-6954efc1fb2c';

describe('promotion campaign validation', () => {
  it('accepts a scheduled whole-basis-point discount for a unique product target', () => {
    expect(promotionCampaignInputSchema.safeParse({
      name: 'New year offer',
      description: null,
      discountType: 'PERCENTAGE',
      discountValue: 1_500,
      startsAt: start,
      endsAt: end,
      targets: [{ type: 'product', id: productId }],
    }).success).toBe(true);
  });

  it('rejects a full-price discount, invalid period, or duplicate target', () => {
    const base = {
      name: 'Offer',
      description: null,
      discountType: 'PERCENTAGE',
      discountValue: 1_500,
      startsAt: start,
      endsAt: end,
      targets: [{ type: 'product', id: productId }],
    };
    expect(promotionCampaignInputSchema.safeParse({ ...base, discountValue: 10_000 }).success).toBe(false);
    expect(promotionCampaignInputSchema.safeParse({ ...base, endsAt: start }).success).toBe(false);
    expect(promotionCampaignInputSchema.safeParse({
      ...base,
      targets: [{ type: 'product', id: productId }, { type: 'product', id: productId }],
    }).success).toBe(false);
  });
});

describe('storefront banner validation', () => {
  const banner = {
    headline: 'A new season',
    description: 'Explore the collection.',
    type: 'ANNOUNCEMENT',
    imageUrl: null,
    backgroundColor: '#f5f5f4',
    ctaLabel: 'Shop now',
    ctaUrl: '/products',
    placement: 'HOME_ANNOUNCEMENT',
    displayOrder: 1,
    startsAt: start,
    endsAt: end,
  };

  it('accepts a safe scheduled banner with a local CTA', () => {
    expect(storefrontBannerInputSchema.safeParse(banner).success).toBe(true);
  });

  it('rejects unsafe CTA protocols and incomplete CTA pairs', () => {
    expect(storefrontBannerInputSchema.safeParse({ ...banner, ctaUrl: 'javascript:alert(1)' }).success).toBe(false);
    expect(storefrontBannerInputSchema.safeParse({ ...banner, ctaLabel: null }).success).toBe(false);
  });
});
