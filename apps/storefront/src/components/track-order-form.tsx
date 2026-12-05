'use client';

import { useState } from 'react';
import { customerStageLabel } from '@api/lib/customer-tracking';
import { formatDeliveryCalendarRange } from '@api/lib/delivery-estimate';

type TrackedOrder = {
  reference: string;
  status: string;
  timeline: Array<{ status: string; description: string | null; createdAt: string; rescheduledAt?: string | null }>;
  estimate: { startDate: string; endDate: string } | null;
};

export function TrackOrderForm({ initialToken = '' }: { initialToken?: string }) {
  const [token, setToken] = useState(initialToken);
  const [order, setOrder] = useState<TrackedOrder | null>(null);
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setOrder(null);
    setMessage('');
    try {
      const response = await fetch('/api/orders/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token }),
      });
      const result = await response.json() as { message?: string; order?: TrackedOrder };
      if (!response.ok || !result.order) {
        setMessage(result.message ?? 'Order tracking is temporarily unavailable.');
      } else {
        setOrder(result.order);
      }
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <form className="space-y-4" onSubmit={submit}>
        <label className="block text-sm font-medium text-stone-800">
          Private invoice tracking token
          <input
            required
            minLength={43}
            maxLength={43}
            pattern="[A-Za-z0-9_-]{43}"
            autoComplete="off"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            placeholder="Paste the token from your invoice link"
            className="mt-2 min-h-12 w-full rounded-xl border border-stone-300 px-4"
          />
        </label>
        <button disabled={loading} className="min-h-12 rounded-xl bg-degems-brand px-5 font-semibold text-white disabled:opacity-60">
          {loading ? 'Looking up order…' : 'Track order'}
        </button>
      </form>
      {message ? <p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{message}</p> : null}
      {order ? (
        <article className="mt-7 border-t border-stone-200 pt-6">
          <h2 className="text-xl font-semibold text-stone-900">Order {order.reference}</h2>
          <p className="mt-1 text-sm text-stone-600">Current status: {order.status.replaceAll('_', ' ')}</p>
          {order.estimate ? (
            <p className="mt-2 text-sm font-medium text-stone-700">
              Estimated delivery: {formatDeliveryCalendarRange(order.estimate.startDate, order.estimate.endDate)}
            </p>
          ) : null}
          <ol className="mt-6 space-y-4" aria-label="Order timeline">
            {order.timeline.map((event) => (
              <li key={`${event.status}-${event.createdAt}`} className="grid grid-cols-[0.75rem_1fr] gap-3">
                <span className="mt-1 h-3 w-3 rounded-full bg-emerald-700" aria-hidden="true" />
                <div>
                  <p className="text-sm font-semibold text-stone-900">{customerStageLabel(event.status)}</p>
                  <p className="mt-1 text-sm text-stone-600">{event.description ?? 'This delivery update has been recorded.'}</p>
                  <time className="mt-1 block text-xs text-stone-500" dateTime={new Date(event.createdAt).toISOString()}>
                    {new Date(event.createdAt).toLocaleString('en-NG')}
                  </time>
                </div>
              </li>
            ))}
            {order.timeline.length === 0 ? <li className="text-sm text-stone-600">No delivery updates are available yet.</li> : null}
          </ol>
        </article>
      ) : null}
    </div>
  );
}
