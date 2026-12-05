import { Prisma } from '@prisma/client';
import { prisma } from '@api/lib/prisma';
import {
  calculateEffectivePrice,
  getApplicablePromotion,
  loadActivePromotions,
} from '@api/lib/pricing';
import { isHttpsUrl } from '@api/lib/url-validation';

export type StoreProduct = {
  id: string;
  slug: string;
  name: string;
  category: string;
  price: number;
  regularPrice: number;
  discountAmount: number;
  discountPercentage: number;
  promotionCampaignId: string | null;
  promotionCampaignName: string | null;
  compareAtPrice?: number | null;
  stock: number;
  image: string;
  gallery: string[];
  badge?: string;
  featured: boolean;
  description: string;
  inStock: boolean;
  features: string[];
  variants: Array<{
    id: string;
    name: string;
    price: number;
    regularPrice: number;
    discountAmount: number;
    discountPercentage: number;
    promotionCampaignId: string | null;
    promotionCampaignName: string | null;
    stock: number;
  }>;
};

const productWithCategory = Prisma.validator<Prisma.ProductDefaultArgs>()({
  include: {
    category: true,
    variants: { where: { active: true }, orderBy: { name: 'asc' } },
  },
});

type ProductWithCategory = Prisma.ProductGetPayload<typeof productWithCategory>;

export class CatalogNotConfiguredError extends Error {
  constructor() {
    super('DATABASE_URL is not configured.');
    this.name = 'CatalogNotConfiguredError';
  }
}

export function getCatalogPagination(total: number, requestedPage = 1, pageSize = 24) {
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(requestedPage, pageCount);
  return { page, pageSize, total, pageCount };
}

function requireDatabaseConfiguration() {
  if (!process.env.DATABASE_URL) {
    throw new CatalogNotConfiguredError();
  }
}

function toStoreProduct(
  product: ProductWithCategory,
  promotions: Awaited<ReturnType<typeof loadActivePromotions>>,
): StoreProduct {
  const gallery = Array.isArray(product.gallery)
    ? [...new Set(product.gallery.filter((image): image is string => (
      typeof image === 'string'
      && image !== product.image
      && isHttpsUrl(image)
    )))]
    : [];

  const variantPrices = product.variants.map((variant) => {
    const regularPrice = variant.price ?? product.price;
    const campaign = getApplicablePromotion(promotions, {
      productId: product.id,
      categoryId: product.categoryId,
      variantId: variant.id,
    });
    return {
      id: variant.id,
      name: variant.name,
      stock: variant.stock,
      ...calculateEffectivePrice(regularPrice, campaign),
    };
  });
  const productCampaign = product.variants.length === 0
    ? getApplicablePromotion(promotions, {
      productId: product.id,
      categoryId: product.categoryId,
      variantId: null,
    })
    : null;
  const productPrice = product.variants.length > 0
    ? variantPrices.reduce((lowest, variant) => variant.price < lowest.price ? variant : lowest)
    : calculateEffectivePrice(product.price, productCampaign);

  return {
    id: product.id,
    slug: product.slug,
    name: product.name,
    category: product.category.name,
    price: productPrice.price,
    regularPrice: productPrice.regularPrice,
    discountAmount: productPrice.discountAmount,
    discountPercentage: productPrice.discountPercentage,
    promotionCampaignId: productPrice.promotionCampaignId,
    promotionCampaignName: productPrice.promotionCampaignName,
    compareAtPrice: product.compareAtPrice,
    stock: product.stock,
    image: product.image,
    gallery,
    badge: product.featured ? 'Featured' : undefined,
    featured: product.featured,
    description: product.shortDescription,
    inStock: product.variants.length
      ? product.variants.some((variant) => variant.stock > 0)
      : product.stock > 0,
    features: product.subcategory ? [product.subcategory] : [],
    variants: variantPrices,
  };
}

