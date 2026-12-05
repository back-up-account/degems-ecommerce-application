'use client';

import Link from 'next/link';
import { Search, ShoppingBag, User2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { departments } from '@api/lib/departments';
import { CART_OPEN_EVENT, CART_UPDATED_EVENT } from '@api/lib/cart-events';
import { CartDrawer } from '@/components/cart-drawer';

export function SiteHeader() {
  const [cartCount, setCartCount] = useState<number | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const closeCart = useCallback(() => setCartOpen(false), []);

  useEffect(() => {
    let active = true;
    let changedLocally = false;

    function handleCartUpdate(event: Event) {
      if (event instanceof CustomEvent && Number.isSafeInteger(event.detail) && event.detail >= 0) {
        changedLocally = true;
        setCartCount(event.detail);
      }
    }

    function handleCartOpen() {
      setCartOpen(true);
    }

    async function loadCartCount() {
      try {
        const response = await fetch('/api/cart', { cache: 'no-store' });
        const result = (await response.json()) as { itemCount?: number; message?: string };

        if (!response.ok) {
          console.error('Could not load cart count.', result.message ?? response.statusText);
          return;
        }
        if (typeof result.itemCount !== 'number' || !Number.isSafeInteger(result.itemCount) || result.itemCount < 0) {
          console.error('Cart count response was invalid.');
          return;
        }
        if (active && !changedLocally) setCartCount(result.itemCount);
      } catch (error) {
        console.error('Could not load cart count.', error);
      }
    }

    window.addEventListener(CART_UPDATED_EVENT, handleCartUpdate);
    window.addEventListener(CART_OPEN_EVENT, handleCartOpen);
    void loadCartCount();

    return () => {
      active = false;
      window.removeEventListener(CART_UPDATED_EVENT, handleCartUpdate);
      window.removeEventListener(CART_OPEN_EVENT, handleCartOpen);
    };
  }, []);

  return (
    <>
      <header className="sticky top-0 z-50 border-b border-stone-200 bg-white/95 backdrop-blur">
        <div className="hidden border-b border-stone-200 bg-stone-50 sm:block">
          <p className="mx-auto max-w-[88rem] px-4 py-1.5 text-center text-xs font-medium text-stone-700 sm:px-6 lg:px-10">
            Everyday Living. Made Better.
          </p>
        </div>
        <div className="mx-auto flex min-h-16 max-w-[88rem] items-center justify-between gap-3 px-4 py-2 sm:gap-5 sm:px-6 lg:px-10">
          <Link href="/" aria-label="DEGEMS home" className="flex min-w-0 shrink-0 items-center gap-3">
            <span className="text-2xl font-semibold tracking-[-0.06em] text-stone-900 sm:text-3xl">DEGEMS</span>
          </Link>

          <nav aria-label="Main navigation" className="hidden items-center gap-4 text-sm font-medium text-stone-700 xl:flex 2xl:gap-6">
            <Link href="/products" className="px-1 py-2 transition-colors hover:text-degems-brand">Shop</Link>
            <Link href="/track-order" className="px-1 py-2 transition-colors hover:text-degems-brand">Track order</Link>
            {departments.map((department) => (
              <Link
                key={department.slug}
                href={`/products?category=${department.slug}`}
                className="px-1 py-2 transition-colors hover:text-degems-brand"
              >
                {department.name}
              </Link>
            ))}
          </nav>

          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <form
              action="/products"
              role="search"
              className="hidden min-h-11 items-center gap-2 rounded-full border border-stone-200 bg-stone-50 px-4 transition-colors focus-within:border-degems-brand focus-within:bg-white sm:flex sm:w-40 md:w-52"
            >
              <label className="sr-only" htmlFor="header-product-search">Search products</label>
              <input
                id="header-product-search"
                name="q"
                type="search"
                placeholder="Search products"
                className="min-w-0 w-full border-0 bg-transparent p-0 text-sm text-stone-900 placeholder:text-stone-500 focus-visible:outline-none"
              />
              <button type="submit" aria-label="Submit product search" className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-stone-600 transition-colors hover:text-degems-brand">
                <Search className="h-4 w-4" aria-hidden="true" />
              </button>
            </form>
            <Link
              href="/products"
              aria-label="Search products"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-stone-200 bg-white text-stone-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700 sm:hidden"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/track-order"
              aria-label="Track your order"
              className="hidden min-h-11 items-center rounded-full px-3 text-xs font-medium text-stone-700 hover:text-degems-brand md:inline-flex"
            >
              Track order
            </Link>
            <Link
              href="/account"
              aria-label="Account"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-stone-200 text-stone-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
            >
              <User2 className="h-4 w-4" aria-hidden="true" />
            </Link>
            <button
              type="button"
              aria-label={cartCount === null ? 'Open cart' : `Open cart, ${cartCount} ${cartCount === 1 ? 'item' : 'items'}`}
              onClick={() => setCartOpen(true)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-blue-200 bg-blue-50 px-2.5 text-blue-700 transition-colors hover:border-blue-300 hover:bg-blue-100"
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              {cartCount !== null ? <span className="ml-1 text-[10px]">{cartCount}</span> : null}
            </button>
          </div>
        </div>

        <nav aria-label="Shop by department" className="storefront-mobile-nav overflow-x-auto border-t border-stone-200 bg-white xl:hidden">
          <div className="mx-auto flex w-max min-w-full max-w-[88rem] items-center gap-1 px-4 py-1.5 sm:px-6 lg:px-10">
            <Link href="/products" className="shrink-0 px-3 py-2 text-xs font-semibold text-stone-900">
              Shop all
            </Link>
            {departments.map((department) => (
              <Link
                key={department.slug}
                href={`/products?category=${department.slug}`}
                className="shrink-0 px-3 py-2 text-xs font-medium text-stone-600 transition-colors hover:text-degems-brand"
              >
                {department.name}
              </Link>
            ))}
          </div>
        </nav>
      </header>
      <CartDrawer open={cartOpen} onClose={closeCart} />
    </>
  );
}
