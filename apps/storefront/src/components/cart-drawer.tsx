'use client';

import Image from 'next/image';
import Link from 'next/link';
import { X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { CartView } from '@api/lib/cart';
import { publishCartUpdate } from '@api/lib/cart-events';
import { formatNairaFromKobo } from '@api/lib/utils';
import { ProductPrice } from '@/components/product-price';

export function CartDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [cart, setCart] = useState<CartView | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const dialogRef = useRef<HTMLElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;

    async function loadCart() {
      setLoading(true);
      setError('');
      try {
        const response = await fetch('/api/cart', { cache: 'no-store' });
        const result = await response.json() as Partial<CartView> & { message?: string };
        if (!active) return;
        if (!response.ok || !isCartView(result)) {
          setError(result.message ?? 'Your cart could not be loaded.');
          return;
        }
        setCart(result);
        publishCartUpdate(result.itemCount);
      } catch {
        if (active) setError('Could not reach the server. Try again shortly.');
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadCart();
    return () => {
      active = false;
    };
  }, [open, refreshKey]);

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;

      const focusable = [...dialogRef.current.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      )];
      if (focusable.length === 0) {
        event.preventDefault();
        dialogRef.current.focus();
        return;
      }

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', handleKeyDown);
      previousFocus?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60] flex justify-end" role="presentation">
      <button
        type="button"
        aria-label="Close shopping cart"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 bg-stone-950/40"
      />
      <aside
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="cart-drawer-title"
        tabIndex={-1}
        className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-stone-200 px-5 py-5">
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-stone-500">Shopping bag</p>
            <h2 id="cart-drawer-title" className="mt-1 text-xl font-semibold text-stone-900">Your cart</h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close shopping cart"
            className="rounded-full border border-stone-200 p-2 text-stone-700 hover:bg-stone-50"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {loading && !cart ? <p role="status" className="py-8 text-sm text-stone-600">Loading your cart…</p> : null}
          {error ? (
            <div role="alert" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => setRefreshKey((current) => current + 1)}
                className="mt-3 font-medium underline"
              >
                Try again
              </button>
            </div>
          ) : null}
          {!loading && !error && cart?.items.length === 0 ? (
            <div className="py-10 text-center">
              <p className="font-medium text-stone-900">Your bag is empty</p>
              <p className="mt-2 text-sm text-stone-600">Browse all departments to find something for your home.</p>
              <Link href="/products" onClick={onClose} className="mt-5 inline-flex font-medium text-stone-900 underline">
                Continue shopping
              </Link>
            </div>
          ) : null}
          {cart?.items.length ? (
            <ul className="divide-y divide-stone-200">
              {cart.items.map((item) => (
                <li key={item.id} className="flex gap-4 py-4">
                  <Link href={`/products/${item.slug}`} onClick={onClose} className="shrink-0">
                    <Image
                      src={item.image}
                      alt=""
                      width={80}
                      height={80}
                      unoptimized
                      className="h-20 w-20 rounded-xl object-cover"
                    />
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link href={`/products/${item.slug}`} onClick={onClose} className="font-medium text-stone-900 hover:underline">
                      {item.name}
                    </Link>
                    {item.variantName ? <p className="mt-1 text-xs text-stone-600">{item.variantName}</p> : null}
                    <p className="mt-1 text-xs text-stone-500">Qty {item.quantity}</p>
                    <ProductPrice
                      price={item.price}
                      regularPrice={item.regularPrice}
                      discountAmount={item.discountAmount}
                      discountPercentage={item.discountPercentage}
                      promotionCampaignId={item.promotionCampaignId}
                      promotionCampaignName={item.promotionCampaignName}
                      compact
                    />
                    <div className="mt-2 flex items-center gap-2 text-sm font-semibold text-stone-900">
                      {item.discountAmount > 0 ? (
                        <s className="text-xs font-normal text-stone-500">
                          {formatNairaFromKobo(item.regularPrice * item.quantity)}
                        </s>
                      ) : null}
                      <span>{formatNairaFromKobo(item.price * item.quantity)}</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        {cart?.items.length ? (
          <footer className="space-y-3 border-t border-stone-200 px-5 py-5">
            <div className="flex justify-between text-sm font-semibold text-stone-900">
              <span>Subtotal ({cart.itemCount} items)</span>
              <span>{formatNairaFromKobo(cart.subtotal)}</span>
            </div>
            <p className="text-xs leading-5 text-stone-500">Delivery and final total are calculated at checkout.</p>
            <Link
              href="/checkout"
              onClick={onClose}
              className="block min-h-12 rounded-full bg-stone-900 px-5 py-3 text-center text-sm font-semibold text-white hover:bg-stone-700"
            >
              Continue to checkout
            </Link>
            <div className="flex items-center justify-between gap-4 text-sm">
              <Link href="/cart" onClick={onClose} className="font-medium text-stone-700 underline underline-offset-4">
                View cart
              </Link>
              <Link href="/products" onClick={onClose} className="font-medium text-stone-700 underline underline-offset-4">
                Continue shopping
              </Link>
            </div>
          </footer>
        ) : null}
      </aside>
    </div>
  );
}

function isCartView(value: Partial<CartView> & { message?: string }): value is CartView {
  return Array.isArray(value.items)
    && value.items.every((item) => item
      && typeof item.id === 'string'
      && typeof item.slug === 'string'
      && typeof item.name === 'string'
      && typeof item.image === 'string'
      && Number.isSafeInteger(item.price)
      && Number.isSafeInteger(item.regularPrice)
      && Number.isSafeInteger(item.discountAmount)
      && Number.isSafeInteger(item.discountPercentage)
      && (item.promotionCampaignId === null || typeof item.promotionCampaignId === 'string')
      && (item.promotionCampaignName === null || typeof item.promotionCampaignName === 'string')
      && Number.isSafeInteger(item.quantity))
    && Number.isSafeInteger(value.itemCount)
    && Number.isSafeInteger(value.subtotal);
}
