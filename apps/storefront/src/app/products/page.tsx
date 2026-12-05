import Link from 'next/link';
import type { Metadata } from 'next';
import { ProductCard } from '@storefront/components/product-card';
import { departments } from '@api/lib/departments';
import { listCatalogProducts } from '@storefront/lib/catalog-api';
import { StorefrontBanners } from '@storefront/components/storefront-banners';
import { getStorefrontBanners } from '@storefront/lib/catalog-api';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ searchParams }: { searchParams: Promise<{
  category?: string;
  q?: string;
  minPrice?: string;
  maxPrice?: string;
  availability?: string;
}> }): Promise<Metadata> {
  const { category, q, minPrice, maxPrice, availability } = await searchParams;
  const department = departments.find((item) => item.slug === category);
  const title = department ? `${department.name} | DEGEMS` : q ? `Search: ${q} | DEGEMS` : 'Shop everyday essentials | DEGEMS';
  const description = department?.description ?? 'Shop thoughtfully selected home, kitchen, wellbeing, and family essentials from DEGEMS.';
  const baseUrl = (process.env.STOREFRONT_URL ?? process.env.NEXT_PUBLIC_STOREFRONT_URL ?? 'https://degems.com').replace(/\/$/, '');
  const url = new URL('/products', baseUrl);
  if (category) url.searchParams.set('category', category);
  if (q) url.searchParams.set('q', q);
  return {
    title,
    description,
    alternates: { canonical: url.toString() },
    openGraph: { title, description, url: url.toString(), type: 'website', siteName: 'DEGEMS' },
    twitter: { card: 'summary', title, description },
    robots: q || minPrice !== undefined || maxPrice !== undefined || availability === 'in_stock'
      ? { index: false, follow: true }
      : undefined,
  };
}

