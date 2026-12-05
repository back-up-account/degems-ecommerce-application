import Link from 'next/link';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ArrowLeft, ShieldCheck, Truck } from 'lucide-react';
import { AddToCartButton } from '@/components/add-to-cart-button';
import { ProductGallery } from '@/components/product-gallery';
import { ProductCard } from '@/components/product-card';
import { WishlistButton } from '@/components/wishlist-button';
import { ProductReviews } from '@/components/product-reviews';
import { RecordRecentlyViewed } from '@/components/record-recently-viewed';
import { RecentlyViewed } from '@/components/recently-viewed';
import { formatNairaFromKobo } from '@api/lib/utils';
import { getActiveDeliveryZones, getCatalogProduct, getRelatedCatalogProducts } from '@storefront/lib/catalog-api';

export const dynamic = 'force-dynamic';

function siteBaseUrl() {
  const configured = process.env.STOREFRONT_URL ?? process.env.NEXT_PUBLIC_STOREFRONT_URL;
  if (configured) return configured.replace(/\/$/, '');
  return 'https://degems.com';
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await getCatalogProduct(slug);
  if (!product) return { title: 'Product not found | DEGEMS', robots: { index: false, follow: false } };
  const baseUrl = siteBaseUrl();
  const canonical = `${baseUrl}/products/${encodeURIComponent(product.slug)}`;
  const title = `${product.name} | DEGEMS`;
  const description = product.description.slice(0, 160);
  const image = product.image.startsWith('https://') ? product.image : undefined;
  return {
    title,
    description,
    alternates: { canonical },
    openGraph: { title, description, url: canonical, type: 'website', siteName: 'DEGEMS', ...(image ? { images: [{ url: image }] } : {}) },
    twitter: { card: 'summary_large_image', title, description, ...(image ? { images: [image] } : {}) },
  };
}

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [product, delivery, relatedProducts] = await Promise.all([
    getCatalogProduct(slug),
    getActiveDeliveryZones(),
    getRelatedCatalogProducts(slug),
  ]);
  if (!product) notFound();
  const baseUrl = siteBaseUrl();
  const canonical = `${baseUrl}/products/${encodeURIComponent(product.slug)}`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: product.name,
    description: product.description,
    sku: product.id,
    image: product.image.startsWith('https://') ? [product.image, ...product.gallery] : undefined,
    category: product.category,
    url: canonical,
    offers: {
      '@type': 'Offer',
      url: canonical,
      priceCurrency: 'NGN',
      price: (product.price / 100).toFixed(2),
      availability: product.inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
    },
  };

  return (
    <main id="main-content" className="mx-auto w-full max-w-[88rem] px-4 py-7 sm:px-6 sm:py-10 lg:px-10 lg:py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
      <RecordRecentlyViewed slug={product.slug} name={product.name} image={product.image} price={product.price} />
      <Link href="/products" className="mb-6 inline-flex min-h-10 items-center gap-2 text-sm font-medium text-stone-600 transition-colors hover:text-degems-brand">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to catalogue
      </Link>
      <div className="grid items-start gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
        <div className="storefront-product-gallery">
          <ProductGallery name={product.name} images={[product.image, ...product.gallery]} />
        </div>
        <section className="space-y-6 rounded-3xl border border-stone-200 bg-white p-5 sm:p-8 lg:sticky lg:top-32 lg:self-start">
          <span className="inline-flex rounded-full bg-stone-100 px-3 py-1.5 text-sm font-medium text-stone-700">
            {product.category}
          </span>
          <div>
            <h1 className="text-3xl font-semibold tracking-tight text-stone-900 sm:text-4xl">{product.name}</h1>
            <p className="mt-3 text-base leading-7 text-stone-600">{product.description}</p>
          </div>
          <p className={`text-sm font-medium ${product.inStock ? 'text-degems-success' : 'text-stone-500'}`}>
            {product.inStock ? 'Available' : 'Out of stock'}
          </p>
          <AddToCartButton
            productId={product.id}
            available={product.inStock}
            stock={product.stock}
            productPrice={product}
            referencePrice={product.variants.length === 0 ? product.compareAtPrice : null}
            variants={product.variants}
          />
          <WishlistButton productId={product.id} />
          <div className="space-y-3 rounded-2xl bg-stone-50 p-4 text-sm leading-6 text-stone-700">
            <p className="flex items-start gap-3"><Truck className="mt-1 h-4 w-4 shrink-0 text-degems-brand" aria-hidden="true" /> Delivery options and fees are confirmed during checkout.</p>
            {delivery.settings.freeShippingEnabled && delivery.zones.length > 0 ? (
              <p className="border-t border-stone-200 pt-3">Free door delivery on merchandise totals of {formatNairaFromKobo(delivery.settings.freeShippingThreshold)} or more.</p>
            ) : null}
            <p className="flex items-start gap-3"><ShieldCheck className="mt-1 h-4 w-4 shrink-0 text-degems-brand" aria-hidden="true" /> Product availability is confirmed before purchase.</p>
          </div>
          {product.features.length > 0 ? (
            <ul className="space-y-2 border-t border-stone-200 pt-5 text-sm leading-6 text-stone-700">
              {product.features.map((feature) => <li key={feature}>{feature}</li>)}
            </ul>
          ) : null}
        </section>
      </div>
      {relatedProducts.length > 0 ? (
        <section className="mt-14 border-t border-stone-200 pt-8" aria-labelledby="related-products-heading">
          <h2 id="related-products-heading" className="mb-5 text-2xl font-semibold text-stone-900">Frequently bought together</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {relatedProducts.map((related) => <ProductCard key={related.id} product={related} />)}
          </div>
        </section>
      ) : null}
      <RecentlyViewed excludeSlug={product.slug} />
      <ProductReviews slug={slug} />
    </main>
  );
}
