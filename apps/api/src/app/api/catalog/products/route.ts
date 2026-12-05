import { NextResponse } from 'next/server';
import {
  CatalogNotConfiguredError,
  listPublishedProducts,
} from '@api/lib/catalog';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { publicApiThrottle } from '@api/lib/public-api-throttle';

async function getProducts(request: Request) {
  const throttled = await publicApiThrottle(request, 'catalog-search', 120, 60 * 1000);
  if (throttled) return throttled;

  const searchParams = new URL(request.url).searchParams;
  const category = searchParams.get('category') ?? undefined;
  const search = searchParams.get('q') ?? undefined;
  const featuredOnlyValue = searchParams.get('featuredOnly');
  const page = searchParams.get('page') ?? '1';
  const pageSize = searchParams.get('pageSize') ?? '24';
  const minPrice = searchParams.get('minPrice');
  const maxPrice = searchParams.get('maxPrice');
  const availability = searchParams.get('availability') ?? 'all';
  const sort = searchParams.get('sort') ?? 'newest';
  const pageValue = Number(page);
  const pageSizeValue = Number(pageSize);
  const minPriceValue = minPrice === null ? undefined : Number(minPrice);
  const maxPriceValue = maxPrice === null ? undefined : Number(maxPrice);

  if ((category !== undefined && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(category))
    || (search !== undefined && search.length > 120)
    || (featuredOnlyValue !== null && featuredOnlyValue !== 'true' && featuredOnlyValue !== 'false')
    || !Number.isSafeInteger(pageValue) || pageValue < 1 || pageValue > 10000
    || !Number.isSafeInteger(pageSizeValue) || pageSizeValue < 1 || pageSizeValue > 60
    || (minPriceValue !== undefined && (!Number.isSafeInteger(minPriceValue) || minPriceValue < 0))
    || (maxPriceValue !== undefined && (!Number.isSafeInteger(maxPriceValue) || maxPriceValue < 0))
    || (minPriceValue !== undefined && maxPriceValue !== undefined && minPriceValue > maxPriceValue)
    || !['all', 'in_stock'].includes(availability)
    || !['newest', 'price_asc', 'price_desc', 'name_asc', 'best_sellers', 'trending'].includes(sort)) {
    return NextResponse.json({ message: 'Invalid catalogue filters.' }, { status: 400 });
  }

  try {
    const result = await listPublishedProducts({
      category,
      search,
      featuredOnly: featuredOnlyValue === 'true',
      page: pageValue,
      pageSize: pageSizeValue,
      minPrice: minPriceValue,
      maxPrice: maxPriceValue,
      availability: availability as 'all' | 'in_stock',
      sort: sort as 'newest' | 'price_asc' | 'price_desc' | 'name_asc' | 'best_sellers' | 'trending',
    });

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof CatalogNotConfiguredError) {
      return NextResponse.json({ message: 'Product catalogue is not configured.' }, { status: 503 });
    }

    throw error;
  }
}

export const GET = instrumentHttpHandler('/api/catalog/products', 'GET', getProducts);
