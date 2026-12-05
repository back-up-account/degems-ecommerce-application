'use client';

import { useState } from 'react';

type ReturnableItem = { id: string; name: string; quantity: number };

export function ReturnRequestForm({ orderId, items }: { orderId: string; items: ReturnableItem[] }) {
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const selectedItems = Object.entries(selected).filter(([, quantity]) => quantity > 0);
    if (!selectedItems.length) {
      setMessage('Select at least one item.');
      return;
    }
    setBusy(true);
    try {
      const response = await fetch('/api/account/returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId,
          reason,
          items: selectedItems.map(([orderItemId, quantity]) => ({
            orderItemId,
            quantity,
          })),
        }),
      });
      const result = await response.json() as { message?: string };
      setMessage(response.ok ? 'Return request submitted for review.' : result.message ?? 'Return request could not be submitted.');
      if (response.ok) {
        setSelected({});
        setReason('');
      }
    } catch {
      setMessage('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <details className="mt-4 rounded-xl border border-stone-200 p-4">
      <summary className="cursor-pointer text-sm font-semibold">Request a return</summary>
      <form onSubmit={submit} className="mt-4 space-y-3">
        {items.map((item) => (
          <label key={item.id} className="flex items-center justify-between gap-3 text-sm text-stone-700">
            <span>{item.quantity} × {item.name}</span>
            <input
              aria-label={`Return quantity for ${item.name}`}
              type="number"
              min={0}
              max={item.quantity}
              value={selected[item.id] ?? 0}
              onChange={(event) => setSelected((current) => ({
                ...current,
                [item.id]: Math.min(item.quantity, Math.max(0, Number(event.target.value) || 0)),
              }))}
              className="w-20 rounded-lg border border-stone-300 px-2 py-1"
            />
          </label>
        ))}
        <label className="block text-sm font-medium">Reason
          <textarea required minLength={10} maxLength={2000} rows={3} value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1 w-full rounded-lg border border-stone-300 p-3" />
        </label>
        <button disabled={busy} className="rounded-lg bg-stone-900 px-4 py-2 text-sm text-white disabled:opacity-60">
          {busy ? 'Submitting…' : 'Submit return request'}
        </button>
        {message ? <p role="status" className="text-sm text-stone-600">{message}</p> : null}
      </form>
    </details>
  );
}
