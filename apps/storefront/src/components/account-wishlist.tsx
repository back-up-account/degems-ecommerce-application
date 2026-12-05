'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

type WishlistEntry = {
  product: {
    id: string;
    slug: string;
    name: string;
    image: string;
    price: number;
    stock: number;
    variants: Array<{ id: string; name: string; stock: number }>;
  };
};

export function AccountWishlist() {
  const [items, setItems] = useState<WishlistEntry[]>([]);
  const [variants, setVariants] = useState<Record<string, string>>({});
  const [message, setMessage] = useState('Loading wishlist…');

  async function load() {
    try {
      const response = await fetch('/api/account/wishlist', { cache: 'no-store' });
      const result = await response.json() as { message?: string; items?: WishlistEntry[] };
      if (!response.ok) {
        setMessage(result.message ?? 'Wishlist could not be loaded.');
        return;
      }
      setItems(result.items ?? []);
      setMessage('');
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    }
  }

  useEffect(() => {
    let active = true;
    async function fetchInitialWishlist() {
      try {
        const response = await fetch('/api/account/wishlist', { cache: 'no-store' });
        const result = await response.json() as { message?: string; items?: WishlistEntry[] };
        if (!active) return;
        if (!response.ok) {
          setMessage(result.message ?? 'Wishlist could not be loaded.');
          return;
        }
        setItems(result.items ?? []);
        setMessage('');
      } catch {
        if (active) setMessage('Could not reach the server. Try again shortly.');
      }
    }
    void fetchInitialWishlist();
    return () => { active = false; };
  }, []);

  async function act(path: string, method: 'POST' | 'DELETE', body?: object) {
    const response = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const result = await response.json() as { message?: string };
    setMessage(response.ok ? (method === 'DELETE' ? 'Item removed.' : 'Item moved to cart.') : result.message ?? 'Action could not be completed.');
    if (response.ok) await load();
  }

  return (
    <div className="space-y-4">
      {message ? <p role="status" className="text-sm text-stone-600">{message}</p> : null}
      {items.map(({ product }) => (
        <article key={product.id} className="flex flex-col gap-4 rounded-xl border border-stone-200 p-4 sm:flex-row">
          <Link href={`/products/${product.slug}`} className="font-semibold text-stone-900">{product.name}</Link>
          <div className="flex flex-wrap items-center gap-3 sm:ml-auto">
            {product.variants.length ? (
              <select aria-label={`Choose ${product.name} option`} value={variants[product.id] ?? ''} onChange={(event) => setVariants((current) => ({ ...current, [product.id]: event.target.value }))} className="min-h-10 rounded-lg border px-3 text-sm">
                <option value="">Choose option</option>
                {product.variants.map((variant) => <option key={variant.id} value={variant.id} disabled={variant.stock < 1}>{variant.name}</option>)}
              </select>
            ) : null}
            <button type="button" onClick={() => void act('/api/account/wishlist', 'POST', { action: 'move_to_cart', productId: product.id, ...(variants[product.id] ? { variantId: variants[product.id] } : {}) })} className="rounded-lg bg-stone-900 px-3 py-2 text-sm text-white">Move to cart</button>
            <button type="button" onClick={() => void act(`/api/account/wishlist?productId=${encodeURIComponent(product.id)}`, 'DELETE')} className="text-sm text-red-700 underline">Remove</button>
          </div>
        </article>
      ))}
      {items.length === 0 && !message ? <p className="text-sm text-stone-600">Your wishlist is empty.</p> : null}
    </div>
  );
}
