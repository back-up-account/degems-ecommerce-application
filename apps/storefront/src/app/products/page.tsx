import Link from 'next/link';
import { ProductCard } from '@storefront/components/product-card';
import { departments } from '@api/lib/departments';
import { listCatalogProducts } from '@storefront/lib/catalog-api';
import { StorefrontBanners } from '@storefront/components/storefront-banners';
import { getStorefrontBanners } from '@storefront/lib/catalog-api';

export const dynamic = 'force-dynamic';

export default async function ProductCatalogPage({
  searchParams,
}: {
  searchParams: Promise<{ category?: string; q?: string }>;
}) {
  const { category, q } = await searchParams;
  const [{ configured, products }, banners] = await Promise.all([
    listCatalogProducts({ category, search: q }),
    getStorefrontBanners('CATALOG_TOP'),
  ]);
  const activeDepartment = departments.find((department) => department.slug === category);

  return (
    <main className="mx-auto w-full max-w-[88rem] px-4 py-8 sm:px-6 sm:py-10 lg:px-10 lg:py-12">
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
        <label className="sr-only" htmlFor="product-search">Search products</label>
        <input id="product-search" name="q" defaultValue={q} placeholder="Search products" className="min-w-0 flex-1 rounded-xl border-0 bg-transparent px-4 py-3 text-base text-stone-900 placeholder:text-stone-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-degems-brand" />
        <button type="submit" className="min-h-12 rounded-xl bg-degems-brand px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-degems-secondary">Search</button>
      </form>

      {configured && products.length > 0 ? (
        <p className="mb-4 text-sm text-stone-600" aria-live="polite">
          {products.length} {products.length === 1 ? 'piece' : 'pieces'}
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
        <p className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-stone-600 sm:p-10">
          {q || category ? 'No matching products yet.' : 'Our first collection is coming soon.'}
        </p>
      )}
    </main>
  );
}
