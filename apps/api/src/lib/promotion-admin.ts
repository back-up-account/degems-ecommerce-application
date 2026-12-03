import { Prisma, type PromotionCampaign } from '@prisma/client';
import { prisma } from '@api/lib/prisma';
import { calculateEffectivePrice } from '@api/lib/pricing';
import type { PromotionCampaignInput } from '@api/lib/promotion-validation';

type PromotionReader = Pick<Prisma.TransactionClient, 'category' | 'product' | 'productVariant' | 'promotionCampaign'>;

export class PromotionAdminError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
    this.name = 'PromotionAdminError';
  }
}

function targetIds(input: PromotionCampaignInput) {
  return {
    categoryIds: input.targets.flatMap((target) => target.type === 'category' ? [target.id] : []),
    productIds: input.targets.flatMap((target) => target.type === 'product' ? [target.id] : []),
    variantIds: input.targets.flatMap((target) => target.type === 'variant' ? [target.id] : []),
  };
}

async function validateTargets(reader: PromotionReader, input: PromotionCampaignInput) {
  const ids = targetIds(input);
  const [categories, products, variants] = await Promise.all([
    ids.categoryIds.length
      ? reader.category.findMany({ where: { id: { in: ids.categoryIds } }, select: { id: true } })
      : [],
    ids.productIds.length
      ? reader.product.findMany({ where: { id: { in: ids.productIds } }, select: { id: true } })
      : [],
    ids.variantIds.length
      ? reader.productVariant.findMany({
        where: { id: { in: ids.variantIds }, active: true },
        select: { id: true, productId: true },
      })
      : [],
  ]);
  if (categories.length !== ids.categoryIds.length
    || products.length !== ids.productIds.length
    || variants.length !== ids.variantIds.length) {
    throw new PromotionAdminError('One or more selected categories, products, or active variants no longer exist.', 400);
  }
  return new Map(variants.map((variant) => [variant.id, variant.productId]));
}

type TargetProduct = {
  id: string;
  categoryId: string;
  price: number;
  variants: Array<{ id: string; price: number | null }>;
};

type AffectedItem = {
  productId: string;
  categoryId: string;
  variantId: string | null;
  regularPrice: number;
};

function targetAppliesToItem(
  targets: Array<{ categoryId: string | null; productId: string | null; variantId: string | null }>,
  item: Pick<AffectedItem, 'productId' | 'categoryId' | 'variantId'>,
) {
  return targets.some((target) => {
    if (target.categoryId) return target.categoryId === item.categoryId;
    if (target.productId !== item.productId) return false;
    return target.variantId === null || target.variantId === item.variantId;
  });
}

async function getAffectedItems(reader: PromotionReader, input: PromotionCampaignInput): Promise<AffectedItem[]> {
  const ids = targetIds(input);
  const scopes: Prisma.ProductWhereInput[] = [];
  if (ids.categoryIds.length) scopes.push({ categoryId: { in: ids.categoryIds } });
  if (ids.productIds.length) scopes.push({ id: { in: ids.productIds } });
  if (ids.variantIds.length) scopes.push({ variants: { some: { id: { in: ids.variantIds }, active: true } } });

  const products: TargetProduct[] = await reader.product.findMany({
    where: { OR: scopes },
    select: {
      id: true,
      categoryId: true,
      price: true,
      variants: { where: { active: true }, select: { id: true, price: true } },
    },
  });
  const items = new Map<string, AffectedItem>();
  for (const product of products) {
    const activeVariants = product.variants;
    const itemVariants = activeVariants.length > 0
      ? activeVariants.map((variant) => ({ id: variant.id, price: variant.price ?? product.price }))
      : [{ id: null, price: product.price }];

    for (const variant of itemVariants) {
      const item = {
        productId: product.id,
        categoryId: product.categoryId,
        variantId: variant.id,
        regularPrice: variant.price,
      };
      if (targetAppliesToItem(
        input.targets.map((target) => ({
          categoryId: target.type === 'category' ? target.id : null,
          productId: target.type === 'category' ? null : target.type === 'product'
            ? target.id
            : products.find((candidate) => candidate.variants.some((entry) => entry.id === target.id))?.id ?? null,
          variantId: target.type === 'variant' ? target.id : null,
        })),
        item,
      )) {
        items.set(`${item.productId}:${item.variantId ?? ''}`, item);
      }
    }
  }
  return [...items.values()];
}

