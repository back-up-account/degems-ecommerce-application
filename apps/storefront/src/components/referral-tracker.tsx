'use client';

import { useEffect } from 'react';

export function ReferralTracker() {
  useEffect(() => {
    const code = new URLSearchParams(window.location.search).get('ref');
    if (!code) return;
    try {
      sessionStorage.setItem('degems.referral', code);
      void fetch('/api/referrals/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
    } catch {
      // Referral capture is optional and must never block browsing.
    }
  }, []);
  return null;
}
