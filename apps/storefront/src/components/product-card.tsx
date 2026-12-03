import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import type { StoreProduct } from '@api/lib/catalog';
import { ProductPrice } from '@/components/product-price';

export function ProductCard({ product }: { product: StoreProduct }) {
  return (
    <article className="group flex min-w-0 flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm transition duration-200 hover:-translate-y-0.5 hover:border-blue-200 hover:shadow-[0_14px_34px_rgba(31,41,55,0.12)] focus-within:ring-2 focus-within:ring-blue-600 focus-within:ring-offset-2 sm:rounded-3xl">
      <Link href={`/products/${product.slug}`} className="relative block aspect-[4/5] overflow-hidden bg-stone-50" aria-label={`View ${product.name}`}>
        <Image
          src={product.image}
          alt={product.name}
          width={800}
          height={800}
          unoptimized
          className="h-full w-full object-contain p-5 transition-transform duration-500 motion-safe:group-hover:scale-[1.035] sm:p-7"
        />
        {product.badge ? (
          <span className="absolute left-3 top-3 rounded-full border border-degems-accent/50 bg-white/95 px-3 py-1.5 text-xs font-medium text-stone-900 sm:left-4 sm:top-4">
            {product.badge}
          </span>
        ) : null}
      </Link>

      <div className="flex flex-1 flex-col p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <p className="truncate text-xs font-medium text-stone-600">
            {product.category}
          </p>
          <p className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-stone-600">
            <span className={`h-1.5 w-1.5 rounded-full ${product.inStock ? 'bg-degems-success' : 'bg-stone-400'}`} aria-hidden="true" />
            {product.inStock ? 'In stock' : 'Out of stock'}
          </p>
        </div>

        <h2 className="line-clamp-2 min-h-12 text-lg font-semibold leading-6 text-stone-900">
          <Link href={`/products/${product.slug}`} className="rounded-sm transition-colors hover:text-blue-700">
            {product.name}
          </Link>
        </h2>
        <p className="mt-2 line-clamp-2 min-h-10 text-sm leading-5 text-stone-600">
          {product.description}
        </p>

        <div className="mt-auto flex items-end justify-between gap-3 pt-5">
          <div className="min-w-0">
            <ProductPrice
              price={product.price}
              regularPrice={product.regularPrice}
              discountAmount={product.discountAmount}
              discountPercentage={product.discountPercentage}
              promotionCampaignId={product.promotionCampaignId}
              promotionCampaignName={product.promotionCampaignName}
              referencePrice={product.variants.length === 0 ? product.compareAtPrice : null}
            />
            {product.variants.length > 0 ? (
              <p className="mt-0.5 text-xs text-stone-600">Starting price</p>
            ) : null}
          </div>
          <Link
            href={`/products/${product.slug}`}
            className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-stone-200 px-3 py-2 text-sm font-semibold text-degems-brand transition-colors hover:border-degems-brand hover:bg-blue-50 sm:px-4"
            aria-label={`View ${product.name} details`}
          >
            View details <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </article>
  );
}