function campaignTargetsOverlap(
  candidateItems: AffectedItem[],
  existingTargets: Array<{ categoryId: string | null; productId: string | null; variantId: string | null }>,
) {
  return candidateItems.some((item) => targetAppliesToItem(existingTargets, item));
}

async function validatePublish(
  reader: PromotionReader,
  input: PromotionCampaignInput,
  exceptCampaignId?: string,
) {
  const affectedItems = await getAffectedItems(reader, input);
  if (affectedItems.length === 0) {
    throw new PromotionAdminError('The selected targets do not include any products currently available in the catalog.', 409);
  }

  for (const item of affectedItems) {
    calculateEffectivePrice(item.regularPrice, {
      id: 'preview',
      name: input.name,
      discountType: input.discountType,
      discountValue: input.discountValue,
    });
  }

  const overlappingCampaigns = await reader.promotionCampaign.findMany({
    where: {
      status: 'PUBLISHED',
      startsAt: { lt: input.endsAt },
      endsAt: { gt: input.startsAt },
      ...(exceptCampaignId ? { id: { not: exceptCampaignId } } : {}),
    },
    include: { targets: { select: { categoryId: true, productId: true, variantId: true } } },
  });
  const conflict = overlappingCampaigns.find((campaign) => (
    campaignTargetsOverlap(affectedItems, campaign.targets)
  ));
  if (conflict) {
    throw new PromotionAdminError(
      `This schedule overlaps the published campaign "${conflict.name}" for at least one selected item. Promotions cannot stack.`,
      409,
    );
  }
}

function campaignTargetCreateData(input: PromotionCampaignInput, variantProducts: Map<string, string>) {
  return input.targets.map((target) => {
    if (target.type === 'category') return { categoryId: target.id };
    if (target.type === 'product') return { productId: target.id };
    const productId = variantProducts.get(target.id);
    if (!productId) throw new PromotionAdminError('A selected variant is no longer available.', 400);
    return { productId, variantId: target.id };
  });
}

function campaignData(input: PromotionCampaignInput) {
  return {
    name: input.name,
    description: input.description || null,
    discountType: input.discountType,
    discountValue: input.discountValue,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
  };
}

