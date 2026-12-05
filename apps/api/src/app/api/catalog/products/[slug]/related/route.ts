import { NextResponse } from 'next/server';
import { CatalogNotConfiguredError, listRelatedProducts } from '@api/lib/catalog';
import { instrumentHttpHandler } from '@api/lib/http-metrics';
import { publicApiThrottle } from '@api/lib/public-api-throttle';

async function getRelated(request: Request, context: { params: Promise<{ slug: string }> }) {
  const throttled = await publicApiThrottle(request, 'catalog-related', 120, 60 * 1000);
  if (throttled) return throttled;
  const { slug } = await context.params;
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    return NextResponse.json({ message: 'Product not found.' }, { status: 404 });
  }
  try {
    const products = await listRelatedProducts(slug);
    if (!products) return NextResponse.json({ message: 'Product not found.' }, { status: 404 });
    return NextResponse.json({ products }, { headers: { 'Cache-Control': 'public, max-age=60, stale-while-revalidate=300' } });
  } catch (error) {
    if (error instanceof CatalogNotConfiguredError) {
      return NextResponse.json({ message: 'Product catalogue is not configured.' }, { status: 503 });
    }
    throw error;
  }
}

export const GET = instrumentHttpHandler('/api/catalog/products/[slug]/related', 'GET', getRelated);