export default async function ProductCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{
    category?: string;
    q?: string;
    page?: string;
    minPrice?: string;
    maxPrice?: string;
    availability?: string;
    sort?: string;
  }>;
}) {
  const { category, q, page: pageParam, minPrice, maxPrice, availability, sort } = await searchParams;
  const parsedPage = Number(pageParam ?? '1');
  const parsedMin = minPrice === undefined ? undefined : Number(minPrice);
  const parsedMax = maxPrice === undefined ? undefined : Number(maxPrice);
  const page = Number.isSafeInteger(parsedPage) && parsedPage > 0 && parsedPage <= 10000 ? parsedPage : 1;
  const maxSupportedPriceNaira = Math.floor(2_147_483_647 / 100);
  const minPriceNaira = parsedMin !== undefined && Number.isSafeInteger(parsedMin)
    && parsedMin >= 0 && parsedMin <= maxSupportedPriceNaira ? parsedMin : undefined;
  const maxPriceNaira = parsedMax !== undefined && Number.isSafeInteger(parsedMax)
    && parsedMax >= 0 && parsedMax <= maxSupportedPriceNaira ? parsedMax : undefined;
  const selectedAvailability = availability === 'in_stock' ? 'in_stock' : 'all';
  const selectedSort = ['newest', 'price_asc', 'price_desc', 'name_asc', 'best_sellers', 'trending'].includes(sort ?? '')
    ? sort as 'newest' | 'price_asc' | 'price_desc' | 'name_asc' | 'best_sellers' | 'trending'
    : 'newest';
  const [{ configured, products, pagination }, banners] = await Promise.all([
    listCatalogProducts({
      category,
      search: q,
      page,
      minPriceNaira,
      maxPriceNaira,
      availability: selectedAvailability,
      sort: selectedSort,
    }),
    getStorefrontBanners('CATALOG_TOP'),
  ]);
  const activeDepartment = departments.find((department) => department.slug === category);
  const pageHref = (nextPage: number) => {
    const params = new URLSearchParams();
    if (category) params.set('category', category);
    if (q) params.set('q', q);
    if (minPrice !== undefined) params.set('minPrice', minPrice);
    if (maxPrice !== undefined) params.set('maxPrice', maxPrice);
    if (availability) params.set('availability', availability);
    if (sort) params.set('sort', sort);
    params.set('page', String(nextPage));
    return `/products?${params.toString()}`;
  };

  return (
    <main id="main-content" className="mx-auto w-full max-w-[88rem] px-4 py-8 sm:px-6 sm:py-10 lg:px-10 lg:py-12">
      <div className="mb-8 sm:mb-10">
        <p className="text-sm font-semibold text-degems-brand">Shop DEGEMS</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight text-stone-900 sm:text-5xl">
          {activeDepartment?.name ?? 'Everyday essentials'}
        </h1>
        <p className="mt-3 max-w-2xl text-base leading-7 text-stone-600">
          Thoughtful finds for home, family, and everyday living.
        </p>
      </div>
      <div className="mb-7 sm:mb-8">
        <StorefrontBanners banners={banners} />
      </div>
      <section aria-label="Shop by category" className="mb-7 flex flex-wrap gap-2 sm:mb-8 sm:gap-3">
        <Link href="/products" aria-current={!category ? 'page' : undefined} className={`rounded-full border px-4 py-2.5 text-sm font-medium transition-colors ${!category ? 'border-degems-brand bg-degems-brand text-white' : 'border-stone-200 bg-white text-stone-700 hover:border-degems-brand hover:text-degems-brand'}`}>
          All departments
        </Link>
        {departments.map((department) => (
          <Link
            key={department.slug}
            href={`/products?category=${department.slug}`}
            aria-current={category === department.slug ? 'page' : undefined}
            className={`rounded-full border px-4 py-2.5 text-sm font-medium transition-colors ${category === department.slug ? 'border-degems-brand bg-degems-brand text-white' : 'border-stone-200 bg-white text-stone-700 hover:border-degems-brand hover:text-degems-brand'}`}
          >
            {department.name}
          </Link>
        ))}
      </section>
      <form action="/products" className="mb-8 flex max-w-3xl gap-3 rounded-2xl border border-stone-200 bg-white p-2 shadow-sm sm:p-3">
        {category ? <input type="hidden" name="category" value={category} /> : null}
        <input type="hidden" name="availability" value={selectedAvailability} />
        <input type="hidden" name="sort" value={selectedSort} />
        <label className="sr-only" htmlFor="product-search">Search products</label>
        <input id="product-search" name="q" defaultValue={q} placeholder="Search products" className="min-w-0 flex-1 rounded-xl border-0 bg-transparent px-4 py-3 text-base text-stone-900 placeholder:text-stone-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-degems-brand" />
        <button type="submit" className="min-h-12 rounded-xl bg-degems-brand px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-degems-secondary">Search</button>
      </form>

      <form action="/products" className="mb-7 grid gap-3 rounded-2xl border border-stone-200 bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        {category ? <input type="hidden" name="category" value={category} /> : null}
        {q ? <input type="hidden" name="q" value={q} /> : null}
        <label className="text-sm font-medium text-stone-700">Minimum price (₦)
          <input type="number" min="0" name="minPrice" defaultValue={minPrice} className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 px-3" />
        </label>
        <label className="text-sm font-medium text-stone-700">Maximum price (₦)
          <input type="number" min="0" name="maxPrice" defaultValue={maxPrice} className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 px-3" />
        </label>
        <label className="text-sm font-medium text-stone-700">Availability
          <select name="availability" defaultValue={selectedAvailability} className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 px-3">
            <option value="all">All products</option><option value="in_stock">In stock</option>
          </select>
        </label>
        <label className="text-sm font-medium text-stone-700">Sort by
          <select name="sort" defaultValue={selectedSort} className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 px-3">
            <option value="newest">Featured and newest</option><option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option><option value="name_asc">Name</option>
            <option value="best_sellers">Best sellers</option><option value="trending">Trending this month</option>
          </select>
        </label>
        <button className="min-h-10 rounded-xl bg-stone-900 px-4 font-medium text-white sm:col-span-2 lg:col-span-4">Apply filters</button>
      </form>

      {configured && pagination.total > 0 ? (
        <p className="mb-4 text-sm text-stone-600" aria-live="polite">
          {pagination.total} {pagination.total === 1 ? 'piece' : 'pieces'}
          {q ? ` matching “${q}”` : activeDepartment ? ` in ${activeDepartment.name}` : ' in the collection'}
        </p>
      ) : null}

      {!configured ? (
        <p role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm">
          The product catalogue is not connected yet.
        </p>
      ) : products.length ? (
        <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 sm:gap-6 lg:grid-cols-3 2xl:grid-cols-4">
          {products.map((product) => <ProductCard key={product.id} product={product} />)}
        </div>
      ) : (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center sm:p-10">
          <h2 className="text-lg font-semibold text-stone-900">{q ? 'No matching products found' : 'No products in this view'}</h2>
          <p className="mt-2 text-sm text-stone-600">{q ? `Try a broader search or clear your filters.` : 'Our first collection is coming soon.'}</p>
          {q || category || minPrice !== undefined || maxPrice !== undefined || availability === 'in_stock' ? (
            <Link href="/products" className="mt-5 inline-flex min-h-11 items-center rounded-full border border-stone-300 px-5 text-sm font-semibold text-stone-800">
              Clear search and filters
            </Link>
          ) : null}
        </div>
      )}
      {configured && pagination.pageCount > 1 ? (
        <nav aria-label="Product pages" className="mt-8 flex items-center justify-between">
          {pagination.page > 1 ? <Link href={pageHref(pagination.page - 1)} className="rounded-xl border px-4 py-2 text-sm">Previous</Link> : <span />}
          <span className="text-sm text-stone-600">Page {pagination.page} of {pagination.pageCount}</span>
          {pagination.page < pagination.pageCount ? <Link href={pageHref(pagination.page + 1)} className="rounded-xl border px-4 py-2 text-sm">Next</Link> : <span />}
        </nav>
      ) : null}
    </main>
  );
}
