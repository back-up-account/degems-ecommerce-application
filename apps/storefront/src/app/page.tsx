import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Baby, CookingPot, HeartPulse, House, ShieldCheck, Truck } from 'lucide-react';
import { ProductPrice } from '@/components/product-price';
import { ProductCard } from '@storefront/components/product-card';
import { StorefrontBanners } from '@storefront/components/storefront-banners';
import { getStorefrontBanners, listCatalogProducts } from '@storefront/lib/catalog-api';
import { departments } from '@api/lib/departments';

export const dynamic = 'force-dynamic';

const departmentIcons = [CookingPot, House, HeartPulse, Baby] as const;

export default async function StorefrontHomePage() {
  const [{ configured, products }, homeBanners, announcementBanners] = await Promise.all([
    listCatalogProducts(),
    getStorefrontBanners('HOME_HERO'),
    getStorefrontBanners('HOME_ANNOUNCEMENT'),
  ]);
  const heroProduct = products.find((product) => product.featured && product.inStock)
    ?? products.find((product) => product.inStock)
    ?? products[0];

  return (
    <main id="main-content" className="mx-auto w-full max-w-[88rem] space-y-12 px-4 py-6 sm:space-y-16 sm:px-6 sm:py-10 lg:space-y-20 lg:px-10 lg:py-12">
      <StorefrontBanners banners={homeBanners} />

      <section className="overflow-hidden rounded-3xl border border-stone-200 bg-stone-50">
        <div className={`grid items-center gap-8 px-5 py-8 sm:px-10 sm:py-12 lg:gap-12 lg:px-14 lg:py-14 ${heroProduct ? 'lg:grid-cols-[0.9fr_1.1fr]' : ''}`}>
          <div className="py-1 sm:py-3">
            <p className="text-sm font-semibold text-degems-brand">DEGEMS · Everyday Living. Made Better.</p>
            <h1 className="storefront-editorial-heading mt-5 max-w-2xl text-5xl leading-[1.02] tracking-tight sm:text-6xl lg:text-7xl">
              Everyday essentials, <span className="text-degems-secondary">thoughtfully chosen.</span>
            </h1>
            <p className="mt-6 max-w-lg text-base leading-7 text-stone-700">
              Considered finds for your home, wellbeing, and family — chosen to make everyday living a little better.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/products"
                className="inline-flex min-h-12 items-center justify-center gap-3 rounded-full border border-degems-action bg-degems-action px-6 py-3 text-sm font-semibold text-white transition-colors hover:border-degems-action-hover hover:bg-degems-action-hover"
              >
                Shop the collection <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="#featured"
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-stone-300 bg-white px-6 py-3 text-sm font-semibold text-stone-800 transition-colors hover:border-degems-brand hover:bg-white"
              >
                Explore featured finds
              </Link>
            </div>
          </div>
          {heroProduct ? (
            <Link
              href={`/products/${heroProduct.slug}`}
              className="group min-w-0 overflow-hidden rounded-2xl bg-white text-stone-900 shadow-[0_12px_40px_rgba(17,24,39,0.08)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_20px_56px_rgba(17,24,39,0.12)]"
              aria-label={`View ${heroProduct.name}`}
            >
              <div className="relative aspect-[1.12] overflow-hidden bg-gradient-to-br from-stone-50 to-white">
                <Image
                  src={heroProduct.image}
                  alt={heroProduct.name}
                  width={1000}
                  height={880}
                  unoptimized
                  className="h-full w-full object-contain p-6 transition-transform duration-500 group-hover:scale-[1.04] sm:p-10"
                />
                {heroProduct.badge ? (
                  <span className="absolute left-4 top-4 rounded-full border border-white/80 bg-white/90 px-3 py-1.5 text-xs font-medium text-stone-900 backdrop-blur">
                    {heroProduct.badge}
                  </span>
                ) : null}
                <span className="absolute bottom-4 right-4 inline-flex items-center gap-2 rounded-full bg-white px-4 py-2.5 text-sm font-semibold text-stone-800 shadow-sm">
                  Discover this piece <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0">
                  <p className="text-sm text-stone-600">{heroProduct.category}</p>
                  <p className="mt-1 truncate text-lg font-semibold text-stone-900">{heroProduct.name}</p>
                </div>
                <ProductPrice
                  price={heroProduct.price}
                  regularPrice={heroProduct.regularPrice}
                  discountAmount={heroProduct.discountAmount}
                  discountPercentage={heroProduct.discountPercentage}
                  promotionCampaignId={heroProduct.promotionCampaignId}
                  promotionCampaignName={heroProduct.promotionCampaignName}
                  referencePrice={heroProduct.variants.length === 0 ? heroProduct.compareAtPrice : null}
                  compact
                />
              </div>
            </Link>
          ) : null}
        </div>
      </section>

      <section aria-label="Shopping assurances" className="grid grid-cols-1 gap-4 border-y border-stone-200 py-6 sm:grid-cols-3 sm:gap-6">
        <div className="flex items-start gap-3 px-1 sm:px-2">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-degems-brand" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-stone-900">Secure checkout</p>
            <p className="mt-1 text-sm leading-5 text-stone-600">A clear, guided way to complete your order.</p>
          </div>
        </div>
        <div className="flex items-start gap-3 px-1 sm:px-2">
          <Truck className="mt-0.5 h-5 w-5 shrink-0 text-degems-brand" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-stone-900">Delivery details upfront</p>
            <p className="mt-1 text-sm leading-5 text-stone-600">Options and fees are shown before an order is placed.</p>
          </div>
        </div>
        <div className="flex items-start gap-3 px-1 sm:px-2">
          <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-degems-brand" aria-hidden="true" />
          <div>
            <p className="text-sm font-semibold text-stone-900">Availability confirmed</p>
            <p className="mt-1 text-sm leading-5 text-stone-600">Current stock is checked before purchase.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="categories-heading">
        <div className="mb-5 flex items-end justify-between gap-4 sm:mb-7">
          <div>
            <p className="text-sm font-medium text-degems-brand">Explore the collection</p>
            <h2 id="categories-heading" className="storefront-editorial-heading mt-2 text-3xl tracking-tight text-stone-900 lg:text-5xl">Shop by department</h2>
          </div>
          <Link href="/products" className="inline-flex shrink-0 items-center gap-1.5 px-2 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-stone-900 transition-colors hover:text-degems-brand">
            All products <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 lg:grid-cols-4 lg:gap-4">
          {departments.map((department, index) => {
            const Icon = departmentIcons[index] ?? House;
            return (
              <Link
                key={department.slug}
                href={`/products?category=${department.slug}`}
                className="group flex min-h-44 flex-col justify-between rounded-2xl border border-stone-200 bg-white p-5 transition duration-200 hover:-translate-y-0.5 hover:border-degems-accent hover:shadow-[0_12px_28px_rgba(17,24,39,0.07)] sm:min-h-48 sm:p-6"
              >
                <div className="flex items-start justify-between gap-4">
                  <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-stone-50 text-degems-brand transition-colors group-hover:bg-white">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <ArrowRight className="mt-2 h-4 w-4 text-stone-400 transition-transform group-hover:translate-x-1 group-hover:text-degems-brand" aria-hidden="true" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-stone-900">{department.name}</h3>
                  <p className="mt-2 line-clamp-2 text-sm leading-5 text-stone-600">{department.description}</p>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      <StorefrontBanners banners={announcementBanners} />

      <section id="featured" aria-labelledby="featured-heading" className="scroll-mt-40">
        <div className="mb-6 flex items-end justify-between gap-4 sm:mb-8">
          <div>
            <p className="text-sm font-medium text-degems-brand">Selected for everyday living</p>
            <h2 id="featured-heading" className="storefront-editorial-heading mt-2 text-3xl tracking-tight text-stone-900 lg:text-5xl">The everyday edit</h2>
            <p className="mt-3 max-w-xl text-base leading-7 text-stone-600">Practical pieces, chosen to bring a little more ease to home and daily life.</p>
          </div>
          <Link href="/products" className="inline-flex shrink-0 items-center gap-1.5 px-2 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-stone-900 transition-colors hover:text-degems-brand">
            View all <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
        {!configured ? (
          <p role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm">
            The product catalogue is not connected yet.
          </p>
        ) : products.length ? (
          <div className="grid grid-cols-1 gap-4 min-[480px]:grid-cols-2 sm:gap-5 lg:grid-cols-3 xl:grid-cols-4">
            {products.slice(0, 8).map((product) => <ProductCard key={product.id} product={product} />)}
          </div>
        ) : (
          <p className="border-y border-stone-200 bg-transparent px-5 py-10 text-center text-sm text-stone-600 sm:py-14">
            New listings will appear here after they are published.
          </p>
        )}
      </section>

      <section aria-labelledby="brand-story-heading" className="grid gap-6 rounded-[1.75rem] border border-stone-200 bg-stone-50 px-5 py-8 sm:px-8 sm:py-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-center lg:px-12 lg:py-12">
        <div>
          <p className="text-sm font-medium text-degems-brand">The DEGEMS approach</p>
          <h2 id="brand-story-heading" className="storefront-editorial-heading mt-3 max-w-md text-3xl leading-tight tracking-tight text-stone-900 lg:text-5xl">
            Thoughtfully selected for everyday living.
          </h2>
        </div>
        <div className="max-w-2xl lg:justify-self-end">
          <p className="text-base leading-7 text-stone-700">
            DEGEMS brings together practical essentials for home, wellbeing, and family. We keep the collection focused, the details clear, and the path from browsing to checkout simple.
          </p>
          <Link href="/products" className="mt-5 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-degems-brand transition-colors hover:text-degems-secondary">
            Discover DEGEMS <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </section>
    </main>
  );
}
