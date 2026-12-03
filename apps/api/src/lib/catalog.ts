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
} = {}) {
  requireDatabaseConfiguration();
  const search = options.search?.trim();
  const products = await prisma.product.findMany({
    where: {
      published: true,
      ...(options.featuredOnly ? { featured: true } : {}),
      ...(options.category ? { category: { slug: options.category } } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { shortDescription: { contains: search, mode: 'insensitive' } },
              { description: { contains: search, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: productWithCategory.include,
    orderBy: [{ featured: 'desc' }, { createdAt: 'desc' }],
  });

  const promotions = await loadActivePromotions(prisma, {
    productIds: products.map((product) => product.id),
    categoryIds: [...new Set(products.map((product) => product.categoryId))],
    variantIds: products.flatMap((product) => product.variants.map((variant) => variant.id)),
  });

  return products.map((product) => toStoreProduct(product, promotions));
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

export async function listAdminProducts() {
  requireDatabaseConfiguration();
  return prisma.product.findMany({
    include: { category: true, variants: { orderBy: { name: 'asc' } } },
    orderBy: { createdAt: 'desc' },
  });
}
