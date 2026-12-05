import { headers } from 'next/headers';
import { z } from 'zod';
import type { CartView } from '@api/lib/cart';
import type {
  ActiveDeliveryZone,
  PickupLocationSummary,
  ShippingSettingsSummary,
} from '@api/lib/delivery';
import type { StoreProduct } from '@api/lib/catalog';

const productSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  category: z.string(),
  price: z.number().int(),
  regularPrice: z.number().int().optional(),
  discountAmount: z.number().int().optional(),
  discountPercentage: z.number().int().optional(),
  promotionCampaignId: z.string().nullable().optional(),
  promotionCampaignName: z.string().nullable().optional(),
  compareAtPrice: z.number().int().nullable().optional(),
  stock: z.number().int(),
  image: z.string(),
  gallery: z.array(z.string()),
  badge: z.string().optional(),
  featured: z.boolean(),
  description: z.string(),
  inStock: z.boolean(),
  features: z.array(z.string()),
  variants: z.array(z.object({
    id: z.string(),
    name: z.string(),
    price: z.number().int(),
    regularPrice: z.number().int().optional(),
    discountAmount: z.number().int().optional(),
    discountPercentage: z.number().int().optional(),
    promotionCampaignId: z.string().nullable().optional(),
    promotionCampaignName: z.string().nullable().optional(),
    stock: z.number().int(),
  })),
});

const cartSchema = z.object({
  items: z.array(z.object({
    id: z.string(),
    productId: z.string(),
    variantId: z.string().nullable(),
    variantName: z.string().nullable(),
    slug: z.string(),
    name: z.string(),
    image: z.string(),
    price: z.number().int(),
    regularPrice: z.number().int().optional(),
    discountAmount: z.number().int().optional(),
    discountPercentage: z.number().int().optional(),
    promotionCampaignId: z.string().nullable().optional(),
    promotionCampaignName: z.string().nullable().optional(),
    stock: z.number().int(),
    quantity: z.number().int(),
    available: z.boolean(),
  })),
  itemCount: z.number().int(),
  subtotal: z.number().int(),
});

const deliveryOptionsSchema = z.object({
  zones: z.array(z.object({
    id: z.string(),
    name: z.string(),
    deliveryFee: z.number().int(),
    estimatedDeliveryMinBusinessDays: z.number().int().nullable().optional().transform((value) => value ?? null),
    estimatedDeliveryMaxBusinessDays: z.number().int().nullable().optional().transform((value) => value ?? null),
  })),
  settings: z.object({
    freeShippingEnabled: z.boolean(),
    pickupStationsEnabled: z.boolean(),
    freeShippingThreshold: z.number().int(),
  }),
  pickupLocations: z.array(z.object({
    id: z.string(),
    name: z.string(),
    address: z.string(),
    phone: z.string(),
    email: z.string().nullable(),
    instructions: z.string().nullable(),
    openingHours: z.string(),
  })),
});

const storefrontBannerSchema = z.object({
  id: z.string(),
  headline: z.string(),
  description: z.string().nullable(),
  type: z.enum(['GREETING', 'FESTIVE', 'PROMOTION', 'NEW_PRODUCT', 'ANNOUNCEMENT']),
  imageUrl: z.string().nullable(),
  backgroundColor: z.string().nullable(),
  ctaLabel: z.string().nullable(),
  ctaUrl: z.string().nullable(),
  placement: z.enum(['HOME_HERO', 'HOME_ANNOUNCEMENT', 'CATALOG_TOP']),
});

export type StorefrontBanner = z.infer<typeof storefrontBannerSchema>;

export class BackendApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackendApiError';
  }
}

function normalizeProduct(product: z.infer<typeof productSchema>): StoreProduct {
  return {
    ...product,
    regularPrice: product.regularPrice ?? product.price,
    discountAmount: product.discountAmount ?? 0,
    discountPercentage: product.discountPercentage ?? 0,
    promotionCampaignId: product.promotionCampaignId ?? null,
    promotionCampaignName: product.promotionCampaignName ?? null,
    variants: product.variants.map((variant) => ({
      ...variant,
      regularPrice: variant.regularPrice ?? variant.price,
      discountAmount: variant.discountAmount ?? 0,
      discountPercentage: variant.discountPercentage ?? 0,
      promotionCampaignId: variant.promotionCampaignId ?? null,
      promotionCampaignName: variant.promotionCampaignName ?? null,
    })),
  };
}

export function getBackendApiOrigin() {
  const configuredUrl = process.env.BACKEND_API_URL
    ?? (process.env.NODE_ENV === 'development' ? 'http://localhost:3003' : undefined);
  if (!configuredUrl) {
    throw new BackendApiError('BACKEND_API_URL must be configured for the storefront deployment.');
  }

  const url = new URL(configuredUrl);
  if (url.username || url.password || url.pathname !== '/'
    || (process.env.NODE_ENV === 'production' && url.protocol !== 'https:')) {
    throw new BackendApiError('BACKEND_API_URL must be an HTTPS origin without credentials or a path in production.');
  }

  return url.origin;
}

