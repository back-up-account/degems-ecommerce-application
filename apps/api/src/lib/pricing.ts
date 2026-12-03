import { Prisma } from '@prisma/client';

type PromotionReader = Pick<Prisma.TransactionClient, 'promotionCampaign'>;
type ProductPricingReader = Pick<Prisma.TransactionClient, 'product' | 'promotionCampaign'>;

const activePromotionSelection = {
  targets: {
    select: {
      categoryId: true,
      productId: true,
      variantId: true,
    },
  },
} satisfies Prisma.PromotionCampaignInclude;

export type ActivePromotion = Prisma.PromotionCampaignGetPayload<{
  include: typeof activePromotionSelection;
}>;

export type EffectivePrice = {
  regularPrice: number;
  price: number;
  discountAmount: number;
  discountPercentage: number;
  promotionCampaignId: string | null;
  promotionCampaignName: string | null;
};

export class PromotionPricingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PromotionPricingError';
  }
}

export async function loadActivePromotions(
  reader: PromotionReader,
  input: { productIds: string[]; categoryIds: string[]; variantIds: string[] },
  at = new Date(),
) {
  const scopes: Prisma.PromotionTargetWhereInput[] = [];
  if (input.productIds.length > 0) scopes.push({ productId: { in: input.productIds } });
  if (input.categoryIds.length > 0) scopes.push({ categoryId: { in: input.categoryIds } });
  if (input.variantIds.length > 0) scopes.push({ variantId: { in: input.variantIds } });
  if (scopes.length === 0) return [];

  return reader.promotionCampaign.findMany({
    where: {
      status: 'PUBLISHED',
      startsAt: { lte: at },
      endsAt: { gt: at },
      targets: { some: { OR: scopes } },
    },
    include: activePromotionSelection,
    orderBy: { createdAt: 'asc' },
  });
}

export async function loadScheduledPromotions(
  reader: PromotionReader,
  input: { productIds: string[]; categoryIds: string[]; variantIds: string[] },
  at = new Date(),
) {
  const scopes: Prisma.PromotionTargetWhereInput[] = [];
  if (input.productIds.length > 0) scopes.push({ productId: { in: input.productIds } });
  if (input.categoryIds.length > 0) scopes.push({ categoryId: { in: input.categoryIds } });
  if (input.variantIds.length > 0) scopes.push({ variantId: { in: input.variantIds } });
  if (scopes.length === 0) return [];

  return reader.promotionCampaign.findMany({
    where: {
      status: 'PUBLISHED',
      endsAt: { gt: at },
      targets: { some: { OR: scopes } },
    },
    include: activePromotionSelection,
    orderBy: { startsAt: 'asc' },
  });
}

export function promotionTargetsItem(
  campaign: Pick<ActivePromotion, 'targets'>,
  input: { productId: string; categoryId: string; variantId: string | null },
) {
  return campaign.targets.some((target) => {
    if (target.categoryId) return target.categoryId === input.categoryId;
    if (target.productId !== input.productId) return false;
    return target.variantId === null || target.variantId === input.variantId;
  });
}

export function getApplicablePromotion(
  campaigns: readonly ActivePromotion[],
  input: { productId: string; categoryId: string; variantId: string | null },
) {
  const applicable = campaigns.filter((campaign) => promotionTargetsItem(campaign, input));
  if (applicable.length > 1) {
    throw new PromotionPricingError('More than one active promotion applies to this item.');
  }
  return applicable[0] ?? null;
}

export function calculateEffectivePrice(
  regularPrice: number,
  campaign: Pick<ActivePromotion, 'id' | 'name' | 'discountType' | 'discountValue'> | null,
): EffectivePrice {
  if (!Number.isSafeInteger(regularPrice) || regularPrice <= 0) {
    throw new PromotionPricingError('Product price must be a positive whole-kobo amount.');
  }
  if (!campaign) {
    return {
      regularPrice,
      price: regularPrice,
      discountAmount: 0,
      discountPercentage: 0,
      promotionCampaignId: null,
      promotionCampaignName: null,
    };
  }

  const discountAmount = campaign.discountType === 'PERCENTAGE'
    ? Math.floor((regularPrice * campaign.discountValue) / 10_000)
    : campaign.discountValue;
  if (!Number.isSafeInteger(discountAmount) || discountAmount <= 0 || discountAmount >= regularPrice) {
    throw new PromotionPricingError('The promotion must produce a discount and leave a positive selling price.');
  }

  return {
    regularPrice,
    price: regularPrice - discountAmount,
    discountAmount,
    discountPercentage: Math.floor((discountAmount * 100) / regularPrice),
    promotionCampaignId: campaign.id,
    promotionCampaignName: campaign.name,
  };
}

export async function ensureProductCampaignPrices(
  reader: ProductPricingReader,
  productId: string,
  at = new Date(),
) {
  const product = await reader.product.findUnique({
    where: { id: productId },
    select: {
      id: true,
      categoryId: true,
      price: true,
      variants: { where: { active: true }, select: { id: true, price: true } },
    },
  });
  if (!product) return;

  const campaigns = await loadScheduledPromotions(reader, {
    productIds: [product.id],
    categoryIds: [product.categoryId],
    variantIds: product.variants.map((variant) => variant.id),
  }, at);
  const items = product.variants.length > 0
    ? product.variants.map((variant) => ({
      productId: product.id,
      categoryId: product.categoryId,
      variantId: variant.id,
      regularPrice: variant.price ?? product.price,
    }))
    : [{
      productId: product.id,
      categoryId: product.categoryId,
      variantId: null,
      regularPrice: product.price,
    }];

  for (const item of items) {
    const applicable = campaigns.filter((campaign) => promotionTargetsItem(campaign, item));
    for (const campaign of applicable) calculateEffectivePrice(item.regularPrice, campaign);
    for (let index = 0; index < applicable.length; index += 1) {
      const campaign = applicable[index];
      if (applicable.slice(index + 1).some((other) => (
        campaign.startsAt < other.endsAt && campaign.endsAt > other.startsAt
      ))) {
        throw new PromotionPricingError('Published campaign schedules overlap for this product. Resolve the campaigns before changing its price.');
      }
    }
  }
}
