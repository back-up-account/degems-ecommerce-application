'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import type { ReactNode } from 'react';
import {
  guestCheckoutSchema,
  type GuestCheckoutDetails,
  type GuestCheckoutInput,
} from '@api/lib/checkout-validation';
import type {
  ActiveDeliveryZone,
  PickupLocationSummary,
  ShippingSettingsSummary,
} from '@api/lib/delivery';
import { formatDeliveryEstimate } from '@api/lib/delivery';
import { formatDeliveryCalendarRange } from '@api/lib/delivery-estimate';
import { formatNairaFromKobo } from '@api/lib/utils';

type CheckoutQuote = {
  customer: GuestCheckoutDetails;
  deliveryMethod: 'pickup' | 'door_delivery';
  deliveryFee: number;
  deliveryZoneName: string | null;
  deliveryAddress: string | null;
  estimatedDeliveryMinBusinessDays: number | null;
  estimatedDeliveryMaxBusinessDays: number | null;
  estimatedDeliveryStartDate: string | null;
  estimatedDeliveryEndDate: string | null;
  pickupLocation: PickupLocationSummary | null;
  freeShippingApplied: boolean;
  couponCode: string | null;
  couponDiscount: number;
  quoteToken: string;
  subtotal: number;
  total: number;
};

type QuoteResponse = {
  message?: string;
  errors?: Record<string, string[] | undefined>;
  quote?: CheckoutQuote;
  orderCreated?: false;
  orderPlacementEnabled?: boolean;
  paymentOptions?: { bankTransfer: boolean; paystack: boolean };
};

type CreatedOrder = {
  reference: string;
  total: number;
  expiresAt: string;
  invoiceUrl: string;
  paymentMethod: 'bank_transfer' | 'paystack' | 'demo';
};