export async function listPromotionManagementData() {
  const [campaigns, categories, products] = await Promise.all([
    prisma.promotionCampaign.findMany({
      include: {
        targets: {
          include: {
            category: { select: { id: true, name: true } },
            product: { select: { id: true, name: true } },
            variant: { select: { id: true, name: true, productId: true } },
          },
        },
      },
      orderBy: [{ updatedAt: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    }),
    prisma.category.findMany({ orderBy: { name: 'asc' }, select: { id: true, name: true } }),
    prisma.product.findMany({
      where: { published: true },
      orderBy: { name: 'asc' },
      select: {
        id: true,
        name: true,
        categoryId: true,
        price: true,
        variants: {
          where: { active: true },
          orderBy: { name: 'asc' },
          select: { id: true, name: true, price: true },
        },
      },
    }),
  ]);
  return { campaigns, categories, products };
}

export async function savePromotionCampaign(
  input: PromotionCampaignInput,
  actorId: string,
  campaignId?: string,
) {
  return prisma.$transaction(async (transaction) => {
    const variantProducts = await validateTargets(transaction, input);
    const existing = campaignId
      ? await transaction.promotionCampaign.findUnique({
        where: { id: campaignId },
        select: { id: true, name: true, status: true },
      })
      : null;
    if (campaignId && !existing) throw new PromotionAdminError('Campaign not found.', 404);
    if (existing && existing.status !== 'DRAFT' && existing.status !== 'PAUSED') {
      throw new PromotionAdminError('Only draft or paused campaigns can be edited. Pause a campaign before changing its details.', 409);
    }

    const targetData = campaignTargetCreateData(input, variantProducts);
    const campaign = existing
      ? await transaction.promotionCampaign.update({
        where: { id: existing.id },
        data: {
          ...campaignData(input),
          targets: { deleteMany: {}, create: targetData },
        },
        include: { targets: true },
      })
      : await transaction.promotionCampaign.create({
        data: { ...campaignData(input), targets: { create: targetData } },
        include: { targets: true },
      });

    await transaction.auditLog.create({
      data: {
        actorId,
        action: existing ? 'promotion.campaign.updated' : 'promotion.campaign.created',
        entityType: 'PromotionCampaign',
        entityId: campaign.id,
        details: {
          name: campaign.name,
          status: campaign.status,
          discountType: campaign.discountType,
          discountValue: campaign.discountValue,
          startsAt: campaign.startsAt.toISOString(),
          endsAt: campaign.endsAt.toISOString(),
          targetCount: targetData.length,
        },
      },
    });
    return campaign;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function changePromotionStatus(
  campaignId: string,
  action: 'publish' | 'pause' | 'withdraw',
  actorId: string,
) {
  return prisma.$transaction(async (transaction) => {
    const campaign = await transaction.promotionCampaign.findUnique({
      where: { id: campaignId },
      include: { targets: { select: { categoryId: true, productId: true, variantId: true } } },
    });
    if (!campaign) throw new PromotionAdminError('Campaign not found.', 404);

    if (action === 'publish') {
      if (campaign.status === 'WITHDRAWN') {
        throw new PromotionAdminError('Withdrawn campaigns cannot be republished. Create a new draft instead.', 409);
      }
      if (campaign.endsAt <= new Date()) {
        throw new PromotionAdminError('An expired campaign cannot be published.', 409);
      }
      const targets: PromotionCampaignInput['targets'] = campaign.targets.map((target) => {
        if (target.categoryId) return { type: 'category', id: target.categoryId };
        if (target.variantId) return { type: 'variant', id: target.variantId };
        if (target.productId) return { type: 'product', id: target.productId };
        throw new PromotionAdminError('This campaign has an invalid target.', 409);
      });
      const input: PromotionCampaignInput = {
        name: campaign.name,
        description: campaign.description,
        discountType: campaign.discountType,
        discountValue: campaign.discountValue,
        startsAt: campaign.startsAt,
        endsAt: campaign.endsAt,
        targets,
      };
      await validatePublish(transaction, input, campaign.id);
    } else if (action === 'pause' && campaign.status !== 'PUBLISHED') {
      throw new PromotionAdminError('Only published campaigns can be paused.', 409);
    } else if (action === 'withdraw' && campaign.status === 'WITHDRAWN') {
      throw new PromotionAdminError('This campaign has already been withdrawn.', 409);
    }

    const nextStatus: PromotionCampaign['status'] = action === 'publish'
      ? 'PUBLISHED'
      : action === 'pause'
        ? 'PAUSED'
        : 'WITHDRAWN';
    const updated = await transaction.promotionCampaign.update({
      where: { id: campaign.id },
      data: { status: nextStatus },
    });
    await transaction.auditLog.create({
      data: {
        actorId,
        action: `promotion.campaign.${action === 'publish' ? 'published' : action === 'pause' ? 'paused' : 'withdrawn'}`,
        entityType: 'PromotionCampaign',
        entityId: campaign.id,
        details: { name: campaign.name, previousStatus: campaign.status, status: nextStatus },
      },
    });
    return updated;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}
