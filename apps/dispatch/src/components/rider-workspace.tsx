'use client';

import {
  AlertTriangle,
  ArrowUpRight,
  CalendarDays,
  CheckCircle2,
  Clock3,
  LogOut,
  MapPin,
  PackageCheck,
  Phone,
  RefreshCw,
  Truck,
} from 'lucide-react';
import { signOut } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

type DeliveryAssignment = {
  id: string;
  status: string;
  createdAt: string;
  acceptedAt: string | null;
  collectedAt: string | null;
  deliveredAt: string | null;
  order: {
    id: string;
    status: string;
    createdAt: string;
    deliveryMethod: string | null;
    deliveryZoneName: string | null;
    deliveryAddress: string | null;
    deliveryDeadlineAt: string | null;
    customerName: string | null;
    customerPhone: string | null;
    deliveryInstructions?: string | null;
    items: Array<{ name: string; variantName: string | null; quantity: number }>;
  };
};

type DeliveryAction =
  | { action: 'accept_dispatch'; assignmentId: string }
  | { action: 'collect_dispatch'; assignmentId: string }
  | { action: 'update_dispatch'; assignmentId: string; status: 'IN_TRANSIT' | 'OUT_FOR_DELIVERY'; }
  | { action: 'update_dispatch'; assignmentId: string; status: 'FAILED'; note: string }
  | { action: 'confirm_handover'; assignmentId: string };

const statusLabels: Record<string, string> = {
  ASSIGNED: 'Assigned',
  ACCEPTED: 'Accepted',
  COLLECTED: 'Package collected',
  IN_TRANSIT: 'In transit',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
  FAILED: 'Delivery unsuccessful',
  RESCHEDULED: 'Rescheduled',
  REASSIGNED: 'Reassigned',
};

function formatDate(value: string | null) {
  if (!value) return 'Not set';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Not set';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function orderReference(id: string) {
  return id.toUpperCase();
}

function statusStyle(status: string) {
  if (status === 'DELIVERED') return 'bg-emerald-100 text-emerald-900';
  if (status === 'FAILED' || status === 'RESCHEDULED') return 'bg-rose-100 text-rose-900';
  if (status === 'OUT_FOR_DELIVERY') return 'bg-amber-100 text-amber-950';
  return 'bg-stone-100 text-stone-800';
}