export async function listPublishedProducts(options: {
  category?: string;
  search?: string;
  featuredOnly?: boolean;
  page?: number;
  pageSize?: number;
  minPrice?: number;
  maxPrice?: number;
  availability?: 'all' | 'in_stock';
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'name_asc' | 'best_sellers' | 'trending';
} = {}) {
  requireDatabaseConfiguration();
  const filters: Prisma.Sql[] = [Prisma.sql`p."published" = true`];
  const now = new Date();
  const variantEffectivePrice = Prisma.sql`CASE
    WHEN variant_promotion."discountType" = 'PERCENTAGE'
      THEN COALESCE(v."price", p."price") - FLOOR((COALESCE(v."price", p."price")::numeric * variant_promotion."discountValue") / 10000)::integer
    WHEN variant_promotion."discountType" = 'AMOUNT_OFF'
      THEN COALESCE(v."price", p."price") - variant_promotion."discountValue"
    ELSE COALESCE(v."price", p."price")
  END`;
  const productEffectivePrice = Prisma.sql`CASE
    WHEN product_promotion."discountType" = 'PERCENTAGE'
      THEN p."price" - FLOOR((p."price"::numeric * product_promotion."discountValue") / 10000)::integer
    WHEN product_promotion."discountType" = 'AMOUNT_OFF'
      THEN p."price" - product_promotion."discountValue"
    ELSE p."price"
  END`;
  const effectivePrice = Prisma.sql`COALESCE(
    (
      SELECT MIN(${variantEffectivePrice})
      FROM "ProductVariant" v
      LEFT JOIN LATERAL (
        SELECT c."discountType", c."discountValue"
        FROM "PromotionTarget" target
        JOIN "PromotionCampaign" c ON c."id" = target."campaignId"
        WHERE c."status" = 'PUBLISHED'
          AND c."startsAt" <= ${now}
          AND c."endsAt" > ${now}
          AND (
            target."categoryId" = p."categoryId"
            OR (target."categoryId" IS NULL AND target."productId" = p."id"
              AND (target."variantId" IS NULL OR target."variantId" = v."id"))
          )
        ORDER BY c."createdAt" ASC
        LIMIT 1
      ) variant_promotion ON true
      WHERE v."productId" = p."id" AND v."active" = true
    ),
    (
      SELECT ${productEffectivePrice}
      FROM (SELECT NULL::text AS "discountType", NULL::integer AS "discountValue") AS empty_promotion
      LEFT JOIN LATERAL (
        SELECT c."discountType"::text AS "discountType", c."discountValue"
        FROM "PromotionTarget" target
        JOIN "PromotionCampaign" c ON c."id" = target."campaignId"
        WHERE c."status" = 'PUBLISHED'
          AND c."startsAt" <= ${now}
          AND c."endsAt" > ${now}
          AND (
            target."categoryId" = p."categoryId"
            OR (target."categoryId" IS NULL AND target."productId" = p."id" AND target."variantId" IS NULL)
          )
        ORDER BY c."createdAt" ASC
        LIMIT 1
      ) product_promotion ON true
    )
  )`;
  if (options.featuredOnly) filters.push(Prisma.sql`p."featured" = true`);
  if (options.category) {
    filters.push(Prisma.sql`EXISTS (
      SELECT 1 FROM "Category" c
      WHERE c."id" = p."categoryId" AND c."slug" = ${options.category}
    )`);
  }
  const search = options.search?.trim();
  if (search) {
    filters.push(Prisma.sql`(
      POSITION(lower(${search}) IN lower(p."name")) > 0
      OR POSITION(lower(${search}) IN lower(p."shortDescription")) > 0
      OR POSITION(lower(${search}) IN lower(p."description")) > 0
    )`);
  }
  if (options.availability === 'in_stock') {
    filters.push(Prisma.sql`(
      EXISTS (
        SELECT 1 FROM "ProductVariant" v
        WHERE v."productId" = p."id" AND v."active" = true AND v."stock" > 0
      )
      OR (
        NOT EXISTS (
          SELECT 1 FROM "ProductVariant" v
          WHERE v."productId" = p."id" AND v."active" = true
        )
        AND p."stock" > 0
      )
    )`);
  }
  if (options.minPrice !== undefined) filters.push(Prisma.sql`${effectivePrice} >= ${options.minPrice}`);
  if (options.maxPrice !== undefined) filters.push(Prisma.sql`${effectivePrice} <= ${options.maxPrice}`);
  const where = Prisma.join(filters, ' AND ');
  const [{ total: totalText }] = await prisma.$queryRaw<Array<{ total: string }>>(
    Prisma.sql`SELECT COUNT(*)::text AS "total" FROM "Product" p WHERE ${where}`,
  );
  const total = Number(totalText);
  const pagination = getCatalogPagination(total, options.page, options.pageSize);
  const { page, pageSize } = pagination;
  const offset = (page - 1) * pageSize;
  const ordering = options.sort === 'best_sellers'
    ? Prisma.sql`p."featured" DESC, (
        SELECT COALESCE(SUM(oi."quantity"), 0)
        FROM "OrderItem" oi
        JOIN "Order" o ON o."id" = oi."orderId"
        WHERE oi."productId" = p."id" AND o."status" = 'delivered'
      ) DESC, p."name" ASC, p."id" ASC`
    : options.sort === 'trending'
      ? Prisma.sql`p."featured" DESC, (
          SELECT COALESCE(SUM(oi."quantity"), 0)
          FROM "OrderItem" oi
          JOIN "Order" o ON o."id" = oi."orderId"
          WHERE oi."productId" = p."id"
            AND o."status" = 'delivered'
            AND o."createdAt" >= ${new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)}
        ) DESC, p."createdAt" DESC, p."id" ASC`
      : options.sort === 'price_asc'
    ? Prisma.sql`p."featured" DESC, ${effectivePrice} ASC, p."name" ASC, p."id" ASC`
    : options.sort === 'price_desc'
      ? Prisma.sql`p."featured" DESC, ${effectivePrice} DESC, p."name" ASC, p."id" ASC`
      : options.sort === 'name_asc'
        ? Prisma.sql`p."featured" DESC, p."name" ASC, p."id" ASC`
        : Prisma.sql`p."featured" DESC, p."createdAt" DESC, p."id" DESC`;
  const rows = await prisma.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT p."id"::text AS "id"
    FROM "Product" p
    WHERE ${where}
    ORDER BY ${ordering}
    OFFSET ${offset}
    LIMIT ${pageSize}
  `);
  const productIds = rows.map((row) => row.id);
  const products = productIds.length
    ? await prisma.product.findMany({
      where: { id: { in: productIds } },
      include: productWithCategory.include,
    })
    : [];

  const promotions = await loadActivePromotions(prisma, {
    productIds: products.map((product) => product.id),
    categoryIds: [...new Set(products.map((product) => product.categoryId))],
    variantIds: products.flatMap((product) => product.variants.map((variant) => variant.id)),
  });

  const productsById = new Map(products.map((product) => [product.id, product]));
  return {
    products: productIds.flatMap((id) => {
      const product = productsById.get(id);
      return product ? [toStoreProduct(product, promotions)] : [];
    }),
    pagination,
  };
}

export async function getPublishedProductBySlug(slug: string) {
  requireDatabaseConfiguration();
  const product = await prisma.product.findFirst({
    where: { slug, published: true },
    ...productWithCategory,
  });

  if (!product) return null;
  const promotions = await loadActivePromotions(prisma, {
    productIds: [product.id],
    categoryIds: [product.categoryId],
    variantIds: product.variants.map((variant) => variant.id),
  });
  return toStoreProduct(product, promotions);
}

export async function listRelatedProducts(slug: string) {
  requireDatabaseConfiguration();
  const product = await prisma.product.findFirst({
    where: { slug, published: true },
    select: { id: true, categoryId: true, brand: true, tags: true },
  });
  if (!product) return null;
  const coPurchased = await prisma.orderItem.findMany({
    where: {
      productId: product.id,
      order: { status: 'delivered' },
    },
    select: { orderId: true },
  });
  const coPurchasedCounts = new Map<string, number>();
  if (coPurchased.length) {
    const siblingItems = await prisma.orderItem.findMany({
      where: {
        orderId: { in: [...new Set(coPurchased.map((item) => item.orderId))] },
        productId: { not: product.id },
      },
      select: { productId: true },
    });
    for (const item of siblingItems) {
      if (item.productId) coPurchasedCounts.set(item.productId, (coPurchasedCounts.get(item.productId) ?? 0) + 1);
    }
  }
  const candidates = await prisma.product.findMany({
    where: {
      published: true,
      id: { not: product.id },
      OR: [
        { categoryId: product.categoryId },
        ...(product.brand ? [{ brand: product.brand }] : []),
        ...(product.tags.length ? [{ tags: { hasSome: product.tags } }] : []),
      ],
    },
    ...productWithCategory,
    orderBy: { createdAt: 'desc' },
    take: 40,
  });
  candidates.sort((first, second) => {
    const score = (candidate: typeof first) => Number(candidate.categoryId === product.categoryId) * 4
      + Number(Boolean(product.brand && candidate.brand === product.brand)) * 2
      + product.tags.filter((tag) => candidate.tags.includes(tag)).length
      + (coPurchasedCounts.get(candidate.id) ?? 0) * 3;
    return score(second) - score(first) || (coPurchasedCounts.get(second.id) ?? 0) - (coPurchasedCounts.get(first.id) ?? 0)
      || second.createdAt.getTime() - first.createdAt.getTime();
  });
  const related = candidates.slice(0, 8);
  const promotions = await loadActivePromotions(prisma, {
    productIds: related.map((item) => item.id),
    categoryIds: [...new Set(related.map((item) => item.categoryId))],
    variantIds: related.flatMap((item) => item.variants.map((variant) => variant.id)),
  });
  return related.map((item) => toStoreProduct(item, promotions));
}

export async function listAdminProducts() {
  requireDatabaseConfiguration();
  return prisma.product.findMany({
    include: { category: true, variants: { orderBy: { name: 'asc' } } },
    orderBy: { createdAt: 'desc' },
  });
}
