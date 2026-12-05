'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

type RecentProduct = {
  slug: string;
  name: string;
  image: string;
  price: number;
};

const KEY = 'degems.recently-viewed.v1';

export function recordRecentlyViewed(product: RecentProduct) {
  try {
    const existing = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
    const items = Array.isArray(existing) ? existing.filter((item): item is RecentProduct => (
      typeof item === 'object' && item !== null && typeof (item as RecentProduct).slug === 'string'
    )) : [];
    const next = [product, ...items.filter((item) => item.slug !== product.slug)].slice(0, 8);
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Viewing history is optional and must never block the storefront.
  }
}

export function RecentlyViewed({ excludeSlug }: { excludeSlug?: string }) {
  const [items, setItems] = useState<RecentProduct[]>([]);
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(KEY) ?? '[]') as unknown;
      if (!Array.isArray(stored)) return;
      setItems(stored.filter((item): item is RecentProduct => (
        typeof item === 'object' && item !== null
        && typeof (item as RecentProduct).slug === 'string'
        && typeof (item as RecentProduct).name === 'string'
        && typeof (item as RecentProduct).image === 'string'
      )).filter((item) => item.slug !== excludeSlug).slice(0, 4));
    } catch {
      setItems([]);
    }
  }, [excludeSlug]);

  if (items.length === 0) return null;
  return (
    <section className="mt-14 border-t border-stone-200 pt-8" aria-labelledby="recently-viewed-heading">
      <h2 id="recently-viewed-heading" className="mb-5 text-2xl font-semibold text-stone-900">Recently viewed</h2>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {items.map((item) => (
          <Link key={item.slug} href={`/products/${item.slug}`} className="rounded-2xl border border-stone-200 bg-white p-3 hover:border-degems-brand">
            <img src={item.image} alt="" className="aspect-square w-full rounded-xl object-contain" />
            <p className="mt-3 line-clamp-2 text-sm font-semibold text-stone-900">{item.name}</p>
          </Link>
        ))}
      </div>
    </section>
  );
}
