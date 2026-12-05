'use client';

import Link from 'next/link';
import { signOut } from 'next-auth/react';
import { useEffect, useState } from 'react';
import { formatNairaFromKobo } from '@api/lib/utils';
import { customerStageLabel, customerTrackingStages, latestCustomerStage } from '@api/lib/customer-tracking';
import { ReturnRequestForm } from '@/components/return-request-form';

type AccountOrder = {
  id: string;
  status: string;
  total: number;
  currency: string;
  createdAt: string;
  deliveryMethod: string | null;
  deliveryZoneName: string | null;
  deliveryDeadlineAt: string | null;
  payment: { status: string } | null;
  canReturn: boolean;
  tracking: Array<{
    status: string;
    description: string | null;
    createdAt: string;
    rescheduledAt?: string | null;
  }>;
  items: Array<{
    id: string;
    name: string;
    variantName: string | null;
    quantity: number;
    unitPrice: number;
    returnableQuantity: number;
  }>;
};

type OrdersState =
  | { status: 'loading' }
  | { status: 'ready'; orders: AccountOrder[] }
  | { status: 'unauthenticated' }
  | { status: 'error'; message: string };

export function AccountOrders() {
  const [state, setState] = useState<OrdersState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    async function loadOrders() {
      try {
        const response = await fetch('/api/account/orders', { cache: 'no-store' });
        const result = await response.json() as { message?: string; orders?: AccountOrder[] };
        if (!active) return;
        if (response.status === 401) {
          setState({ status: 'unauthenticated' });
        } else if (!response.ok || !Array.isArray(result.orders)) {
          setState({ status: 'error', message: result.message ?? 'Your orders could not be loaded.' });
        } else {
          setState({ status: 'ready', orders: result.orders });
        }
      } catch {
        if (active) setState({ status: 'error', message: 'Could not reach the server. Try again shortly.' });
      }
    }

    void loadOrders();
    return () => {
      active = false;
    };
  }, []);

  if (state.status === 'loading') {
    return <p role="status" className="text-sm text-stone-600">Loading your orders…</p>;
  }
  if (state.status === 'unauthenticated') {
    return (
      <div className="rounded-2xl border border-stone-200 bg-stone-50 p-5">
        <p className="text-sm text-stone-700">Sign in to view orders placed with your account.</p>
        <Link href="/account?callbackUrl=%2Faccount%2Forders" className="mt-3 inline-flex text-sm font-medium underline">
          Sign in
        </Link>
      </div>
    );
  }
  if (state.status === 'error') {
    return <p role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-900">{state.message}</p>;
  }
  if (state.orders.length === 0) {
    return (
      <div>
        <p className="rounded-2xl border border-stone-200 bg-stone-50 p-5 text-sm text-stone-700">You have not placed any orders yet.</p>
        <button type="button" onClick={() => void signOut({ callbackUrl: '/account' })} className="mt-4 text-sm font-medium underline">
          Sign out
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={() => void signOut({ callbackUrl: '/account' })} className="text-sm font-medium underline">
          Sign out
        </button>
      </div>
      {state.orders.map((order) => {
        const latest = latestCustomerStage(order.tracking);
        return (
        <article key={order.id} className="rounded-2xl border border-stone-200 p-5">
          <div className="flex flex-wrap justify-between gap-3">
            <div>
              <h2 className="font-semibold text-stone-900">Order {order.id.slice(0, 8).toUpperCase()}</h2>
              <p className="mt-1 break-all text-xs text-stone-500">Order ID: {order.id}</p>
              <p className="mt-1 text-sm text-stone-600">
                {new Date(order.createdAt).toLocaleDateString('en-NG')} · {order.status.replaceAll('_', ' ')}
              </p>
            </div>
            <p className="font-semibold text-stone-900">{formatNairaFromKobo(order.total)}</p>
          </div>
          <p className="mt-3 text-sm text-stone-600">
            Payment: {order.payment?.status.replaceAll('_', ' ') ?? 'not recorded'}
            {order.deliveryMethod ? ` · ${order.deliveryMethod.replaceAll('_', ' ')}` : ''}
            {order.deliveryZoneName ? ` · ${order.deliveryZoneName}` : ''}
          </p>
          {order.deliveryDeadlineAt ? (
            <p className="mt-2 text-sm font-medium text-stone-700">
              Delivery deadline: {new Date(order.deliveryDeadlineAt).toLocaleString('en-NG')}
            </p>
          ) : null}
          {order.tracking?.length ? (
            <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Delivery progress</p>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {customerTrackingStages.filter((stage) => [
                  'PAYMENT_CONFIRMED',
                  'AWAITING_PROCESSING',
                  'PACKAGING_IN_PROGRESS',
                  'READY_FOR_DISPATCH',
                  'DISPATCHED',
                  'IN_TRANSIT',
                  'OUT_FOR_DELIVERY',
                  'DELIVERED',
                ].includes(stage.status)).map((stage) => {
                  const stageIndex = customerTrackingStages.findIndex((item) => item.status === stage.status);
                  const completed = latest.index >= stageIndex;
                  return (
                    <div key={stage.status} className={`rounded-xl border px-3 py-2 ${completed ? 'border-emerald-200 bg-emerald-50' : 'border-stone-200 bg-white'}`}>
                      <p className={`text-xs font-semibold ${completed ? 'text-emerald-800' : 'text-stone-500'}`}>{stage.label}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
          {order.tracking?.length ? (
            <ol className="mt-4 space-y-3" aria-label="Order delivery timeline">
              {order.tracking.map((event) => {
                const stage = customerTrackingStages.find((item) => item.status === event.status);
                return (
                  <li key={`${event.status}-${event.createdAt}`} className="grid grid-cols-[0.75rem_1fr] gap-3">
                    <span className="mt-1 h-3 w-3 rounded-full bg-emerald-700" aria-hidden="true" />
                    <div>
                      <p className="text-sm font-semibold text-stone-900">
                        {customerStageLabel(event.status)}
                      </p>
                      <p className="mt-1 text-xs text-stone-600">
                        {event.description || stage?.description || 'This delivery update has been recorded.'}
                      </p>
                      <p className="mt-1 text-xs text-stone-500">
                        {new Date(event.createdAt).toLocaleString('en-NG')}
                      </p>
                      {event.rescheduledAt ? (
                        <p className="mt-1 text-xs font-medium text-stone-700">
                          New delivery appointment: {new Date(event.rescheduledAt).toLocaleString('en-NG')}
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : null}
          <ul className="mt-3 space-y-1 text-sm text-stone-700">
            {order.items.map((item) => (
              <li key={item.id}>
                {item.quantity} × {item.name}{item.variantName ? ` (${item.variantName})` : ''}
                {' — '}{formatNairaFromKobo(item.unitPrice)}
              </li>
            ))}
          </ul>
          {order.canReturn && order.items.some((item) => item.returnableQuantity > 0) ? (
            <ReturnRequestForm orderId={order.id} items={order.items.map((item) => ({ id: item.id, name: item.name, quantity: item.returnableQuantity }))} />
          ) : null}
        </article>
      )})}
    </div>
  );
}
