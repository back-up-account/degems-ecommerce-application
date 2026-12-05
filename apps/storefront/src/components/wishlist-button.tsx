'use client';

import { useState } from 'react';

export function WishlistButton({ productId }: { productId: string }) {
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);

  async function add() {
    setSaving(true);
    try {
      const response = await fetch('/api/account/wishlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add', productId }),
      });
      const result = await response.json() as { message?: string };
      setMessage(response.ok ? 'Saved to your wishlist.' : result.message ?? 'Could not save this item.');
    } catch {
      setMessage('Could not reach the server.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div>
      <button type="button" disabled={saving} onClick={() => void add()} className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium disabled:opacity-60">
        {saving ? 'Saving…' : 'Add to wishlist'}
      </button>
      {message ? <p role="status" className="mt-2 text-xs text-stone-600">{message}</p> : null}
    </div>
  );
}