export async function listCatalogProducts(filters: {
  category?: string;
  search?: string;
  page?: number;
  minPriceNaira?: number;
  maxPriceNaira?: number;
  availability?: 'all' | 'in_stock';
  sort?: 'newest' | 'price_asc' | 'price_desc' | 'name_asc' | 'best_sellers' | 'trending';
} = {}): Promise<{
  configured: boolean;
  products: StoreProduct[];
  pagination: { page: number; pageSize: number; total: number; pageCount: number };
}> {
  const url = new URL('/api/catalog/products', getBackendApiOrigin());
  if (filters.category) url.searchParams.set('category', filters.category);
  if (filters.search) url.searchParams.set('q', filters.search);
  if (filters.page) url.searchParams.set('page', String(filters.page));
  if (filters.minPriceNaira !== undefined) url.searchParams.set('minPrice', String(filters.minPriceNaira * 100));
  if (filters.maxPriceNaira !== undefined) url.searchParams.set('maxPrice', String(filters.maxPriceNaira * 100));
  if (filters.availability) url.searchParams.set('availability', filters.availability);
  if (filters.sort) url.searchParams.set('sort', filters.sort);

  const response = await fetch(url, { cache: 'no-store' });
  if (response.status === 503) return {
    configured: false,
    products: [],
    pagination: { page: 1, pageSize: 24, total: 0, pageCount: 1 },
  };
  if (!response.ok) throw new BackendApiError(`Product catalogue request failed (${response.status}).`);

  const result = z.object({
    products: z.array(productSchema),
    pagination: z.object({
      page: z.number().int(),
      pageSize: z.number().int(),
      total: z.number().int(),
      pageCount: z.number().int(),
    }),
  }).safeParse(await response.json());
  if (!result.success) throw new BackendApiError('Product catalogue response was invalid.');
  return {
    configured: true,
    products: result.data.products.map(normalizeProduct),
    pagination: result.data.pagination,
  };
}

export async function getCatalogProduct(slug: string): Promise<StoreProduct | null> {
  const url = new URL(`/api/catalog/products/${encodeURIComponent(slug)}`, getBackendApiOrigin());
  const response = await fetch(url, { cache: 'no-store' });
  if (response.status === 404) return null;
  if (response.status === 503) throw new BackendApiError('Product catalogue is not configured.');
  if (!response.ok) throw new BackendApiError(`Product request failed (${response.status}).`);

  const result = z.object({ product: productSchema }).safeParse(await response.json());
  if (!result.success) throw new BackendApiError('Product response was invalid.');
  return normalizeProduct(result.data.product);
}

export async function getRelatedCatalogProducts(slug: string): Promise<StoreProduct[]> {
  const url = new URL(`/api/catalog/products/${encodeURIComponent(slug)}/related`, getBackendApiOrigin());
  const response = await fetch(url, { cache: 'no-store' });
  if (response.status === 404 || response.status === 503) return [];
  if (!response.ok) throw new BackendApiError(`Related products request failed (${response.status}).`);
  const result = z.object({ products: z.array(productSchema) }).safeParse(await response.json());
  if (!result.success) throw new BackendApiError('Related products response was invalid.');
  return result.data.products.map(normalizeProduct);
}

export async function getStorefrontBanners(
  placement: StorefrontBanner['placement'],
): Promise<StorefrontBanner[]> {
  const url = new URL('/api/banners', getBackendApiOrigin());
  url.searchParams.set('placement', placement);
  const response = await fetch(url, { cache: 'no-store' });
  if (response.status === 503) return [];
  if (!response.ok) throw new BackendApiError(`Storefront banner request failed (${response.status}).`);
  const result = z.object({ banners: z.array(storefrontBannerSchema) }).safeParse(await response.json());
  if (!result.success) throw new BackendApiError('Storefront banner response was invalid.');
  return result.data.banners;
}

export async function getCart(): Promise<{ configured: boolean; cart: CartView }> {
  const requestHeaders = await headers();
  const cookie = requestHeaders.get('cookie');
  const response = await fetch(new URL('/api/cart', getBackendApiOrigin()), {
    headers: cookie ? { cookie } : undefined,
    cache: 'no-store',
  });
  if (response.status === 503) {
    return { configured: false, cart: { items: [], itemCount: 0, subtotal: 0 } };
  }
  if (!response.ok) throw new BackendApiError(`Cart request failed (${response.status}).`);

  const result = cartSchema.safeParse(await response.json());
  if (!result.success) throw new BackendApiError('Cart response was invalid.');
  return {
    configured: true,
    cart: {
      ...result.data,
      items: result.data.items.map((item) => ({
        ...item,
        regularPrice: item.regularPrice ?? item.price,
        discountAmount: item.discountAmount ?? 0,
        discountPercentage: item.discountPercentage ?? 0,
        promotionCampaignId: item.promotionCampaignId ?? null,
        promotionCampaignName: item.promotionCampaignName ?? null,
      })),
    },
  };
}

export async function getActiveDeliveryZones(): Promise<{
  configured: boolean;
  zones: ActiveDeliveryZone[];
  settings: ShippingSettingsSummary;
  pickupLocations: PickupLocationSummary[];
}> {
  const response = await fetch(new URL('/api/delivery-zones', getBackendApiOrigin()), { cache: 'no-store' });
  if (response.status === 503) {
    return {
      configured: false,
      zones: [],
      settings: { freeShippingEnabled: false, pickupStationsEnabled: false, freeShippingThreshold: 5_000_000 },
      pickupLocations: [],
    };
  }
  if (!response.ok) throw new BackendApiError(`Delivery options request failed (${response.status}).`);

  const result = deliveryOptionsSchema.safeParse(await response.json());
  if (!result.success) throw new BackendApiError('Delivery options response was invalid.');
  return {
    configured: true,
    zones: result.data.zones,
    settings: result.data.settings,
    pickupLocations: result.data.pickupLocations,
  };
}
