import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { GuestCheckoutForm } from '@/components/guest-checkout-form';
import { formatNairaFromKobo } from '@api/lib/utils';
import { ProductPrice } from '@/components/product-price';
import { getActiveDeliveryZones, getCart } from '@storefront/lib/catalog-api';

export const dynamic = 'force-dynamic';

export default async function CheckoutPage() {
  const [{ configured, cart }, delivery] = await Promise.all([
    getCart(),
    getActiveDeliveryZones(),
  ]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 sm:py-12">
      <p className="text-sm font-semibold text-degems-brand">Checkout</p>
      <h1 className="mt-2 text-4xl font-semibold tracking-tight text-stone-900 sm:text-5xl">Review your order</h1>
      {!configured || !delivery.configured ? (
        <section role="status" className="mt-8 rounded-3xl border border-amber-200 bg-amber-50 p-6 sm:p-8">
          <h2 className="text-xl font-semibold">Checkout is unavailable</h2>
          <p className="mt-2 text-sm text-stone-600">The product database or delivery options are not connected.</p>
        </section>
      ) : cart.items.length === 0 ? (
        <section className="mt-8 rounded-3xl border border-stone-200 bg-stone-50 p-8 text-center sm:p-12">
          <h2 className="text-xl font-semibold">Your cart is empty</h2>
          <Link href="/products" className="mt-6 inline-flex items-center gap-2 rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Browse products
          </Link>
        </section>
      ) : (
        <>
          <section aria-label="Cart items" className="mt-8 divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white px-4 shadow-sm sm:px-6">
            {cart.items.map((item) => (
              <div key={item.id} className="flex justify-between gap-4 py-5">
                <div>
                  <Link href={`/products/${item.slug}`} className="text-base font-semibold text-stone-900 hover:text-degems-brand">{item.name}</Link>
                  {item.variantName ? <p className="mt-1 text-sm text-stone-600">Option: {item.variantName}</p> : null}
                  <p className="mt-1 text-sm text-stone-500">Quantity: {item.quantity}</p>
                  <ProductPrice
                    price={item.price}
                    regularPrice={item.regularPrice}
                    discountAmount={item.discountAmount}
                    discountPercentage={item.discountPercentage}
                    promotionCampaignId={item.promotionCampaignId}
                    promotionCampaignName={item.promotionCampaignName}
                    compact
                  />
                </div>
                <div className="shrink-0 text-right">
                  {item.discountAmount > 0 ? (
                    <p className="text-xs text-stone-500">
                      <s>{formatNairaFromKobo(item.regularPrice * item.quantity)}</s>
                    </p>
                  ) : null}
                  <p className="font-medium">{formatNairaFromKobo(item.price * item.quantity)}</p>
                </div>
              </div>
            ))}
            <div className="flex justify-between gap-4 py-5 text-base font-semibold text-stone-900">
              <span>Current subtotal</span>
              <span>{formatNairaFromKobo(cart.subtotal)}</span>
            </div>
          </section>
          <section className="mt-6 rounded-2xl border border-blue-100 bg-blue-50/70 p-5 sm:p-6">
            <h2 className="font-semibold">Review before placing your order</h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              {process.env.DEMO_MODE === 'true'
                ? 'Demo checkout creates orders only in the isolated demo database. It does not collect payment or contact real customers.'
                : 'No order is created by reviewing this page. The backend validates current prices and stock.'}
            </p>
          </section>
          <GuestCheckoutForm
            deliveryZones={delivery.zones}
            shippingSettings={delivery.settings}
            pickupLocations={delivery.pickupLocations}
            subtotal={cart.subtotal}
            demoMode={process.env.DEMO_MODE === 'true'}
          />
        </>
      )}
    </main>
  );
}
