'use client';

import { useEffect, useMemo, useState } from 'react';

type FulfillmentOrder = {
  id: string;
  status: string;
  deliveryMethod: string | null;
  customerName: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  deliveryAddress: string | null;
  deliveryDeadlineAt: string | null;
  createdAt: string;
  total: number;
  items: Array<{ id: string; name: string; variantName: string | null; quantity: number }>;
  payment: { status: string; reference: string; confirmedAt: string | null } | null;
  packaging: {
    id: string;
    status: string;
    assignedStaffId: string | null;
    issueNote: string | null;
    assignedAt: string | null;
    startedAt: string | null;
    completedAt: string | null;
    readyAt: string | null;
    assignedStaff: { id: string; name: string | null } | null;
  } | null;
  dispatchAssignments: Array<{
    id: string;
    status: string;
    rider: { id: string; name: string; phone: string; active: boolean };
  }>;
  deliveryAttempts: Array<{ status: string; note: string | null; occurredAt: string }>;
  handover: { handedOverAt: string; recipientName: string | null } | null;
  fulfillmentEvents: Array<{ status: string; description: string | null; createdAt: string }>;
};

type Rider = {
  id: string;
  userId: string | null;
  accountReady: boolean;
  accountLinkEligible: boolean;
  name: string;
  phone: string;
  active: boolean;
  vehicleType: string | null;
  vehiclePlate: string | null;
};

type RiderAccount = {
  id: string;
  name: string | null;
  email: string;
};

type PackagingStaff = {
  id: string;
  name: string | null;
  email: string;
};

