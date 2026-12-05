'use client';

import { useEffect, useState } from 'react';

type ReturnRequest = {
  id: string;
  status: string;
  reason: string;
  decisionNote: string | null;
  createdAt: string;
  items: Array<{ orderItemId: string; quantity: number }>;
};

export function AccountReturnHistory() {
  const [requests, setRequests] = useState<ReturnRequest[]>([]);
  const [message, setMessage] = useState('');
  useEffect(() => {
    let active = true;
    async function fetchReturns() {
      try {
        const response = await fetch('/api/account/returns', { cache: 'no-store' });
        const result = await response.json() as { message?: string; returnRequests?: ReturnRequest[] };
        if (!active) return;
        if (response.ok) setRequests(result.returnRequests ?? []);
        else setMessage(result.message ?? 'Return requests could not be loaded.');
      } catch {
        if (active) setMessage('Return requests could not be loaded.');
      }
    }
    void fetchReturns();
    return () => { active = false; };
  }, []);

  if (message) return <p role="status" className="text-sm text-stone-600">{message}</p>;
  if (!requests.length) {
    return (
      <section className="mt-8 rounded-xl border border-dashed border-stone-300 bg-stone-50 p-5" aria-label="Return requests">
        <p className="text-sm text-stone-700">You have no return requests.</p>
      </section>
    );
  }
  return (
    <section className="mt-8 space-y-3" aria-labelledby="return-history-heading">
      <h2 id="return-history-heading" className="text-lg font-semibold">Return requests</h2>
      {requests.map((request) => (
        <article key={request.id} className="rounded-xl border border-stone-200 p-4">
          <div className="flex flex-wrap justify-between gap-2">
            <p className="font-medium">Request {request.id.slice(0, 8).toUpperCase()}</p>
            <p className="text-sm font-semibold text-stone-700">{request.status.toLowerCase()}</p>
          </div>
          <p className="mt-2 text-sm text-stone-600">{request.reason}</p>
          {request.decisionNote ? <p className="mt-2 text-sm text-stone-600">Decision note: {request.decisionNote}</p> : null}
          <p className="mt-2 text-xs text-stone-500">Submitted {new Date(request.createdAt).toLocaleDateString('en-NG')}</p>
        </article>
      ))}
    </section>
  );
}
