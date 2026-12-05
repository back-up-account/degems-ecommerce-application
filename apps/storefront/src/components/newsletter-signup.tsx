'use client';

import { useState } from 'react';

export function NewsletterSignup() {
  const [email, setEmail] = useState('');
  const [consent, setConsent] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, consent }),
      });
      const result = await response.json() as { message?: string };
      setMessage(response.ok ? (result.message ?? 'Subscribed.') : (result.message ?? 'Subscription failed.'));
      if (response.ok) setEmail('');
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3" aria-label="Newsletter signup">
      <label htmlFor="newsletter-email" className="block text-sm font-semibold text-stone-900">Email address</label>
      <input id="newsletter-email" type="email" required maxLength={254} autoComplete="email" value={email}
        onChange={(event) => setEmail(event.target.value)}
        className="min-h-11 w-full rounded-xl border border-stone-300 px-3" />
      <label className="flex items-start gap-2 text-xs leading-5 text-stone-600">
        <input type="checkbox" required checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-0.5" />
        <span>I consent to DEGEMS sending me news and offers by email.</span>
      </label>
      <button type="submit" disabled={busy || !consent} className="min-h-11 rounded-xl bg-stone-900 px-4 text-sm font-semibold text-white disabled:opacity-50">
        {busy ? 'Submitting…' : 'Join newsletter'}
      </button>
      <p role="status" aria-live="polite" className="text-sm text-stone-700">{message}</p>
    </form>
  );
}