export function AdminFulfillmentManager({
  canManagePackaging,
  canAssignPackaging,
  canManageDispatch,
  canUpdateRider,
  canManageRiderAccounts,
  demoMode,
}: {
  canManagePackaging: boolean;
  canAssignPackaging: boolean;
  canManageDispatch: boolean;
  canUpdateRider: boolean;
  canManageRiderAccounts: boolean;
  demoMode: boolean;
}) {
  const [orders, setOrders] = useState<FulfillmentOrder[]>([]);
  const [riders, setRiders] = useState<Rider[]>([]);
  const [riderAccounts, setRiderAccounts] = useState<RiderAccount[]>([]);
  const [packagingStaff, setPackagingStaff] = useState<PackagingStaff[]>([]);
  const [packagingStaffSelection, setPackagingStaffSelection] = useState<Record<string, string>>({});
  const [riderAccountSelection, setRiderAccountSelection] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [dateFilter, setDateFilter] = useState('all');
  const [riderFilter, setRiderFilter] = useState('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [clockNow, setClockNow] = useState(0);
  const [riderDraft, setRiderDraft] = useState({ name: '', phone: '', vehicleType: '', vehiclePlate: '' });
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch('/api/admin/fulfillment', { cache: 'no-store' });
        const result = await response.json() as {
          message?: string;
          orders?: FulfillmentOrder[];
          riders?: Rider[];
          availableRiderAccounts?: RiderAccount[];
          availablePackagingStaff?: PackagingStaff[];
        };
        if (!active) return;
        if (!response.ok || !Array.isArray(result.orders) || !Array.isArray(result.riders)) {
          setError(result.message ?? 'Fulfillment operations could not be loaded.');
          return;
        }
        setOrders(result.orders);
        setRiders(result.riders);
        setRiderAccounts(Array.isArray(result.availableRiderAccounts) ? result.availableRiderAccounts : []);
        setPackagingStaff(Array.isArray(result.availablePackagingStaff) ? result.availablePackagingStaff : []);
        setClockNow(Date.now());
      } catch {
        if (active) setError('Could not reach the server. Try again shortly.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [refreshKey]);

  const filteredOrders = useMemo(() => {
    const now = clockNow;
    return orders.filter((order) => {
      if (dateFilter !== 'all') {
        const orderDate = new Date(order.createdAt).getTime();
        const maxAge = dateFilter === 'today'
          ? 24 * 60 * 60 * 1000
          : dateFilter === '7d'
            ? 7 * 24 * 60 * 60 * 1000
            : 30 * 24 * 60 * 60 * 1000;
        if (now - orderDate > maxAge) return false;
      }
      if (riderFilter !== 'all') {
        if (!order.dispatchAssignments.some((assignment) => assignment.rider.id === riderFilter)) return false;
      }
      if (filter === 'all') return true;
      if (filter === 'delayed') {
        return order.status !== 'delivered'
          && order.status !== 'cancelled'
          && Boolean(order.deliveryDeadlineAt)
          && new Date(order.deliveryDeadlineAt!).getTime() < now;
      }
      if (filter === 'approaching') {
        const deadline = order.deliveryDeadlineAt ? new Date(order.deliveryDeadlineAt).getTime() : null;
        return deadline !== null
          && deadline >= now
          && deadline - now <= 24 * 60 * 60 * 1000
          && order.status !== 'delivered';
      }
      return order.status === filter;
    });
  }, [clockNow, dateFilter, filter, riderFilter, orders]);

  async function runAction(body: Record<string, unknown>, successMessage: string) {
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/fulfillment', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setError(result.message ?? 'Fulfillment action could not be completed.');
        return false;
      }
      setMessage(successMessage);
      setRefreshKey((current) => current + 1);
      return true;
    } catch {
      setError('Could not reach the server. Try again shortly.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function saveRider(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManageDispatch) return;
    const saved = await runAction(
      { action: 'create_rider', ...riderDraft },
      'Dispatch rider saved.',
    );
    if (saved) setRiderDraft({ name: '', phone: '', vehicleType: '', vehiclePlate: '' });
  }

  async function linkRiderAccount(riderId: string) {
    const userId = riderAccountSelection[riderId];
    if (!userId || !canManageRiderAccounts) return;
    const linked = await runAction(
      { action: 'link_rider_account', riderId, userId },
      'Rider login account linked.',
    );
    if (linked) {
      setRiderAccountSelection((current) => ({ ...current, [riderId]: '' }));
    }
  }

  function deadlineTone(order: FulfillmentOrder) {
    if (!order.deliveryDeadlineAt || order.status === 'delivered') return '';
    const deadline = new Date(order.deliveryDeadlineAt).getTime();
    if (deadline < clockNow) return 'border-red-300 bg-red-50';
    if (deadline - clockNow <= 24 * 60 * 60 * 1000) return 'border-amber-300 bg-amber-50';
    return 'border-stone-200 bg-white';
  }

  return (
    <section className="space-y-5">
      <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Operations</p>
            <h2 className="mt-1 text-2xl font-semibold text-stone-900">Order fulfilment</h2>
            <p className="mt-2 text-sm text-stone-600">Manage payment-confirmed orders without changing the existing payment or inventory rules.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select value={filter} onChange={(event) => setFilter(event.target.value)} className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm">
              <option value="all">All paid orders</option>
              <option value="confirmed">New paid / awaiting processing</option>
              <option value="processing">Processing / packaging</option>
              <option value="ready_for_dispatch">Ready for dispatch</option>
              <option value="shipped">Dispatched / in transit</option>
              <option value="delivered">Delivered</option>
              <option value="approaching">Approaching deadline</option>
              <option value="delayed">Delayed / overdue</option>
            </select>
            <select value={dateFilter} onChange={(event) => setDateFilter(event.target.value)} className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm">
              <option value="all">Any order date</option>
              <option value="today">Today</option>
              <option value="7d">Last 7 days</option>
              <option value="30d">Last 30 days</option>
            </select>
            <select value={riderFilter} onChange={(event) => setRiderFilter(event.target.value)} className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm">
              <option value="all">Any rider</option>
              {riders.map((rider) => <option key={rider.id} value={rider.id}>{rider.name}</option>)}
            </select>
          </div>
        </div>
        {loading ? <p role="status" className="mt-4 text-sm text-stone-600">Loading fulfillment operations…</p> : null}
        {error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        {message ? <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p> : null}

        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
          {[
            ['confirmed', 'New paid'],
            ['processing', 'Awaiting / packaging'],
            ['ready_for_dispatch', 'Ready dispatch'],
            ['shipped', 'In transit'],
            ['delivered', 'Delivered'],
            ['delayed', 'Delayed'],
          ].map(([status, label]) => (
            <button
              key={status}
              type="button"
              onClick={() => setFilter(status)}
              className="rounded-2xl border border-stone-200 bg-stone-50 px-3 py-3 text-left"
            >
              <span className="block text-xs text-stone-500">{label}</span>
              <span className="mt-1 block text-lg font-semibold text-stone-900">
                {status === 'delayed'
                  ? orders.filter((order) => order.deliveryDeadlineAt
                    && order.status !== 'delivered'
                    && new Date(order.deliveryDeadlineAt).getTime() < clockNow).length
                  : orders.filter((order) => status === 'processing'
                    ? order.status === 'processing'
                    : order.status === status).length}
              </span>
            </button>
          ))}
        </div>

        {canManageDispatch ? (
          <form onSubmit={saveRider} className="mt-5 grid gap-3 rounded-2xl border border-stone-200 p-4 sm:grid-cols-4">
            <input required minLength={2} maxLength={100} value={riderDraft.name} onChange={(event) => setRiderDraft((current) => ({ ...current, name: event.target.value }))} placeholder="Rider name" className="rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
            <input required minLength={8} maxLength={32} value={riderDraft.phone} onChange={(event) => setRiderDraft((current) => ({ ...current, phone: event.target.value }))} placeholder="Rider phone" className="rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
            <input maxLength={100} value={riderDraft.vehicleType} onChange={(event) => setRiderDraft((current) => ({ ...current, vehicleType: event.target.value }))} placeholder="Vehicle" className="rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
            <div className="grid grid-cols-[1fr_auto] gap-2">
              <input maxLength={30} value={riderDraft.vehiclePlate} onChange={(event) => setRiderDraft((current) => ({ ...current, vehiclePlate: event.target.value }))} placeholder="Plate" className="min-w-0 rounded-xl border border-stone-300 px-3 py-2.5 text-sm" />
              <button type="submit" disabled={busy} className="rounded-xl bg-stone-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Add rider</button>
            </div>
          </form>
        ) : null}
        {canManageRiderAccounts ? (
          <div className="mt-4 rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <h3 className="font-semibold text-stone-900">Rider login accounts</h3>
            <p className="mt-1 text-xs leading-5 text-stone-600">
              Link only completed RIDER accounts. The rider must finish the password and MFA setup before they can be assigned deliveries.
            </p>
            <div className="mt-3 space-y-2">
              {riders.map((rider) => (
                <div key={rider.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-white p-3">
                  <span className="min-w-36 flex-1 text-sm font-medium text-stone-800">{rider.name}</span>
                  {rider.userId ? (
                    <span className="text-xs text-emerald-700">Login account linked</span>
                  ) : !rider.accountLinkEligible ? (
                    <span className="text-xs text-amber-800">Assignment history exists; create a new rider record to preserve prior access.</span>
                  ) : (
                    <>
                      <select
                        value={riderAccountSelection[rider.id] ?? ''}
                        onChange={(event) => setRiderAccountSelection((current) => ({
                          ...current,
                          [rider.id]: event.currentTarget.value,
                        }))}
                        disabled={busy || riderAccounts.length === 0}
                        aria-label={`Rider login account for ${rider.name}`}
                        className="min-w-52 rounded-xl border border-stone-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="">Choose completed rider account…</option>
                        {riderAccounts.map((account) => (
                          <option key={account.id} value={account.id}>
                            {account.name ?? account.email} · {account.email}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={busy || !riderAccountSelection[rider.id]}
                        onClick={() => void linkRiderAccount(rider.id)}
                        className="rounded-full border border-stone-300 px-3 py-2 text-xs font-medium text-stone-700 disabled:opacity-50"
                      >
                        Link account
                      </button>
                    </>
                  )}
                </div>
              ))}
              {riders.length === 0 ? <p className="text-xs text-stone-600">Create an active rider record before linking an account.</p> : null}
              {riders.length > 0 && riderAccounts.length === 0 && riders.some((rider) => !rider.userId) ? (
                <p className="text-xs text-amber-800">No eligible unlinked rider accounts. Invite a user as a rider in Staff Roles and wait for password and MFA setup to complete.</p>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="mt-5 space-y-3">
          {filteredOrders.map((order) => {
            const latestAssignment = order.dispatchAssignments[0];
            return (
              <article key={order.id} className={`rounded-2xl border p-4 ${selectedOrderId === order.id ? 'ring-2 ring-stone-400' : ''} ${deadlineTone(order)}`}>
                <button
                  type="button"
                  onClick={() => setSelectedOrderId((current) => current === order.id ? null : order.id)}
                  className="mb-3 block w-full text-left"
                  aria-expanded={selectedOrderId === order.id}
                >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-semibold text-stone-900">DG-{order.id.slice(0, 8).toUpperCase()} · {order.customerName ?? 'Customer'}</h3>
                    <p className="mt-1 text-sm text-stone-600">{order.customerPhone ?? 'No phone'} · {order.customerEmail ?? 'No email'}</p>
                    <p className="mt-1 text-xs text-stone-500">Status: {order.status.replaceAll('_', ' ')} · {new Date(order.createdAt).toLocaleString('en-NG')}</p>
                  </div>
                  {order.deliveryDeadlineAt ? (
                    <p className="text-right text-sm font-medium text-stone-700">
                      Deadline<br />
                      {new Date(order.deliveryDeadlineAt).toLocaleString('en-NG')}
                    </p>
                  ) : null}
                </div>
                </button>
                {selectedOrderId === order.id ? (
                  <div className="mb-3 grid gap-2 rounded-xl border border-stone-200 bg-white p-3 text-sm text-stone-700 sm:grid-cols-2">
                    <p><span className="font-medium text-stone-900">Order reference:</span> DG-{order.id.slice(0, 8).toUpperCase()}</p>
                    <p><span className="font-medium text-stone-900">Payment:</span> {order.payment?.status ?? 'not recorded'} · {order.payment?.reference ?? 'No reference'}</p>
                    <p><span className="font-medium text-stone-900">Customer:</span> {order.customerName ?? 'Not provided'}</p>
                    <p><span className="font-medium text-stone-900">Contact:</span> {order.customerEmail ?? 'No email'} · {order.customerPhone ?? 'No phone'}</p>
                    <p><span className="font-medium text-stone-900">Paid at:</span> {order.payment?.confirmedAt ? new Date(order.payment.confirmedAt).toLocaleString('en-NG') : 'Not confirmed'}</p>
                    <p><span className="font-medium text-stone-900">Packaging:</span> {order.packaging?.status?.replaceAll('_', ' ') ?? 'Not assigned'}{order.packaging?.issueNote ? ` · Issue: ${order.packaging.issueNote}` : ''}</p>
                    {order.packaging?.assignedStaff ? (
                      <p><span className="font-medium text-stone-900">Packaging staff:</span> {order.packaging.assignedStaff.name ?? 'Staff member'}{order.packaging.assignedAt ? ` · assigned ${new Date(order.packaging.assignedAt).toLocaleString('en-NG')}` : ''}</p>
                    ) : null}
                    {latestAssignment ? (
                      <p><span className="font-medium text-stone-900">Rider:</span> {latestAssignment.rider.name} · {latestAssignment.rider.phone} · {latestAssignment.status.replaceAll('_', ' ')}</p>
                    ) : null}
                    {order.handover ? (
                      <p><span className="font-medium text-stone-900">Delivered:</span> {new Date(order.handover.handedOverAt).toLocaleString('en-NG')}{order.handover.recipientName ? ` · ${order.handover.recipientName}` : ''}</p>
                    ) : null}
                  </div>
                ) : null}
                {order.deliveryAddress ? <p className="mt-3 text-sm text-stone-600">{order.deliveryAddress}</p> : null}
                <ul className="mt-3 space-y-1 text-sm text-stone-700">
                  {order.items.map((item) => <li key={item.id}>{item.quantity} × {item.name}{item.variantName ? ` (${item.variantName})` : ''}</li>)}
                </ul>
                <div className="mt-4 flex flex-wrap gap-2">
                  {canAssignPackaging && !order.packaging && ['confirmed', 'processing'].includes(order.status) ? (
                    packagingStaff.length > 0 ? (
                      <>
                        <select
                          value={packagingStaffSelection[order.id] ?? ''}
                          onChange={(event) => setPackagingStaffSelection((current) => ({ ...current, [order.id]: event.currentTarget.value }))}
                          disabled={busy}
                          aria-label={`Packaging staff for order ${order.id.slice(0, 8)}`}
                          className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs"
                        >
                          <option value="">Choose packaging staff…</option>
                          {packagingStaff.map((staff) => (
                            <option key={staff.id} value={staff.id}>{staff.name ?? staff.email} · {staff.email}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busy || !packagingStaffSelection[order.id]}
                          onClick={() => {
                            const staffId = packagingStaffSelection[order.id];
                            if (staffId) void runAction({ action: 'forward_packaging', orderId: order.id, staffId }, 'Order assigned to packaging.');
                          }}
                          className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                        >
                          Forward to packaging
                        </button>
                      </>
                    ) : demoMode ? (
                      <button type="button" disabled={busy} onClick={() => void runAction({ action: 'forward_packaging', orderId: order.id }, 'Demo order forwarded to simulated packaging.')} className="rounded-full border border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-900">Forward to demo packaging</button>
                    ) : (
                      <p className="w-full text-xs text-stone-500">No eligible packaging staff are available. Complete staff onboarding before forwarding this order.</p>
                    )
                  ) : null}
                  {canAssignPackaging && order.status === 'processing' && order.packaging
                    && ['ASSIGNED', 'IN_PROGRESS', 'ISSUE_REPORTED'].includes(order.packaging.status)
                    && packagingStaff.length > 0 ? (
                      <>
                        <select
                          value={packagingStaffSelection[order.id] ?? ''}
                          onChange={(event) => setPackagingStaffSelection((current) => ({ ...current, [order.id]: event.currentTarget.value }))}
                          disabled={busy}
                          aria-label={`Reassign packaging staff for order ${order.id.slice(0, 8)}`}
                          className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs"
                        >
                          <option value="">Reassign packaging…</option>
                          {packagingStaff.filter((staff) => staff.id !== order.packaging?.assignedStaffId).map((staff) => (
                            <option key={staff.id} value={staff.id}>{staff.name ?? staff.email} · {staff.email}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={busy || !packagingStaffSelection[order.id]}
                          onClick={() => {
                            const staffId = packagingStaffSelection[order.id];
                            if (staffId) void runAction({ action: 'reassign_packaging', orderId: order.id, staffId }, 'Packaging assignment reassigned.');
                          }}
                          className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                        >
                          Reassign packaging
                        </button>
                      </>
                    ) : null}
                  {canManagePackaging && order.status === 'ready_for_dispatch' && order.deliveryMethod === 'pickup' ? (
                    <button type="button" disabled={busy} onClick={() => void runAction({ action: 'confirm_pickup_handover', orderId: order.id }, 'Pickup handover recorded.')} className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white">Confirm pickup handover</button>
                  ) : null}
                  {canManagePackaging && order.packaging?.status === 'ASSIGNED' ? (
                    <button type="button" disabled={busy} onClick={() => void runAction({ action: 'start_packaging', orderId: order.id }, 'Packaging started.')} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium">Start packaging</button>
                  ) : null}
                  {canManagePackaging && order.packaging?.status === 'IN_PROGRESS' ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => void runAction({ action: 'complete_packaging', orderId: order.id }, 'Packaging completed.')} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium">Packaging completed</button>
                      <button type="button" disabled={busy} onClick={() => {
                        const note = window.prompt('Describe the unavailable, damaged, or missing item.');
                        if (note?.trim()) void runAction({ action: 'report_packaging_issue', orderId: order.id, note: note.trim() }, 'Packaging issue recorded.');
                      }} className="rounded-full border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700">Report issue</button>
                    </>
                  ) : null}
                  {canManagePackaging && order.packaging?.status === 'COMPLETED' ? (
                    <button type="button" disabled={busy} onClick={() => void runAction({ action: 'ready_for_dispatch', orderId: order.id }, 'Order ready for dispatch.')} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium">Ready for dispatch</button>
                  ) : null}
                  {canManageDispatch && order.status === 'ready_for_dispatch' && order.deliveryMethod === 'door_delivery' ? (
                    riders.some((rider) => rider.accountReady) ? <select
                      defaultValue=""
                      onChange={(event) => {
                        const riderId = event.target.value;
                        if (riderId) void runAction({ action: latestAssignment ? 'reassign_rider' : 'assign_rider', orderId: order.id, riderId }, 'Rider assignment updated.');
                      }}
                      className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs"
                    >
                      <option value="">Assign rider…</option>
                      {riders.filter((rider) => rider.accountReady).map((rider) => <option key={rider.id} value={rider.id}>{rider.name}</option>)}
                    </select> : <p className="text-xs text-stone-500">Add an active rider and link a completed rider account to assign dispatch.</p>
                  ) : null}
                  {canUpdateRider && latestAssignment?.status === 'ASSIGNED' ? (
                    <button type="button" disabled={busy} onClick={() => void runAction({ action: 'accept_dispatch', orderId: order.id }, 'Dispatch accepted.')} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium">Accept</button>
                  ) : null}
                  {canUpdateRider && latestAssignment?.status === 'ACCEPTED' ? (
                    <button type="button" disabled={busy} onClick={() => void runAction({ action: 'collect_dispatch', orderId: order.id }, 'Rider collected the package.')} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium">Collected</button>
                  ) : null}
                  {canUpdateRider && ['COLLECTED', 'IN_TRANSIT', 'OUT_FOR_DELIVERY'].includes(latestAssignment?.status ?? '') ? (
                    <>
                      <button type="button" disabled={busy} onClick={() => void runAction({ action: 'update_dispatch', orderId: order.id, status: 'IN_TRANSIT' }, 'Order marked in transit.')} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium">In transit</button>
                      <button type="button" disabled={busy} onClick={() => void runAction({ action: 'update_dispatch', orderId: order.id, status: 'OUT_FOR_DELIVERY' }, 'Order marked out for delivery.')} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium">Out for delivery</button>
                      <button type="button" disabled={busy} onClick={() => {
                        const note = window.prompt('Describe the failed delivery attempt.')?.trim();
                        if (note) void runAction({ action: 'update_dispatch', orderId: order.id, status: 'FAILED', note }, 'Failed delivery attempt recorded.');
                      }} className="rounded-full border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700">Failed attempt</button>
                      <button type="button" disabled={busy} onClick={() => {
                        const note = window.prompt('Reason and reschedule information.')?.trim();
                        if (!note) return;
                        const rescheduledAt = window.prompt('New delivery appointment (ISO date/time, required)')?.trim();
                        if (!rescheduledAt) return;
                        void runAction({ action: 'update_dispatch', orderId: order.id, status: 'RESCHEDULED', note, rescheduledAt }, 'Delivery rescheduled.');
                      }} className="rounded-full border border-amber-300 px-3 py-1.5 text-xs font-medium text-amber-800">Reschedule</button>
                      <button type="button" disabled={busy} onClick={() => {
                        const recipientName = window.prompt('Recipient name (optional)')?.trim() || undefined;
                        const confirmationCode = window.prompt('Customer confirmation code (optional)')?.trim() || undefined;
                        const proofReference = window.prompt('Proof reference (optional)')?.trim() || undefined;
                        void runAction({ action: 'confirm_handover', orderId: order.id, recipientName, confirmationCode, proofReference }, 'Delivery handover confirmed.');
                      }} className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white">Confirm handover</button>
                    </>
                  ) : null}
                </div>
              </article>
            );
          })}
          {!loading && filteredOrders.length === 0 ? (
            <p className="rounded-2xl bg-stone-50 p-5 text-sm text-stone-600">No orders match this operational filter.</p>
          ) : null}
        </div>
      </div>
    </section>
  );
}
