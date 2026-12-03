'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatDeliveryEstimate } from '@api/lib/delivery';
import { formatDeliveryCalendarRange } from '@api/lib/delivery-estimate';
import { formatNairaFromKobo } from '@api/lib/utils';
import type { AdminOrder } from '@api/lib/admin-dashboard-types';

export function AdminOrderPayments({
  orders,
  canFulfill = true,
  canCancel = true,
  canManagePayments = true,
  canViewOrderValues = true,
  canViewDeliveryAddress = true,
  demoMode = false,
}: {
  orders: AdminOrder[];
  canFulfill?: boolean;
  canCancel?: boolean;
  canManagePayments?: boolean;
  canViewOrderValues?: boolean;
  canViewDeliveryAddress?: boolean;
  demoMode?: boolean;
}) {
  const router = useRouter();
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [cancelFormOrder, setCancelFormOrder] = useState<string | null>(null);
  const [cancelReasons, setCancelReasons] = useState<Record<string, string>>({});
  const [refundReferences, setRefundReferences] = useState<Record<string, string>>({});
  const [paystackRefundAmounts, setPaystackRefundAmounts] = useState<Record<string, string>>({});

  async function confirmPayment(orderId: string) {
    setBusyOrder(orderId);
    setMessage('');
    try {
      const response = await fetch('/api/admin/orders/confirm-payment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      });
      const result = (await response.json()) as { message?: string; alreadyConfirmed?: boolean };
      if (!response.ok) {
        setMessage(result.message ?? 'Payment could not be confirmed.');
        return;
      }

      setMessage(result.alreadyConfirmed
        ? 'Payment was already confirmed.'
        : demoMode ? 'Demo payment simulated; the order is confirmed.' : 'Payment confirmed and recorded.');
      router.refresh();
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusyOrder(null);
    }
  }

  async function reconcilePaystackPayment(orderId: string) {
    setBusyOrder(orderId);
    setMessage('');
    try {
      const response = await fetch('/api/admin/orders/paystack-reconcile', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      });
      const result = await response.json() as { message?: string; status?: string };
      if (!response.ok) {
        setMessage(result.message ?? 'Paystack payment could not be reconciled.');
        return;
      }

      setMessage(result.status === 'confirmed'
        ? 'Paystack transaction verified and the order confirmed.'
        : `Paystack verification result: ${(result.status ?? 'pending').replaceAll('_', ' ')}.`);
      router.refresh();
    } catch {
      setMessage('Could not reach the server. Paystack reconciliation was not confirmed.');
    } finally {
      setBusyOrder(null);
    }
  }

  async function cancelOrder(orderId: string) {
    const reason = cancelReasons[orderId]?.trim() ?? '';
    if (reason.length < 5) {
      setMessage('Enter a cancellation reason of at least five characters.');
      return;
    }

    setBusyOrder(orderId);
    setMessage('');
    try {
      const response = await fetch('/api/admin/orders/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, reason }),
      });
      const result = await response.json() as { message?: string; paymentStatus?: string; alreadyCancelled?: boolean };
      if (!response.ok) {
        setMessage(result.message ?? 'Order could not be cancelled.');
        return;
      }

      setMessage(result.alreadyCancelled
        ? 'This order was already cancelled.'
        : result.paymentStatus === 'refund_pending'
          ? orders.find((order) => order.id === orderId)?.payment?.method === 'paystack'
            ? 'Order cancelled. Request a Paystack refund and wait for provider confirmation.'
            : orders.find((order) => order.id === orderId)?.payment?.method === 'demo'
              ? 'Demo order cancelled. Simulate its refund from the payment actions.'
            : 'Order cancelled. Record the refund after the bank transfer has actually been sent.'
          : 'Order cancelled and reserved stock released.');
      setCancelFormOrder(null);
      router.refresh();
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusyOrder(null);
    }
  }

  async function recordRefund(orderId: string) {
    const simulatedDemoRefund = demoMode
      && orders.find((order) => order.id === orderId)?.payment?.method === 'demo';
    const refundReference = simulatedDemoRefund
      ? `DEMO-REF-${orderId.slice(0, 8).toUpperCase()}`
      : refundReferences[orderId]?.trim() ?? '';
    if (refundReference.length < 4) {
      setMessage('Enter the actual bank refund reference.');
      return;
    }

    setBusyOrder(orderId);
    setMessage('');
    try {
      const response = await fetch('/api/admin/orders/refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, refundReference }),
      });
      const result = await response.json() as { message?: string; alreadyRefunded?: boolean };
      if (!response.ok) {
        setMessage(result.message ?? 'Refund could not be recorded.');
        return;
      }

      setMessage(result.alreadyRefunded
        ? 'This refund was already recorded.'
        : demoMode ? 'Demo refund simulated.' : 'Refund recorded.');
      router.refresh();
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusyOrder(null);
    }
  }

  async function refundPaystack(orderId: string) {
    const rawAmount = paystackRefundAmounts[orderId]?.trim() ?? '';
    const amountKobo = rawAmount ? Number(rawAmount) : undefined;
    if (rawAmount && (!Number.isSafeInteger(amountKobo) || (amountKobo ?? 0) <= 0)) {
      setMessage('Enter a positive whole-kobo refund amount, or leave it blank for the remaining balance.');
      return;
    }

    setBusyOrder(orderId);
    setMessage('');
    try {
      const response = await fetch('/api/admin/orders/paystack-refund', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, ...(amountKobo ? { amountKobo } : {}) }),
      });
      const result = await response.json() as { message?: string; status?: string };
      if (!response.ok) {
        setMessage(result.message ?? 'Paystack refund could not be started.');
        return;
      }

      setMessage(result.status === 'processed'
        ? 'Paystack confirmed the refund.'
        : `Paystack refund status: ${(result.status ?? 'pending').replaceAll('_', ' ')}. It is not complete until Paystack confirms processing.`);
      router.refresh();
    } catch {
      setMessage('Refund outcome is unknown. Reconcile it in Paystack before trying again.');
    } finally {
      setBusyOrder(null);
    }
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
      <div className="mb-5">
        <p className="mb-2 text-xs uppercase tracking-[0.24em] text-stone-500">Order operations</p>
        <h2 className="text-2xl font-semibold text-stone-900">
          {canManagePayments ? 'Orders and payments' : 'Order fulfillment'}
        </h2>
        {canManagePayments ? (
          <p className="mt-2 text-sm leading-6 text-stone-600">
            {demoMode
              ? 'Sandbox only: payment and refund actions update synthetic records and never move money.'
              : 'Confirm only after verifying the exact amount has cleared into the DEGEMS bank account. A customer-submitted reference is not proof of payment.'}
          </p>
        ) : null}
      </div>
      {orders.length === 0 ? (
        <p className="rounded-2xl bg-stone-50 p-5 text-sm text-stone-600">No orders yet.</p>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const cancellable = ['pending_payment', 'payment_under_review', 'confirmed', 'processing', 'ready_for_dispatch'].includes(order.status)
              || (order.status === 'expired'
                && order.payment?.method === 'paystack'
                && order.payment.status === 'reconciliation_required');
            return (
              <article key={order.id} className="rounded-2xl border border-stone-200 p-4">
                <div className="flex flex-wrap justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-stone-900">DG-{order.id.slice(0, 8).toUpperCase()} · {order.customerName ?? 'Guest'}</h3>
                    <p className="mt-1 text-sm text-stone-600">{order.customerEmail ?? 'No email'} · {new Date(order.createdAt).toLocaleString('en-NG')}</p>
                  </div>
                  <div className="text-right">
                    {canViewOrderValues ? (
                      <p className="font-semibold text-stone-900">{formatNairaFromKobo(order.total)}</p>
                    ) : null}
                    <p className="text-sm capitalize text-stone-500">{order.status.replaceAll('_', ' ')}</p>
                  </div>
                </div>
                <ul className="mt-3 space-y-1 text-sm text-stone-600">
                  {order.items.map((item) => (
                    <li key={item.id}>
                      {item.quantity} × {item.name}{item.variantName ? ` — ${item.variantName}` : ''}
                      {canViewOrderValues ? ` (${formatNairaFromKobo(item.unitPrice)} each)` : ''}
                    </li>
                  ))}
                </ul>
                <div className="mt-3 rounded-xl bg-stone-50 p-3 text-sm text-stone-600">
                  <p className="font-medium text-stone-900">
                    {order.deliveryMethod === 'door_delivery'
                      ? `Door delivery · ${order.deliveryZoneName ?? 'area unavailable'}`
                      : order.pickupLocationSnapshot
                        ? `Pickup · ${order.pickupLocationSnapshot.name}`
                        : 'Free pickup'}
                    {canViewOrderValues ? ` · ${formatNairaFromKobo(order.deliveryFee)}` : ''}
                  </p>
                  {canViewDeliveryAddress && order.deliveryMethod === 'door_delivery' && order.deliveryAddress ? (
                    <p className="mt-1 whitespace-pre-line">{order.deliveryAddress}</p>
                  ) : null}
                  {order.deliveryMethod === 'door_delivery'
                    && order.estimatedDeliveryMinBusinessDays !== null
                    && order.estimatedDeliveryMaxBusinessDays !== null ? (
                      <p className="mt-1">
                        {order.payment?.status === 'confirmed'
                          ? 'Estimated delivery'
                          : 'If payment is confirmed today, estimated delivery'}:
                        {' '}{order.estimatedDeliveryStartDate && order.estimatedDeliveryEndDate
                          ? formatDeliveryCalendarRange(
                            order.estimatedDeliveryStartDate,
                            order.estimatedDeliveryEndDate,
                          )
                          : 'calendar dates will be updated'}
                        {' '}({formatDeliveryEstimate({
                          minBusinessDays: order.estimatedDeliveryMinBusinessDays,
                          maxBusinessDays: order.estimatedDeliveryMaxBusinessDays,
                        })} after payment confirmation)
                      </p>
                    ) : null}
                  {canViewDeliveryAddress && order.pickupLocationSnapshot ? (
                    <p className="mt-1 whitespace-pre-line">
                      {order.pickupLocationSnapshot.address} · {order.pickupLocationSnapshot.phone}
                      {' · '}{order.pickupLocationSnapshot.openingHours}
                      {order.pickupLocationSnapshot.instructions ? `\n${order.pickupLocationSnapshot.instructions}` : ''}
                    </p>
                  ) : null}
                </div>
                {canFulfill && order.payment?.status === 'confirmed' ? (
                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4 text-sm">
                    <p className="text-stone-600">Fulfillment: <span className="font-medium capitalize text-stone-900">{order.status.replaceAll('_', ' ')}</span></p>
                    <p className="text-xs text-stone-500">Status changes are managed through the controlled packaging and dispatch workflow.</p>
                  </div>
                ) : null}
                {order.dispatchProvider ? (
                  <p className="mt-3 text-sm text-stone-600">
                    Dispatch: {order.dispatchProvider}{order.dispatchReference ? ` · ${order.dispatchReference}` : ''}
                  </p>
                ) : null}
                {order.cancellationReason ? (
                  <p className="mt-3 text-sm text-stone-600">Cancellation reason: {order.cancellationReason}</p>
                ) : null}
                {canCancel && cancellable ? (
                  <div className="mt-4 border-t border-stone-100 pt-4">
                    {cancelFormOrder === order.id ? (
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          aria-label="Order cancellation reason"
                          minLength={5}
                          maxLength={500}
                          value={cancelReasons[order.id] ?? ''}
                          onChange={(event) => setCancelReasons((current) => ({ ...current, [order.id]: event.target.value }))}
                          placeholder="Reason for cancellation"
                          className={inputClass}
                        />
                        <button
                          type="button"
                          disabled={busyOrder === order.id}
                          onClick={() => cancelOrder(order.id)}
                          className="rounded-full bg-red-700 px-4 py-2 text-sm font-medium text-white hover:bg-red-800 disabled:opacity-50"
                        >
                          {busyOrder === order.id ? 'Cancelling…' : 'Confirm cancellation'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setCancelFormOrder(null)}
                          className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700"
                        >
                          Keep order
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busyOrder === order.id}
                        onClick={() => setCancelFormOrder(order.id)}
                        className="rounded-full border border-red-300 px-4 py-2 text-sm font-medium text-red-800 hover:bg-red-50 disabled:opacity-50"
                      >
                        Cancel order
                      </button>
                    )}
                  </div>
                ) : null}
                {canManagePayments && order.payment ? (
                  <div className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-stone-100 pt-4 text-sm">
                    <div>
                      {order.payment.method ? (
                        <p className="font-medium text-stone-900">Payment method: {order.payment.method.replaceAll('_', ' ')}</p>
                      ) : null}
                      <p className="text-stone-500">
                        Payment {order.payment.status.replaceAll('_', ' ')}
                        {order.payment.reference ? ` · DEGEMS reference ${order.payment.reference}` : ''}
                      </p>
                      {order.payment.bankTransferReference !== undefined ? (
                        <p className="mt-1 font-medium text-stone-900">
                          Customer transfer reference: {order.payment.bankTransferReference ?? 'Not submitted'}
                        </p>
                      ) : null}
                    </div>
                    {order.payment.method === 'paystack' && order.payment.attempts?.map((attempt) => (
                      <div key={attempt.reference} className="w-full rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                        <p className="font-medium text-slate-900">Paystack attempt · {attempt.status.replaceAll('_', ' ')}</p>
                        <p className="mt-1">Invoice reference: {attempt.reference}</p>
                        <p>Provider transaction: {attempt.providerTransactionId ?? 'Not received'}</p>
                        <p>Received: {attempt.receivedAmount !== null
                          ? attempt.receivedCurrency === 'NGN'
                            ? formatNairaFromKobo(attempt.receivedAmount)
                            : `${attempt.receivedAmount} kobo units (${attempt.receivedCurrency ?? 'unknown currency'})`
                          : 'Not verified'}</p>
                        <p>Payment timestamp: {attempt.providerPaidAt
                          ? new Date(attempt.providerPaidAt).toLocaleString('en-NG')
                          : 'Not available'}</p>
                        {order.status === 'expired' && attempt.status === 'reconciliation_required' ? (
                          <p role="alert" className="mt-2 font-medium text-amber-900">Late-payment alert: payment needs manual reconciliation; inventory reservation has expired.</p>
                        ) : attempt.status === 'reconciliation_required' ? (
                          <p role="alert" className="mt-2 font-medium text-amber-900">Payment requires finance reconciliation before further fulfillment.</p>
                        ) : null}
                        {order.payment?.status !== 'confirmed' && order.payment?.status !== 'refunded' ? (
                          <button
                            type="button"
                            disabled={busyOrder === order.id}
                            onClick={() => reconcilePaystackPayment(order.id)}
                            className="mt-3 rounded-full border border-slate-400 px-4 py-2 font-medium text-slate-800 hover:bg-white disabled:opacity-50"
                          >
                            {busyOrder === order.id ? 'Verifying…' : 'Verify with Paystack'}
                          </button>
                        ) : null}
                      </div>
                    ))}
                    {demoMode && order.payment.method === 'demo' && order.payment.status === 'pending' && order.status === 'pending_payment' ? (
                      <button
                        type="button"
                        disabled={busyOrder === order.id}
                        onClick={() => confirmPayment(order.id)}
                        className="rounded-full bg-amber-800 px-4 py-2 text-sm font-medium text-white hover:bg-amber-900 disabled:opacity-50"
                      >
                        {busyOrder === order.id ? 'Simulating…' : 'Simulate payment'}
                      </button>
                    ) : null}
                    {!demoMode && order.payment.status === 'under_review' ? (
                      <button
                        type="button"
                        disabled={busyOrder === order.id}
                        onClick={() => confirmPayment(order.id)}
                        className="rounded-full bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
                      >
                        {busyOrder === order.id ? 'Verifying…' : 'Confirm bank credit'}
                      </button>
                    ) : null}
                    {order.payment.status === 'refund_pending' && order.payment.method === 'bank_transfer' ? (
                      <div className="flex flex-wrap gap-2">
                        <input
                          aria-label="Bank refund reference"
                          minLength={4}
                          maxLength={100}
                          value={refundReferences[order.id] ?? ''}
                          onChange={(event) => setRefundReferences((current) => ({ ...current, [order.id]: event.target.value }))}
                          placeholder="Actual bank refund reference"
                          className={inputClass}
                        />
                        <button
                          type="button"
                          disabled={busyOrder === order.id}
                          onClick={() => recordRefund(order.id)}
                          className="rounded-full bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
                        >
                          {busyOrder === order.id ? 'Saving…' : 'Record completed refund'}
                        </button>
                      </div>
                    ) : null}
                    {demoMode && order.payment.status === 'refund_pending' && order.payment.method === 'demo' ? (
                      <button
                        type="button"
                        disabled={busyOrder === order.id}
                        onClick={() => recordRefund(order.id)}
                        className="rounded-full bg-amber-800 px-4 py-2 text-sm font-medium text-white hover:bg-amber-900 disabled:opacity-50"
                      >
                        {busyOrder === order.id ? 'Simulating…' : 'Simulate refund'}
                      </button>
                    ) : null}
                    {order.payment.method === 'paystack'
                      && ['refund_pending', 'partially_refunded'].includes(order.payment.status)
                      && order.status === 'cancelled' ? (
                        <div className="w-full rounded-xl border border-stone-200 p-3">
                          <label className="block text-sm text-stone-700">
                            Partial refund amount in kobo (leave blank for the remaining balance)
                            <input
                              inputMode="numeric"
                              pattern="[0-9]*"
                              value={paystackRefundAmounts[order.id] ?? ''}
                              onChange={(event) => setPaystackRefundAmounts((current) => ({
                                ...current,
                                [order.id]: event.target.value,
                              }))}
                              className={`${inputClass} mt-2`}
                            />
                          </label>
                          <button
                            type="button"
                            disabled={busyOrder === order.id}
                            onClick={() => refundPaystack(order.id)}
                            className="mt-3 rounded-full bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-700 disabled:opacity-50"
                          >
                            {busyOrder === order.id ? 'Requesting…' : 'Request Paystack refund'}
                          </button>
                          {order.payment.refunds?.map((refund) => (
                            <p key={refund.reference} className="mt-2 text-stone-600">
                              Refund {formatNairaFromKobo(refund.amount)} · {refund.status.replaceAll('_', ' ')}
                              {refund.completedAt ? ` · completed ${new Date(refund.completedAt).toLocaleString('en-NG')}` : ''}
                            </p>
                          ))}
                        </div>
                      ) : null}
                    {order.payment.status === 'refunded' ? (
                      <p className="mt-2 text-sm text-emerald-800">Refund recorded · {order.payment.refundReference}</p>
                    ) : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
      <p role="status" aria-live="polite" className="mt-4 text-sm text-stone-600">{message}</p>
    </section>
  );
}

const inputClass = 'w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-900';
