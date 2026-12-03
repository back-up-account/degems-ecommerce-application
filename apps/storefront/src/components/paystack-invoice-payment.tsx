'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

export function PaystackInvoicePayment({
  token,
  enabled,
  paymentStatus,
  attemptStatus,
  authorizationUrl,
  paymentWindowOpen,
}: {
  token: string;
  enabled: boolean;
  paymentStatus: string;
  attemptStatus: string | null;
  authorizationUrl: string | null;
  paymentWindowOpen: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [statusOverride, setStatusOverride] = useState<string | null>(null);
  const currentStatus = ['confirmed', 'reconciliation_required'].includes(paymentStatus)
    ? paymentStatus
    : statusOverride ?? paymentStatus;

  useEffect(() => {
    if (paymentStatus !== 'pending' || !attemptStatus || !paymentWindowOpen) return;
    let active = true;
    const verify = async () => {
      try {
        const response = await fetch(`/api/invoice/${encodeURIComponent(token)}/paystack/verify`, { method: 'POST' });
        const result = await response.json() as { status?: string };
        if (!active || !response.ok) return;
        if (result.status === 'confirmed' || result.status === 'reconciliation_required') {
          setStatusOverride(result.status);
          router.refresh();
        }
      } catch {
        if (active) setMessage('Payment status could not be refreshed. We will retry automatically.');
      }
    };
    const interval = window.setInterval(verify, 20_000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [attemptStatus, paymentStatus, paymentWindowOpen, router, token]);

  async function continueToPayment() {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`/api/invoice/${encodeURIComponent(token)}/paystack/initialize`, {
        method: 'POST',
      });
      const result = await response.json() as {
        message?: string;
        authorizationUrl?: string | null;
        status?: string;
      };
      if (!response.ok) {
        setMessage(result.message ?? 'Paystack checkout could not be opened.');
        return;
      }
      if (result.authorizationUrl) {
        window.location.assign(result.authorizationUrl);
        return;
      }
      setStatusOverride(result.status ?? 'pending');
      router.refresh();
    } catch {
      setMessage('Could not reach the payment service. Your payment reference has been preserved; retry from this invoice.');
    } finally {
      setBusy(false);
    }
  }

  const reconciliationRequired = currentStatus === 'reconciliation_required'
    || attemptStatus === 'reconciliation_required';
  return (
    <div className="mt-4">
      {reconciliationRequired ? (
        <p role="status" className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
          Payment received or attempted, but it needs DEGEMS reconciliation. Do not pay again; contact support with your invoice number.
        </p>
      ) : currentStatus === 'confirmed' ? (
        <p role="status" className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
          Payment verified. Your order is confirmed.
        </p>
      ) : paymentWindowOpen ? (
        <>
          <p className="text-sm leading-6 text-stone-600">
            Paystack will show the available bank-transfer instructions. DEGEMS verifies the transaction directly with Paystack before confirming your order.
          </p>
          <button
            type="button"
            disabled={!enabled || busy}
            onClick={continueToPayment}
            className="mt-4 rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? 'Opening secure checkout…' : authorizationUrl ? 'Continue to Paystack' : 'Pay securely with Paystack'}
          </button>
          {!enabled ? (
            <p className="mt-2 text-sm text-amber-800">Paystack checkout is currently unavailable. Contact DEGEMS before attempting another payment.</p>
          ) : null}
          <p role="status" aria-live="polite" className="mt-3 text-sm text-stone-600">
            {message || (attemptStatus ? 'Awaiting payment. Status is checked automatically.' : '')}
          </p>
        </>
      ) : (
        <p role="status" className="text-sm leading-6 text-stone-600">
          This payment window is closed. Any late transfer will be recorded for reconciliation and will not automatically confirm this order.
        </p>
      )}
    </div>
  );
}