export function RiderWorkspace() {
  const router = useRouter();
  const [assignments, setAssignments] = useState<DeliveryAssignment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [message, setMessage] = useState('');
  const [accessDenied, setAccessDenied] = useState(false);
  const [failureTarget, setFailureTarget] = useState<DeliveryAssignment | null>(null);
  const [failureNote, setFailureNote] = useState('');
  const [deliveryTarget, setDeliveryTarget] = useState<DeliveryAssignment | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const activeCount = useMemo(
    () => assignments.filter((assignment) => !['DELIVERED', 'FAILED', 'RESCHEDULED', 'REASSIGNED'].includes(assignment.status)).length,
    [assignments],
  );

  useEffect(() => {
    let active = true;

    async function loadAssignments() {
      setLoadError('');
      setAccessDenied(false);
      try {
        const response = await fetch('/api/rider/deliveries', { cache: 'no-store' });
        if (!active) return;
        if (response.status === 401) {
          router.replace('/login');
          return;
        }
        if (response.status === 403) {
          setAccessDenied(true);
          setAssignments([]);
          return;
        }
        const result = await response.json() as { assignments?: DeliveryAssignment[]; message?: string };
        if (!response.ok || !Array.isArray(result.assignments)) {
          setLoadError(result.message ?? `Deliveries could not be loaded (${response.status}).`);
          return;
        }
        setAssignments(result.assignments);
      } catch {
        if (active) setLoadError('Could not reach the dispatch service. Try again.');
      } finally {
        if (active) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    }

    void loadAssignments();
    return () => { active = false; };
  }, [reloadKey, router]);

  const reload = useCallback(() => {
    setRefreshing(true);
    setActionError('');
    setMessage('');
    setReloadKey((current) => current + 1);
  }, []);

  async function runAction(action: DeliveryAction, successMessage: string) {
    setBusyId(action.assignmentId);
    setActionError('');
    setMessage('');
    try {
      const response = await fetch('/api/rider/deliveries', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify(action),
      });
      const result = await response.json() as { message?: string };
      if (response.status === 401) {
        router.replace('/login');
        return false;
      }
      if (response.status === 403) {
        setAccessDenied(true);
        setAssignments([]);
        return false;
      }
      if (!response.ok) {
        setActionError(result.message ?? `Delivery update failed (${response.status}).`);
        return false;
      }
      setMessage(successMessage);
      setReloadKey((current) => current + 1);
      return true;
    } catch {
      setActionError('Could not reach the dispatch service. Your update was not confirmed.');
      return false;
    } finally {
      setBusyId(null);
    }
  }

  function actionsFor(assignment: DeliveryAssignment) {
    switch (assignment.status) {
      case 'ASSIGNED':
        return (
          <ActionButton
            busy={busyId === assignment.id}
            label="Accept delivery"
            icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
            onClick={() => void runAction(
              { action: 'accept_dispatch', assignmentId: assignment.id },
              'Delivery accepted.',
            )}
          />
        );
      case 'ACCEPTED':
        return (
          <ActionButton
            busy={busyId === assignment.id}
            label="Confirm package collected"
            icon={<PackageCheck className="h-5 w-5" aria-hidden="true" />}
            onClick={() => void runAction(
              { action: 'collect_dispatch', assignmentId: assignment.id },
              'Package collection recorded.',
            )}
          />
        );
      case 'COLLECTED':
        return (
          <ActionButton
            busy={busyId === assignment.id}
            label="Start delivery"
            icon={<Truck className="h-5 w-5" aria-hidden="true" />}
            onClick={() => void runAction(
              { action: 'update_dispatch', assignmentId: assignment.id, status: 'IN_TRANSIT' },
              'Delivery marked in transit.',
            )}
          />
        );
      case 'IN_TRANSIT':
        return (
          <ActionButton
            busy={busyId === assignment.id}
            label="Mark out for delivery"
            icon={<ArrowUpRight className="h-5 w-5" aria-hidden="true" />}
            onClick={() => void runAction(
              { action: 'update_dispatch', assignmentId: assignment.id, status: 'OUT_FOR_DELIVERY' },
              'Delivery marked out for delivery.',
            )}
          />
        );
      case 'OUT_FOR_DELIVERY':
        return (
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              disabled={busyId === assignment.id}
              onClick={() => {
                setFailureTarget(assignment);
                setFailureNote('');
              }}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-rose-300 bg-white px-4 py-3 text-sm font-semibold text-rose-800 hover:bg-rose-50 disabled:opacity-60"
            >
              <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              Delivery unsuccessful
            </button>
            <button
              type="button"
              disabled={busyId === assignment.id}
              onClick={() => setDeliveryTarget(assignment)}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-dispatch-900 px-4 py-3 text-sm font-semibold text-white hover:bg-dispatch-700 disabled:opacity-60"
            >
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
              Confirm delivered
            </button>
          </div>
        );
      default:
        return (
          <p className="rounded-xl bg-stone-50 px-4 py-3 text-sm text-stone-600">
            {assignment.status === 'FAILED' || assignment.status === 'RESCHEDULED'
              ? 'This attempt is closed. Contact dispatch if you need another assignment.'
              : assignment.status === 'DELIVERED'
                ? `Delivered ${formatDate(assignment.deliveredAt)}`
                : 'No further rider action is available.'}
          </p>
        );
    }
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-5 pb-10 sm:px-6 sm:py-8">
      <section className="mb-5 rounded-2xl bg-dispatch-900 p-5 text-white sm:flex sm:items-center sm:justify-between sm:gap-4 sm:p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-100">My dispatch</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Assigned deliveries</h1>
          <p className="mt-2 text-sm text-emerald-50">
            {activeCount} active {activeCount === 1 ? 'delivery' : 'deliveries'}
          </p>
        </div>
        <div className="mt-4 flex gap-2 sm:mt-0">
          <button
            type="button"
            onClick={reload}
            disabled={refreshing || loading}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-white/40 px-3 py-2 text-sm font-medium text-white hover:bg-white/10 disabled:opacity-60 sm:flex-none"
          >
            <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => void signOut({ callbackUrl: '/login' })}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-white/40 px-3 py-2 text-sm font-medium text-white hover:bg-white/10 sm:flex-none"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </section>

      {message ? <p role="status" aria-live="polite" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{message}</p> : null}
      {actionError ? <p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">{actionError}</p> : null}
      {loadError ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5">
          <p role="alert" className="text-sm text-rose-900">{loadError}</p>
          <button type="button" onClick={reload} className="mt-3 min-h-11 rounded-xl border border-rose-300 px-4 py-2 text-sm font-semibold text-rose-900">
            Try again
          </button>
        </div>
      ) : null}
      {accessDenied ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5">
          <p role="alert" className="font-semibold text-amber-950">Rider access is unavailable.</p>
          <p className="mt-2 text-sm leading-6 text-amber-900">Sign in with an active, fully onboarded rider account linked by an administrator.</p>
          <button
            type="button"
            onClick={() => void signOut({ callbackUrl: '/login' })}
            className="mt-4 min-h-11 rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white"
          >
            Sign in again
          </button>
        </div>
      ) : null}
      {loading ? <p role="status" className="rounded-2xl border border-stone-200 bg-white p-5 text-sm text-stone-600">Loading your deliveries…</p> : null}
      {!loading && !loadError && !accessDenied && assignments.length === 0 ? (
        <div className="rounded-2xl border border-stone-200 bg-white p-8 text-center shadow-sm">
          <PackageCheck className="mx-auto h-10 w-10 text-stone-400" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-semibold text-stone-900">No assigned deliveries</h2>
          <p className="mt-2 text-sm leading-6 text-stone-600">New assignments from dispatch will appear here.</p>
        </div>
      ) : null}
      {!accessDenied && assignments.length > 0 ? (
        <section aria-label="Your deliveries" className="space-y-4">
          {assignments.map((assignment) => (
            <article key={assignment.id} className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
              <div className="border-b border-stone-100 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-medium uppercase tracking-wide text-stone-500">Order reference</p>
                    <p className="mt-1 break-all font-mono text-sm font-semibold text-stone-900">{orderReference(assignment.order.id)}</p>
                  </div>
                  <span className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold ${statusStyle(assignment.status)}`}>
                    {statusLabels[assignment.status] ?? assignment.status}
                  </span>
                </div>
                <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                  <InfoLine icon={<CalendarDays className="h-4 w-4" aria-hidden="true" />} label="Assigned" value={formatDate(assignment.createdAt)} />
                  <InfoLine icon={<Clock3 className="h-4 w-4" aria-hidden="true" />} label="Expected by" value={formatDate(assignment.order.deliveryDeadlineAt)} />
                </div>
              </div>

              <div className="space-y-5 p-4 sm:p-5">
                <div>
                  <h2 className="text-base font-semibold text-stone-900">{assignment.order.customerName || 'Customer'}</h2>
                  {assignment.order.customerPhone ? (
                    <a
                      href={`tel:${assignment.order.customerPhone}`}
                      className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-dispatch-700 underline decoration-dispatch-100 underline-offset-4"
                    >
                      <Phone className="h-4 w-4" aria-hidden="true" />
                      {assignment.order.customerPhone}
                    </a>
                  ) : <p className="mt-2 text-sm text-stone-500">Customer phone unavailable</p>}
                </div>

                <div className="rounded-xl bg-stone-50 p-3">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-stone-900">
                    <MapPin className="h-4 w-4 text-dispatch-700" aria-hidden="true" />
                    Delivery address
                  </h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-stone-700">
                    {assignment.order.deliveryAddress || 'No delivery address recorded.'}
                  </p>
                  {assignment.order.deliveryZoneName ? <p className="mt-1 text-xs text-stone-500">{assignment.order.deliveryZoneName}</p> : null}
                  <p className="mt-3 border-t border-stone-200 pt-3 text-xs leading-5 text-stone-600">
                    <span className="font-semibold text-stone-800">Delivery instructions:</span>{' '}
                    {assignment.order.deliveryInstructions?.trim() || 'None recorded for this order.'}
                  </p>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-stone-900">Products</h3>
                  <ul className="mt-2 divide-y divide-stone-100 rounded-xl border border-stone-200">
                    {assignment.order.items.map((item, index) => (
                      <li key={`${assignment.id}-${index}`} className="flex items-start justify-between gap-3 p-3 text-sm">
                        <span className="min-w-0 text-stone-700">
                          {item.name}{item.variantName ? <span className="text-stone-500"> · {item.variantName}</span> : null}
                        </span>
                        <span className="shrink-0 rounded-lg bg-stone-100 px-2.5 py-1 font-semibold text-stone-800">× {item.quantity}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="border-t border-stone-100 pt-4">
                  {actionsFor(assignment)}
                </div>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      {failureTarget ? (
        <div className="fixed inset-0 z-10 flex items-end justify-center bg-stone-950/50 p-0 sm:items-center sm:p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="failure-dialog-title" className="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
            <h2 id="failure-dialog-title" className="text-lg font-semibold text-stone-950">Report an unsuccessful delivery</h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">Add a brief reason. Dispatch will receive the attempt and can arrange the next step.</p>
            <label htmlFor="failure-note" className="mt-4 block text-sm font-medium text-stone-700">Reason</label>
            <textarea
              id="failure-note"
              rows={3}
              maxLength={1000}
              required
              minLength={3}
              value={failureNote}
              onChange={(event) => setFailureNote(event.target.value)}
              className="mt-2 w-full rounded-xl border border-stone-300 p-3 text-base text-stone-900"
            />
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setFailureTarget(null)} className="min-h-12 rounded-xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Cancel</button>
              <button
                type="button"
                disabled={failureNote.trim().length < 3 || busyId === failureTarget.id}
                onClick={() => {
                  const target = failureTarget;
                  void runAction({
                    action: 'update_dispatch',
                    assignmentId: target.id,
                    status: 'FAILED',
                    note: failureNote.trim(),
                  }, 'Unsuccessful delivery attempt recorded.').then((success) => {
                    if (success) setFailureTarget(null);
                  });
                }}
                className="min-h-12 rounded-xl bg-rose-700 px-4 py-3 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busyId === failureTarget.id ? 'Saving…' : 'Report attempt'}
              </button>
            </div>
          </section>
        </div>
      ) : null}

      {deliveryTarget ? (
        <div className="fixed inset-0 z-10 flex items-end justify-center bg-stone-950/50 p-0 sm:items-center sm:p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="delivered-dialog-title" className="w-full max-w-lg rounded-t-2xl bg-white p-5 shadow-xl sm:rounded-2xl sm:p-6">
            <h2 id="delivered-dialog-title" className="text-lg font-semibold text-stone-950">Confirm delivery</h2>
            <p className="mt-2 text-sm leading-6 text-stone-600">
              Confirm only after the package has been handed to the customer. This will update customer tracking and close this assignment.
            </p>
            <p className="mt-3 rounded-xl bg-stone-50 p-3 text-sm text-stone-700">
              Order <span className="font-mono font-semibold">{orderReference(deliveryTarget.order.id)}</span>
            </p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <button type="button" onClick={() => setDeliveryTarget(null)} className="min-h-12 rounded-xl border border-stone-300 px-4 py-3 text-sm font-semibold text-stone-700">Not yet</button>
              <button
                type="button"
                disabled={busyId === deliveryTarget.id}
                onClick={() => {
                  const target = deliveryTarget;
                  void runAction(
                    { action: 'confirm_handover', assignmentId: target.id },
                    'Delivery confirmed.',
                  ).then((success) => {
                    if (success) setDeliveryTarget(null);
                  });
                }}
                className="min-h-12 rounded-xl bg-dispatch-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busyId === deliveryTarget.id ? 'Saving…' : 'Confirm delivered'}
              </button>
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}

function InfoLine({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <p className="flex min-w-0 items-start gap-2 text-stone-600">
      <span className="mt-0.5 shrink-0 text-stone-500">{icon}</span>
      <span className="min-w-0">
        <span className="block text-xs text-stone-500">{label}</span>
        <span className="mt-0.5 block break-words font-medium text-stone-800">{value}</span>
      </span>
    </p>
  );
}

function ActionButton({
  busy,
  label,
  icon,
  onClick,
}: {
  busy: boolean;
  label: string;
  icon: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-dispatch-900 px-4 py-3 text-base font-semibold text-white hover:bg-dispatch-700 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {icon}
      {busy ? 'Updating…' : label}
    </button>
  );
}
