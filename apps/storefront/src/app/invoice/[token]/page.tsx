import { notFound } from 'next/navigation';
import { z } from 'zod';
import { TransferReportForm } from '@/components/transfer-report-form';
import { PaystackInvoicePayment } from '@/components/paystack-invoice-payment';
import { formatDeliveryEstimate } from '@api/lib/delivery';
import { formatDeliveryCalendarRange } from '@api/lib/delivery-estimate';
import { formatNairaFromKobo } from '@api/lib/utils';
import { getBackendApiOrigin } from '@storefront/lib/catalog-api';

export const dynamic = 'force-dynamic';
export const metadata = {
  title: 'DEGEMS invoice',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

const invoiceSchema = z.object({
  order: z.object({
    id: z.string(),
    createdAt: z.string(),
    expiresAt: z.string().nullable(),
    status: z.string(),
    customerName: z.string().nullable(),
    customerEmail: z.string().nullable(),
    customerPhone: z.string().nullable(),
    deliveryMethod: z.string(),
    deliveryFee: z.number().int(),
    deliveryZoneName: z.string().nullable(),
    deliveryAddress: z.string().nullable(),
    estimatedDeliveryMinBusinessDays: z.number().int().nullable().optional().transform((value) => value ?? null),
    estimatedDeliveryMaxBusinessDays: z.number().int().nullable().optional().transform((value) => value ?? null),
    estimatedDeliveryStartDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().transform((value) => value ?? null),
    estimatedDeliveryEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional().transform((value) => value ?? null),
    pickupLocationSnapshot: z.object({
      name: z.string(),
      address: z.string(),
      phone: z.string(),
      email: z.string().nullable(),
      instructions: z.string().nullable(),
      openingHours: z.string(),
    }).nullable(),
    total: z.number().int(),
    couponCode: z.string().nullable().optional(),
    couponDiscount: z.number().int().nonnegative().optional().default(0),
    items: z.array(z.object({
      id: z.string(),
      name: z.string(),
      variantName: z.string().nullable(),
      quantity: z.number().int(),
      unitPrice: z.number().int(),
    })),
    payment: z.object({
      status: z.string(),
      method: z.string(),
      reference: z.string(),
      attempts: z.array(z.object({
        status: z.string(),
        reference: z.string(),
        authorizationUrl: z.string().nullable(),
        lastVerifiedAt: z.string().nullable(),
      })).optional().default([]),
    }),
  }),
  bankDetails: z.object({
    bankName: z.string(),
    accountName: z.string(),
    accountNumber: z.string(),
  }).nullable(),
  paystackEnabled: z.boolean().optional().default(false),
});

export default async function InvoicePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) notFound();

  const response = await fetch(
    new URL(`/api/invoice/${encodeURIComponent(token)}`, getBackendApiOrigin()),
    { cache: 'no-store' },
  );
  if (response.status === 404) notFound();
  if (!response.ok) throw new Error(`Invoice request failed (${response.status}).`);

  const parsed = invoiceSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error('Invoice response was invalid.');

  const { order, bankDetails, paystackEnabled } = parsed.data;
  const { payment } = order;
  const expiresAt = order.expiresAt ? new Date(order.expiresAt) : null;
  const paymentWindowOpen = expiresAt !== null && expiresAt > new Date()
    && order.status !== 'expired' && payment.status !== 'confirmed';
  const itemSubtotal = order.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <header className="mb-8">
        <p className="text-xs uppercase tracking-[0.28em] text-stone-500">DEGEMS · Invoice</p>
        <h1 className="mt-2 text-4xl font-semibold tracking-tight text-stone-900">{`DG-${order.id.slice(0, 8).toUpperCase()}`}</h1>
        <p className="mt-2 text-sm text-stone-600">Created {new Date(order.createdAt).toLocaleString('en-NG')}</p>
      </header>

      <section className="rounded-3xl border border-stone-200 bg-white p-6">
        <div className="flex flex-wrap justify-between gap-4 border-b border-stone-200 pb-5">
          <div>
            <h2 className="font-semibold text-stone-900">Order for {order.customerName ?? 'Customer'}</h2>
            {order.customerEmail ? <p className="mt-1 text-sm text-stone-600">{order.customerEmail}</p> : null}
            {order.customerPhone ? <p className="mt-1 text-sm text-stone-600">{order.customerPhone}</p> : null}
          </div>
          <div className="text-sm">
            <p className="text-stone-500">Payment status</p>
            <p className="mt-1 font-medium capitalize text-stone-900">{payment.status.replaceAll('_', ' ')}</p>
          </div>
        </div>

        <div className="divide-y divide-stone-100">
          {order.items.map((item) => (
            <div key={item.id} className="flex justify-between gap-4 py-4 text-sm">
              <div>
                <p className="font-medium text-stone-900">{item.name}{item.variantName ? ` — ${item.variantName}` : ''}</p>
                <p className="mt-1 text-stone-500">{item.quantity} × {formatNairaFromKobo(item.unitPrice)}</p>
              </div>
              <p className="shrink-0 font-medium text-stone-900">{formatNairaFromKobo(item.quantity * item.unitPrice)}</p>
            </div>
          ))}
        </div>

        <dl className="space-y-2 border-t border-stone-200 pt-4 text-sm">
          <div className="flex justify-between gap-4 text-stone-600">
            <dt>Items subtotal</dt>
            <dd>{formatNairaFromKobo(itemSubtotal)}</dd>
          </div>
          <div className="flex justify-between gap-4 text-stone-600">
            <dt>{order.deliveryMethod === 'door_delivery' ? 'Door delivery' : 'Pickup'}</dt>
            <dd>{formatNairaFromKobo(order.deliveryFee)}</dd>
          </div>
          {order.couponDiscount > 0 ? (
            <div className="flex justify-between gap-4 text-emerald-700">
              <dt>{order.couponCode ? `Coupon ${order.couponCode}` : 'Coupon discount'}</dt>
              <dd>−{formatNairaFromKobo(order.couponDiscount)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-4 border-t border-stone-200 pt-3 text-base font-semibold text-stone-900">
            <dt>{payment.method === 'demo' ? 'Demo total (not payable)' : 'Total payable'}</dt>
            <dd>{formatNairaFromKobo(order.total)}</dd>
          </div>
        </dl>
        {order.deliveryMethod === 'door_delivery' && order.deliveryAddress ? (
          <div className="mt-5 border-t border-stone-100 pt-4 text-sm">
            <p className="font-medium text-stone-900">Delivery to {order.deliveryZoneName ?? 'selected area'}</p>
            <p className="mt-1 whitespace-pre-line text-stone-600">{order.deliveryAddress}</p>
          </div>
        ) : null}
        {order.deliveryMethod === 'door_delivery'
          && order.status !== 'cancelled'
          && order.status !== 'expired'
          && order.estimatedDeliveryMinBusinessDays !== null
          && order.estimatedDeliveryMaxBusinessDays !== null ? (
            <p className="mt-4 border-t border-stone-100 pt-4 text-sm text-stone-600">
              {payment.status === 'confirmed' ? 'Estimated delivery' : 'If payment is confirmed today, estimated delivery'}:
              {' '}{order.estimatedDeliveryStartDate && order.estimatedDeliveryEndDate
                ? formatDeliveryCalendarRange(
                  order.estimatedDeliveryStartDate,
                  order.estimatedDeliveryEndDate,
                )
                : 'calendar dates will be updated'}
              {' '}({formatDeliveryEstimate({
                minBusinessDays: order.estimatedDeliveryMinBusinessDays,
                maxBusinessDays: order.estimatedDeliveryMaxBusinessDays,
              })} after payment confirmation). Weekends are excluded; Nigerian public holidays may affect arrival.
            </p>
          ) : null}
        {order.pickupLocationSnapshot ? (
          <div className="mt-5 border-t border-stone-100 pt-4 text-sm">
            <p className="font-medium text-stone-900">{order.pickupLocationSnapshot.name}</p>
            <p className="mt-1 whitespace-pre-line text-stone-600">{order.pickupLocationSnapshot.address}</p>
            <p className="mt-1 text-stone-600">{order.pickupLocationSnapshot.phone}</p>
            {order.pickupLocationSnapshot.email ? <p className="mt-1 text-stone-600">{order.pickupLocationSnapshot.email}</p> : null}
            <p className="mt-1 whitespace-pre-line text-stone-600">{order.pickupLocationSnapshot.openingHours}</p>
            {order.pickupLocationSnapshot.instructions ? (
              <p className="mt-2 whitespace-pre-line text-stone-600">{order.pickupLocationSnapshot.instructions}</p>
            ) : null}
          </div>
        ) : null}
      </section>

      <p className="mt-4 text-sm">
        <a rel="noreferrer" className="font-medium text-stone-700 underline" href="/track-order">
          Track this order
        </a>
      </p>

      {payment.method === 'demo' ? (
        <section className="mt-6 rounded-3xl border border-amber-200 bg-amber-50 p-6">
          <h2 className="text-xl font-semibold text-stone-900">Demo order — no payment</h2>
          <p className="mt-2 text-sm leading-6 text-stone-700">
            This order exists only in the isolated demo environment. No money is due or collected, and payment reports are disabled.
          </p>
        </section>
      ) : payment.method === 'paystack' ? (
        <section className="mt-6 rounded-3xl border border-stone-200 bg-white p-6">
          <h2 className="text-xl font-semibold text-stone-900">Paystack bank transfer</h2>
          <p className="mt-2 text-sm text-stone-600">Pay only the exact invoice total of {formatNairaFromKobo(order.total)}.</p>
          <PaystackInvoicePayment
            token={token}
            enabled={paystackEnabled}
            paymentStatus={payment.status}
            attemptStatus={payment.attempts[0]?.status ?? null}
            authorizationUrl={payment.attempts[0]?.authorizationUrl ?? null}
            paymentWindowOpen={paymentWindowOpen}
          />
        </section>
      ) : (
        <section className="mt-6 rounded-3xl border border-stone-200 bg-white p-6">
          <h2 className="text-xl font-semibold text-stone-900">Manual bank transfer</h2>
          {paymentWindowOpen ? (
            <>
              <p className="mt-2 text-sm leading-6 text-stone-600">
                Transfer the exact total and include the payment reference. DEGEMS will verify the credit before confirming payment.
              </p>
              {bankDetails ? (
                <dl className="mt-5 grid gap-4 rounded-2xl bg-stone-50 p-4 text-sm sm:grid-cols-2">
                  <div><dt className="text-stone-500">Bank</dt><dd className="mt-1 font-medium text-stone-900">{bankDetails.bankName}</dd></div>
                  <div><dt className="text-stone-500">Account name</dt><dd className="mt-1 font-medium text-stone-900">{bankDetails.accountName}</dd></div>
                  <div><dt className="text-stone-500">Account number</dt><dd className="mt-1 font-medium text-stone-900">{bankDetails.accountNumber}</dd></div>
                  <div><dt className="text-stone-500">Payment reference</dt><dd className="mt-1 font-medium text-stone-900">{payment.reference}</dd></div>
                </dl>
              ) : (
                <p role="status" className="mt-4 rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
                  Bank transfer instructions are temporarily unavailable. Do not transfer until DEGEMS support confirms the account details.
                </p>
              )}
              <p className="mt-4 text-sm text-stone-600">
                Payment window ends {expiresAt?.toLocaleString('en-NG')}. Reserved items are released after expiry.
              </p>
              <TransferReportForm token={token} disabled={!bankDetails || payment.status !== 'pending'} />
            </>
          ) : (
            <p role="status" className="mt-2 text-sm leading-6 text-stone-600">
              {payment.status === 'confirmed'
                ? 'Payment was verified by DEGEMS.'
                : 'This payment window is closed. Contact DEGEMS support before making a transfer.'}
            </p>
          )}
        </section>
      )}
    </main>
  );
}
