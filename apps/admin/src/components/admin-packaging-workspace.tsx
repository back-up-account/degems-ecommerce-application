'use client';

import { useEffect, useState } from 'react';

type PackagingOrder = {
  id: string;
  status: string;
  createdAt: string;
  deliveryMethod: string | null;
  deliveryZoneName: string | null;
  deliveryAddress: string | null;
  pickupLocationSnapshot: {
    name?: string;
    address?: string;
    phone?: string;
    instructions?: string | null;
  } | null;
  customerName: string | null;
  customerPhone: string | null;
  items: Array<{ id: string; name: string; variantName: string | null; quantity: number }>;
  packaging: {
    id: string;
    status: string;
    issueNote: string | null;
    assignedAt: string | null;
    startedAt: string | null;
    completedAt: string | null;
    readyAt: string | null;
  } | null;
  fulfillmentEvents: Array<{ status: string; createdAt: string }>;
};

type PackagingAction =
  | 'start_packaging'
  | 'complete_packaging'
  | 'report_packaging_issue'
  | 'ready_for_dispatch'
  | 'confirm_pickup_handover';

export function AdminPackagingWorkspace() {
  const [orders, setOrders] = useState<PackagingOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch('/api/admin/fulfillment', { cache: 'no-store' });
        const result = await response.json() as { message?: string; orders?: PackagingOrder[] };
        if (!active) return;
        if (!response.ok || !Array.isArray(result.orders)) {
          setError(result.message ?? 'Your assigned packaging work could not be loaded.');
          return;
        }
        setOrders(result.orders);
        setError('');
      } catch {
        if (active) setError('Could not reach the server. Try again shortly.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [refreshKey]);

  async function runAction(orderId: string, action: PackagingAction, extra: Record<string, string> = {}) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/fulfillment', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, orderId, ...extra }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setError(result.message ?? 'Packaging status could not be updated.');
        return;
      }
      setMessage('Packaging update recorded.');
      setRefreshKey((current) => current + 1);
    } catch {
      setError('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Assigned work only</p>
        <h2 className="mt-1 text-2xl font-semibold text-stone-900">Packaging workspace</h2>
        <p className="mt-2 text-sm text-stone-600">View customer and item details needed to prepare orders assigned to your account.</p>
      </header>
      {loading ? <p role="status" className="text-sm text-stone-600">Loading assigned packaging work…</p> : null}
      {error ? <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
      {message ? <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p> : null}
      {!loading && !error && orders.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-5 text-sm text-stone-600">No orders are currently assigned to you.</p>
      ) : null}
      <div className="space-y-4">
        {orders.map((order) => {
          const packaging = order.packaging;
          if (!packaging) return null;
          const isPickup = order.deliveryMethod === 'pickup';
          const pickup = order.pickupLocationSnapshot;
          return (
            <article key={order.id} className="rounded-2xl border border-stone-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold text-stone-900">DG-{order.id.slice(0, 8).toUpperCase()} · {order.customerName ?? 'Customer'}</h3>
                  <p className="mt-1 text-sm text-stone-600">{order.customerPhone ?? 'No phone recorded'}</p>
                  <p className="mt-1 text-xs text-stone-500">Order {new Date(order.createdAt).toLocaleString('en-NG')}</p>
                </div>
                <p className="rounded-full bg-stone-100 px-3 py-1 text-xs font-medium text-stone-700">
                  {packaging.status.replaceAll('_', ' ')}
                </p>
              </div>
              {isPickup ? (
                <div className="mt-3 rounded-xl bg-stone-50 p-3 text-sm text-stone-700">
                  <p className="font-medium">Customer pickup{pickup?.name ? ` · ${pickup.name}` : ''}</p>
                  {pickup?.address ? <p className="mt-1">{pickup.address}</p> : null}
                  {pickup?.phone ? <p className="mt-1">{pickup.phone}</p> : null}
                  {pickup?.instructions ? <p className="mt-1">{pickup.instructions}</p> : null}
                </div>
              ) : (
                <div className="mt-3 rounded-xl bg-stone-50 p-3 text-sm text-stone-700">
                  <p className="font-medium">Delivery · {order.deliveryZoneName ?? 'Area unavailable'}</p>
                  {order.deliveryAddress ? <p className="mt-1 whitespace-pre-line">{order.deliveryAddress}</p> : null}
                </div>
              )}
              <ul className="mt-3 space-y-1 text-sm text-stone-700">
                {order.items.map((item) => (
                  <li key={item.id}>{item.quantity} × {item.name}{item.variantName ? ` (${item.variantName})` : ''}</li>
                ))}
              </ul>
              {packaging.issueNote ? (
                <p className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Issue: {packaging.issueNote}</p>
              ) : null}
              <dl className="mt-3 grid grid-cols-1 gap-2 text-xs text-stone-600 sm:grid-cols-2">
                {packaging.assignedAt ? <div><dt className="inline font-medium">Assigned: </dt><dd className="inline">{new Date(packaging.assignedAt).toLocaleString('en-NG')}</dd></div> : null}
                {packaging.startedAt ? <div><dt className="inline font-medium">Started: </dt><dd className="inline">{new Date(packaging.startedAt).toLocaleString('en-NG')}</dd></div> : null}
                {packaging.completedAt ? <div><dt className="inline font-medium">Completed: </dt><dd className="inline">{new Date(packaging.completedAt).toLocaleString('en-NG')}</dd></div> : null}
                {packaging.readyAt ? <div><dt className="inline font-medium">Ready: </dt><dd className="inline">{new Date(packaging.readyAt).toLocaleString('en-NG')}</dd></div> : null}
              </dl>
              <div className="mt-4 flex flex-wrap gap-2">
                {packaging.status === 'ASSIGNED' ? (
                  <button type="button" disabled={busy} onClick={() => void runAction(order.id, 'start_packaging')} className="rounded-full border border-stone-300 px-3 py-2 text-xs font-medium disabled:opacity-50">Start packaging</button>
                ) : null}
                {packaging.status === 'IN_PROGRESS' ? (
                  <>
                    <button type="button" disabled={busy} onClick={() => void runAction(order.id, 'complete_packaging')} className="rounded-full border border-stone-300 px-3 py-2 text-xs font-medium disabled:opacity-50">Packaging completed</button>
                    <button type="button" disabled={busy} onClick={() => {
                      const note = window.prompt('Describe the unavailable, damaged, or missing item.')?.trim();
                      if (note) void runAction(order.id, 'report_packaging_issue', { note });
                    }} className="rounded-full border border-red-300 px-3 py-2 text-xs font-medium text-red-700 disabled:opacity-50">Report issue</button>
                  </>
                ) : null}
                {packaging.status === 'COMPLETED' ? (
                  <button type="button" disabled={busy} onClick={() => void runAction(order.id, 'ready_for_dispatch')} className="rounded-full bg-stone-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Mark ready for dispatch</button>
                ) : null}
                {isPickup && order.status === 'ready_for_dispatch' && packaging.status === 'READY_FOR_DISPATCH' ? (
                  <button type="button" disabled={busy} onClick={() => void runAction(order.id, 'confirm_pickup_handover')} className="rounded-full bg-stone-900 px-3 py-2 text-xs font-medium text-white disabled:opacity-50">Confirm pickup handover</button>
                ) : null}
              </div>
              {order.fulfillmentEvents.length > 0 ? (
                <details className="mt-4 border-t border-stone-100 pt-3">
                  <summary className="cursor-pointer text-xs font-medium text-stone-700">Order status history</summary>
                  <ol className="mt-3 space-y-2">
                    {order.fulfillmentEvents.map((event, index) => (
                      <li key={`${event.status}-${event.createdAt}-${index}`} className="text-xs text-stone-600">
                        <span className="font-medium">{event.status.replaceAll('_', ' ')}</span>
                        {' · '}{new Date(event.createdAt).toLocaleString('en-NG')}
                      </li>
                    ))}
                  </ol>
                </details>
              ) : null}
            </article>
          );
        })}
      </div>
    </section>
  );
}
