'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatNairaFromKobo } from '@api/lib/utils';
import { publishCartOpen, publishCartUpdate } from '@api/lib/cart-events';
import { ProductPrice } from '@/components/product-price';

type PriceDetails = {
  price: number;
  regularPrice: number;
  discountAmount: number;
  discountPercentage: number;
  promotionCampaignId: string | null;
  promotionCampaignName: string | null;
};

export function AddToCartButton({
  productId,
  available,
  stock,
  productPrice,
  referencePrice,
  variants,
}: {
  productId: string;
  available: boolean;
  stock: number;
  productPrice: PriceDetails;
  referencePrice?: number | null;
  variants: Array<{ id: string; name: string; stock: number } & PriceDetails>;
}) {
  const router = useRouter();
  const [message, setMessage] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [selectedVariantId, setSelectedVariantId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const selectedVariant = variants.find((variant) => variant.id === selectedVariantId);
  const maxQuantity = selectedVariant?.stock ?? (variants.length > 0 ? 0 : stock);
  const canAdd = maxQuantity > 0 && (variants.length > 0 || available);
  const displayedPrice = selectedVariant ?? productPrice;

  async function addToCart() {
    setIsAdding(true);
    setMessage('');

    try {
      const response = await fetch('/api/cart', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productId,
          quantity,
          ...(selectedVariant ? { variantId: selectedVariant.id } : {}),
        }),
      });
      const result = (await response.json()) as { message?: string; itemCount?: number };

      if (!response.ok) {
        setMessage(result.message ?? 'Could not add this product.');
        return;
      }

      if (typeof result.itemCount !== 'number' || !Number.isSafeInteger(result.itemCount)) {
        setMessage('The cart could not be refreshed. Open your cart to check the latest items.');
        return;
      }

      publishCartUpdate(result.itemCount);
      publishCartOpen();
      router.push('/products');
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setIsAdding(false);
    }
  }

  return (
    <div className="space-y-2">
      <ProductPrice
        {...displayedPrice}
        referencePrice={selectedVariant ? null : referencePrice}
        label={variants.length > 0 && !selectedVariant ? 'Starting price' : undefined}
      />
      {variants.length > 0 ? (
        <label className="block space-y-2 text-sm font-medium text-stone-700">
          <span>Choose an option</span>
          <select
            value={selectedVariantId}
            onChange={(event) => {
              setSelectedVariantId(event.target.value);
              setQuantity(1);
              setMessage('');
            }}
            className="w-full rounded-xl border border-stone-200 bg-white px-4 py-3 text-base text-stone-900 outline-none focus:border-degems-brand"
          >
            <option value="">Select a variant</option>
            {variants.map((variant) => {
              const discountLabel = variant.promotionCampaignId
                ? variant.discountPercentage > 0
                  ? ` · ${variant.discountPercentage}% OFF`
                  : ` · Save ${formatNairaFromKobo(variant.discountAmount)}`
                : '';
              return (
                <option key={variant.id} value={variant.id} disabled={variant.stock <= 0}>
                  {`${variant.name} — ${formatNairaFromKobo(variant.price)}${discountLabel} — ${variant.stock > 0 ? `${variant.stock} available` : 'out of stock'}`}
                </option>
              );
            })}
          </select>
        </label>
      ) : null}
        <div>
          <label htmlFor="product-quantity" className="mb-2 block text-sm font-medium text-stone-700">
            Quantity{maxQuantity > 0 ? ` · ${maxQuantity} available` : ''}
          </label>
          <div className="flex w-fit items-center gap-3 rounded-xl border border-stone-200 px-2 py-1">
            <button
              type="button"
              disabled={!canAdd || quantity <= 1 || isAdding}
              onClick={() => setQuantity((current) => Math.max(1, current - 1))}
              aria-label="Decrease quantity"
              className="rounded-full p-2 text-stone-600 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span aria-hidden="true">−</span>
            </button>
            <input
              id="product-quantity"
              type="number"
              inputMode="numeric"
              min={1}
              max={maxQuantity || undefined}
              value={quantity}
              disabled={!canAdd || isAdding}
              onChange={(event) => {
                const nextQuantity = Number(event.target.value);
                if (Number.isInteger(nextQuantity) && nextQuantity >= 1 && nextQuantity <= maxQuantity) {
                  setQuantity(nextQuantity);
                }
              }}
              className="w-12 bg-transparent text-center text-sm font-medium text-stone-900 outline-none disabled:opacity-50"
            />
            <button
              type="button"
              disabled={!canAdd || quantity >= maxQuantity || isAdding}
              onClick={() => setQuantity((current) => Math.min(maxQuantity, current + 1))}
              aria-label="Increase quantity"
              className="rounded-full p-2 text-stone-600 hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span aria-hidden="true">+</span>
            </button>
          </div>
        </div>
      <button
        type="button"
        disabled={!canAdd || isAdding}
        onClick={addToCart}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-full bg-stone-900 px-5 py-3 text-base font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {!canAdd ? (variants.length > 0 && !selectedVariant ? 'Choose an available option' : 'Currently unavailable') : isAdding ? 'Adding…' : `Add ${quantity} to cart`}
      </button>
      <p role="status" aria-live="polite" className="min-h-5 text-center text-sm text-stone-600">{message}</p>
    </div>
  );
}
