import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ArrowLeft, ShieldCheck, Truck } from 'lucide-react';
import { AddToCartButton } from '@/components/add-to-cart-button';
import { ProductGallery } from '@/components/product-gallery';
import { formatNairaFromKobo } from '@api/lib/utils';
import { getActiveDeliveryZones, getCatalogProduct } from '@storefront/lib/catalog-api';

export const dynamic = 'force-dynamic';

export default async function ProductDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [product, delivery] = await Promise.all([
    getCatalogProduct(slug),
    getActiveDeliveryZones(),
  ]);
  if (!product) notFound();

  return (
    <main className="mx-auto w-full max-w-[88rem] px-4 py-7 sm:px-6 sm:py-10 lg:px-10 lg:py-12">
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
    </main>
  );
}