export function GuestCheckoutForm({
  deliveryZones,
  shippingSettings,
  pickupLocations,
  subtotal,
  demoMode = false,
}: {
  deliveryZones: ActiveDeliveryZone[];
  shippingSettings: ShippingSettingsSummary;
  pickupLocations: PickupLocationSummary[];
  subtotal: number;
  demoMode?: boolean;
}) {
  const [message, setMessage] = useState('');
  const [quote, setQuote] = useState<CheckoutQuote | null>(null);
  const [orderPlacementEnabled, setOrderPlacementEnabled] = useState(false);
  const [paymentOptions, setPaymentOptions] = useState({ bankTransfer: false, paystack: false });
  const [paymentMethod, setPaymentMethod] = useState<'bank_transfer' | 'paystack'>('bank_transfer');
  const [createdOrder, setCreatedOrder] = useState<CreatedOrder | null>(null);
  const [isCreatingOrder, setIsCreatingOrder] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState<string | null>(null);
  const [sessionStatus, setSessionStatus] = useState<'checking' | 'authenticated' | 'unauthenticated' | 'error'>('checking');
  const [sessionMessage, setSessionMessage] = useState('');
  const [sessionCheck, setSessionCheck] = useState(0);
  const {
    register,
    handleSubmit,
    setError,
    control,
    getFieldState,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<GuestCheckoutInput, unknown, GuestCheckoutDetails>({
    resolver: zodResolver(guestCheckoutSchema),
    defaultValues: { deliveryMethod: 'pickup' },
  });
  const deliveryMethod = useWatch({ control, name: 'deliveryMethod' }) ?? 'pickup';
  const qualifiesForFreeDelivery = shippingSettings.freeShippingEnabled
    && subtotal >= shippingSettings.freeShippingThreshold;

  useEffect(() => {
    let active = true;
    async function checkCustomerSession() {
      setSessionStatus('checking');
      setSessionMessage('');
      try {
        const response = await fetch('/api/auth/session', { cache: 'no-store' });
        if (!response.ok) {
          if (active) {
            setSessionStatus('error');
            setSessionMessage('Your account status could not be checked. Try again.');
          }
          return;
        }
        const result = await response.json() as {
          user?: { id?: string; role?: string; name?: string | null; email?: string | null };
        };
        if (!active) return;
        if (result.user?.id && result.user.role === 'CUSTOMER') {
          let defaultShipping: {
            phone?: string;
            address?: string;
            city?: string;
            region?: string;
          } | null = null;
          try {
            const addressResponse = await fetch('/api/account/addresses', { cache: 'no-store' });
            if (addressResponse.ok) {
              const addressResult = await addressResponse.json() as {
                addresses?: Array<{
                  isDefaultShipping: boolean;
                  phone: string;
                  address: string;
                  city: string;
                  region: string;
                }>;
              };
              defaultShipping = addressResult.addresses?.find((address) => address.isDefaultShipping) ?? null;
            }
          } catch {
            defaultShipping = null;
          }
          if (!active) return;
          reset({
            fullName: result.user.name ?? '',
            email: result.user.email ?? '',
            phone: defaultShipping?.phone ?? '',
            deliveryMethod: 'pickup',
            ...(defaultShipping
              ? { deliveryAddress: `${defaultShipping.address}, ${defaultShipping.city}, ${defaultShipping.region}` }
              : {}),
          });
          setSessionStatus('authenticated');
        } else {
          setSessionStatus('unauthenticated');
        }
      } catch {
        if (active) {
          setSessionStatus('error');
          setSessionMessage('Your account status could not be checked. Try again.');
        }
      }
    }

    void checkCustomerSession();
    return () => {
      active = false;
    };
  }, [reset, sessionCheck]);

  function invalidateQuote() {
    setQuote(null);
    setCreatedOrder(null);
    setOrderPlacementEnabled(false);
    setPaymentOptions({ bankTransfer: false, paystack: false });
    setIdempotencyKey(null);
  }

  async function onSubmit(details: GuestCheckoutDetails) {
    setMessage('');
    setQuote(null);
    setCreatedOrder(null);
    setOrderPlacementEnabled(false);
    setPaymentOptions({ bankTransfer: false, paystack: false });
    setIdempotencyKey(null);

    try {
      const response = await fetch('/api/checkout/quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(details),
      });
      const result = (await response.json()) as QuoteResponse;

      if (!response.ok || !result.quote || !result.quote.quoteToken || result.orderCreated !== false) {
        setMessage(result.message ?? 'Checkout details could not be validated.');
        if (result.errors) {
          for (const field of ['fullName', 'email', 'phone', 'couponCode', 'deliveryZoneId', 'deliveryAddress'] as const) {
            const firstMessage = result.errors[field]?.[0];
            if (firstMessage) setError(field, { message: firstMessage });
          }
        }
        return;
      }

      setQuote(result.quote);
      setOrderPlacementEnabled(result.orderPlacementEnabled === true);
      const options = result.paymentOptions ?? { bankTransfer: false, paystack: false };
      setPaymentOptions(options);
      setPaymentMethod(options.bankTransfer ? 'bank_transfer' : 'paystack');
      setMessage('Details and current cart were validated. No order was created.');
    } catch {
      setMessage('Could not reach the server. Check your connection and try again.');
    }
  }

  async function placeOrder() {
    if (sessionStatus !== 'authenticated' || !quote || isCreatingOrder) return;
    setMessage('');
    setIsCreatingOrder(true);
    const requestKey = idempotencyKey ?? crypto.randomUUID();
    if (!idempotencyKey) setIdempotencyKey(requestKey);

    try {
      const response = await fetch('/api/checkout/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': requestKey,
        },
        body: JSON.stringify({ ...quote.customer, quoteToken: quote.quoteToken, paymentMethod }),
      });
      const result = (await response.json()) as { message?: string; order?: CreatedOrder };
      if (!response.ok || !result.order) {
        if (response.status === 409) {
          setQuote(null);
          setOrderPlacementEnabled(false);
          setIdempotencyKey(null);
        }
        setMessage(result.message ?? 'Order could not be created.');
        return;
      }

      setCreatedOrder(result.order);
      setMessage(demoMode
        ? 'Demo order created in the isolated environment. No payment was collected.'
        : paymentMethod === 'paystack'
          ? 'Order created. Open the secure invoice to continue to Paystack checkout.'
          : 'Order created. Use the invoice to review transfer instructions.');
    } catch {
      setMessage('Could not reach the server. Retry safely; the same order key will be reused.');
    } finally {
      setIsCreatingOrder(false);
    }
  }

  if (sessionStatus !== 'authenticated') {
    return (
      <section className="mt-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-8">
        <h2 className="text-xl font-semibold text-stone-900">Sign in to continue to checkout</h2>
        <p className="mt-2 text-sm leading-6 text-stone-600">
          Your cart is saved. Sign in or create a customer account before placing your order; you will return here afterward.
        </p>
        {sessionStatus === 'checking' ? (
          <p role="status" className="mt-4 text-sm text-stone-600">Checking your account…</p>
        ) : (
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/account?callbackUrl=%2Fcheckout"
              className="rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white hover:bg-stone-700"
            >
              Sign in
            </Link>
            <Link
              href="/account/signup?callbackUrl=%2Fcheckout"
              className="rounded-full border border-stone-300 px-5 py-3 text-sm font-medium text-stone-800 hover:bg-stone-50"
            >
              Create account
            </Link>
            {sessionStatus === 'error' ? (
              <button
                type="button"
                onClick={() => setSessionCheck((current) => current + 1)}
                className="px-3 py-3 text-sm font-medium text-stone-700 underline"
              >
                Try again
              </button>
            ) : null}
          </div>
        )}
        {sessionMessage ? <p role="alert" className="mt-3 text-sm text-red-700">{sessionMessage}</p> : null}
      </section>
    );
  }

  return (
    <section className="mt-8 rounded-2xl border border-stone-200 bg-white p-5 shadow-sm sm:p-8">
      <h2 className="text-xl font-semibold text-stone-900">{demoMode ? 'Demo checkout details' : 'Delivery and contact details'}</h2>
      <p className="mt-2 text-sm leading-6 text-stone-600">Your customer account is signed in. Confirm your contact and delivery details before placing the order.</p>

      <form onSubmit={handleSubmit(onSubmit)} className="mt-7 space-y-6">
        <Field label="Full name" error={errors.fullName?.message}>
          <input {...register('fullName', { onChange: invalidateQuote })} autoComplete="name" className={inputClass} />
        </Field>
        <Field label="Email address" error={errors.email?.message}>
          <input {...register('email', { onChange: invalidateQuote })} type="email" autoComplete="email" className={inputClass} />
        </Field>
        <Field label="Nigerian mobile number" error={errors.phone?.message}>
          <input {...register('phone', { onChange: invalidateQuote })} type="tel" autoComplete="tel" placeholder="08012345678 or +2348012345678" className={inputClass} />
        </Field>
        <Field label="Coupon code (optional)" error={errors.couponCode?.message}>
          <input {...register('couponCode', { onChange: invalidateQuote })} autoComplete="off" className={inputClass} />
        </Field>

        <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 sm:p-5">
          <p className="text-sm font-medium text-stone-900">Delivery option</p>
          <div className="mt-3 space-y-3">
            <label className="flex items-start gap-3 text-sm text-stone-700">
              <input {...register('deliveryMethod', { onChange: invalidateQuote })} type="radio" value="pickup" className="mt-1 accent-stone-900" />
              <span><span className="font-medium text-stone-900">Free pickup</span><span className="block text-stone-600">₦0</span></span>
            </label>
            {deliveryZones.length > 0 ? (
              <label className="flex items-start gap-3 text-sm text-stone-700">
                <input {...register('deliveryMethod', { onChange: invalidateQuote })} type="radio" value="door_delivery" className="mt-1 accent-stone-900" />
                <span>
                  <span className="font-medium text-stone-900">Door delivery</span>
                  <span className="block text-stone-600">Choose a configured delivery area</span>
                  {shippingSettings.freeShippingEnabled && deliveryZones.length > 0 ? (
                    <span className="mt-1 block text-stone-600">
                      Free on merchandise totals of {formatNairaFromKobo(shippingSettings.freeShippingThreshold)} or more.
                    </span>
                  ) : null}
                </span>
              </label>
            ) : (
              <p className="text-xs leading-5 text-stone-500">Door delivery is unavailable until DEGEMS configures a delivery area.</p>
            )}
          </div>
          {shippingSettings.freeShippingEnabled ? (
            <p className="mt-3 text-xs leading-5 text-stone-600">
              {subtotal >= shippingSettings.freeShippingThreshold
                ? 'Your current merchandise subtotal qualifies for free door delivery.'
                : `Add ${formatNairaFromKobo(shippingSettings.freeShippingThreshold - subtotal)} in merchandise to qualify for free door delivery.`}
            </p>
          ) : null}
          {deliveryMethod === 'pickup' && pickupLocations.length > 0 ? (
            <div className="mt-4 border-t border-stone-200 pt-4">
              <Field label="Pickup station" error={getFieldState('pickupLocationId').error?.message}>
                <select
                  {...register('pickupLocationId', { onChange: invalidateQuote })}
                  className={inputClass}
                  defaultValue=""
                  required
                >
                  <option value="" disabled>Select a pickup station</option>
                  {pickupLocations.map((location) => (
                    <option key={location.id} value={location.id}>
                      {location.name} · {location.address}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="mt-2 text-xs leading-5 text-stone-600">Pickup instructions and opening hours will be included with your invoice.</p>
            </div>
          ) : null}
          {deliveryMethod === 'door_delivery' ? (
            <div className="mt-4 space-y-4 border-t border-stone-200 pt-4">
              <Field label="Delivery area" error={getFieldState('deliveryZoneId').error?.message}>
                <select {...register('deliveryZoneId', { onChange: invalidateQuote })} className={inputClass} defaultValue="">
                  <option value="" disabled>Select an area</option>
                  {deliveryZones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name} · {qualifiesForFreeDelivery ? 'Free delivery' : formatNairaFromKobo(zone.deliveryFee)}
                      {zone.estimatedDeliveryMinBusinessDays !== null && zone.estimatedDeliveryMaxBusinessDays !== null
                        ? ` · ${formatDeliveryEstimate({
                          minBusinessDays: zone.estimatedDeliveryMinBusinessDays,
                          maxBusinessDays: zone.estimatedDeliveryMaxBusinessDays,
                        })}`
                        : ''}
                    </option>
                  ))}
                </select>
              </Field>
              <p className="text-xs leading-5 text-stone-500">
                If shown, a delivery estimate is counted after payment confirmation; weekends and Nigerian public holidays may affect arrival.
              </p>
              <Field label="Delivery address" error={getFieldState('deliveryAddress').error?.message}>
                <textarea {...register('deliveryAddress', { onChange: invalidateQuote })} rows={3} maxLength={500} autoComplete="street-address" className={inputClass} />
              </Field>
            </div>
          ) : null}
        </div>

        <button
          type="submit"
          disabled={isSubmitting}
          className="min-h-12 w-full rounded-full bg-stone-900 px-5 py-3 text-base font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? 'Validating details…' : 'Validate details and cart'}
        </button>
        <p role="status" aria-live="polite" className="text-sm text-stone-600">{message}</p>
      </form>

      {quote ? (
        <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm">
          <p className="font-semibold text-emerald-900">Validated subtotal: {formatNairaFromKobo(quote.subtotal)}</p>
          <p className="mt-1 text-emerald-800">
            {quote.deliveryMethod === 'pickup'
              ? `Pickup${quote.pickupLocation ? ` · ${quote.pickupLocation.name}` : ''}`
              : `Door delivery${quote.deliveryZoneName ? ` · ${quote.deliveryZoneName}` : ''}`}
            : {quote.freeShippingApplied ? 'FREE' : formatNairaFromKobo(quote.deliveryFee)} · Total: {formatNairaFromKobo(quote.total)}
          </p>
          {quote.couponCode ? (
            <p className="mt-1 text-emerald-800">
              Coupon {quote.couponCode}: −{formatNairaFromKobo(quote.couponDiscount)}
            </p>
          ) : null}
          {quote.deliveryMethod === 'door_delivery'
            && typeof quote.estimatedDeliveryMinBusinessDays === 'number'
            && typeof quote.estimatedDeliveryMaxBusinessDays === 'number' ? (
              <p className="mt-2 text-emerald-800">
                Estimated delivery: {formatDeliveryEstimate({
                  minBusinessDays: quote.estimatedDeliveryMinBusinessDays,
                  maxBusinessDays: quote.estimatedDeliveryMaxBusinessDays,
                })} after payment confirmation. If payment is confirmed today, the estimated calendar window is{' '}
                {quote.estimatedDeliveryStartDate && quote.estimatedDeliveryEndDate
                  ? formatDeliveryCalendarRange(
                    quote.estimatedDeliveryStartDate,
                    quote.estimatedDeliveryEndDate,
                  )
                  : 'not available yet'}
                . Weekends are excluded; Nigerian public holidays may affect arrival.
              </p>
            ) : quote.deliveryMethod === 'door_delivery' ? (
              <p className="mt-2 text-emerald-800">Delivery timing will be confirmed after order placement.</p>
            ) : null}
          {quote.pickupLocation ? (
            <p className="mt-2 text-emerald-800">
              {quote.pickupLocation.address} · {quote.pickupLocation.phone} · {quote.pickupLocation.openingHours}
            </p>
          ) : null}
          <p className="mt-2 text-emerald-800">
            {demoMode
              ? 'Reviewing the quote creates no order. Submitting creates a demo-only order and reserves stock only in the isolated demo inventory; no payment is requested.'
              : 'This is not an order. Stock is not reserved and no payment is requested.'}
          </p>
          {!demoMode && (paymentOptions.bankTransfer || paymentOptions.paystack) ? (
            <fieldset className="mt-4 space-y-3 rounded-xl border border-emerald-200 bg-white p-4">
              <legend className="px-1 font-medium text-stone-900">Payment method</legend>
              {paymentOptions.bankTransfer ? (
                <label className="flex items-start gap-3 text-stone-700">
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="bank_transfer"
                    checked={paymentMethod === 'bank_transfer'}
                    onChange={() => setPaymentMethod('bank_transfer')}
                    className="mt-1 accent-stone-900"
                  />
                  <span><span className="font-medium text-stone-900">Manual bank transfer</span><span className="block text-xs text-stone-600">DEGEMS verifies receipt before confirming your order.</span></span>
                </label>
              ) : null}
              {paymentOptions.paystack ? (
                <label className="flex items-start gap-3 text-stone-700">
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="paystack"
                    checked={paymentMethod === 'paystack'}
                    onChange={() => setPaymentMethod('paystack')}
                    className="mt-1 accent-stone-900"
                  />
                  <span><span className="font-medium text-stone-900">Paystack bank transfer</span><span className="block text-xs text-stone-600">Continue to Paystack hosted checkout. Payment is confirmed only after server-side verification.</span></span>
                </label>
              ) : null}
            </fieldset>
          ) : null}
          <button
            type="button"
            onClick={placeOrder}
            disabled={!orderPlacementEnabled || isSubmitting || isCreatingOrder || createdOrder !== null}
            className="mt-4 rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isCreatingOrder ? 'Creating order…' : demoMode ? 'Create demo order' : 'Create order and invoice'}
          </button>
          {!orderPlacementEnabled ? (
            <p className="mt-2 text-xs text-stone-600">
              {demoMode
                ? 'Demo order placement is disabled until the isolated demo checkout and reservation-expiry operations are configured.'
                : 'Order placement is disabled until bank instructions and reservation expiry operations are configured.'}
            </p>
          ) : null}
          {createdOrder ? (
            <div className="mt-4 rounded-2xl bg-white p-4">
              <p className="font-semibold text-stone-900">{createdOrder.reference} · {formatNairaFromKobo(createdOrder.total)}</p>
              <p className="mt-1 text-stone-600">
                {demoMode
                  ? 'Demo-only order; no payment is due. '
                  : createdOrder.paymentMethod === 'paystack'
                    ? 'Continue with Paystack from the invoice. '
                    : ''}
                Reserved until {new Date(createdOrder.expiresAt).toLocaleString('en-NG')}.
              </p>
              <Link href={createdOrder.invoiceUrl} className="mt-3 inline-flex font-medium text-stone-900 underline">Open secure invoice</Link>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}

function Field({
  label,
  error,
  children,
}: {
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-2 text-sm font-medium text-stone-700">
      <span>{label}</span>
      {children}
      {error ? <span className="block text-xs font-normal text-red-600">{error}</span> : null}
    </label>
  );
}

const inputClass = 'w-full rounded-xl border border-stone-200 bg-white px-4 py-3 text-base text-stone-900 outline-none focus:border-degems-brand';
