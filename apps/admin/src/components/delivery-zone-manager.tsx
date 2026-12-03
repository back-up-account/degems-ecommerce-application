'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import type { AdminDeliveryZone } from '@api/lib/admin-dashboard-types';

export function DeliveryZoneManager({
  zones,
  demoMode = false,
}: {
  zones: AdminDeliveryZone[];
  demoMode?: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [deliveryFee, setDeliveryFee] = useState('');
  const [fees, setFees] = useState<Record<string, string>>({});
  const [estimates, setEstimates] = useState<Record<string, {
    enabled: boolean;
    minBusinessDays: string;
    maxBusinessDays: string;
  }>>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function createZone(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');

    try {
      const response = await fetch('/api/admin/delivery-zones', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, deliveryFee: Number(deliveryFee) }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setMessage(result.message ?? 'Delivery area could not be saved.');
        return;
      }

      setName('');
      setDeliveryFee('');
      setMessage('Delivery area saved and available at checkout.');
      router.refresh();
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  async function setZoneActive(zone: AdminDeliveryZone, active: boolean) {
    setBusy(true);
    setMessage('');

    try {
      const response = await fetch('/api/admin/delivery-zones', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'set_status', zoneId: zone.id, active }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setMessage(result.message ?? 'Delivery area status could not be changed.');
        return;
      }

      setMessage(`${zone.name} ${active ? 'enabled' : 'disabled'}.`);
      router.refresh();
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  async function deleteZone(zone: AdminDeliveryZone) {
    if (!demoMode) return;
    if (!window.confirm(`Permanently delete demo delivery area "${zone.name}"? This cannot be undone.`)) return;
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/delivery-zones', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ zoneId: zone.id }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setMessage(result.message ?? 'Delivery area could not be deleted.');
        return;
      }
      setMessage(`${zone.name} deleted from the demo environment.`);
      router.refresh();
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  async function updateZoneFee(zone: AdminDeliveryZone) {
    setBusy(true);
    setMessage('');

    try {
      const response = await fetch('/api/admin/delivery-zones', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_fee',
          zoneId: zone.id,
          deliveryFee: Number(fees[zone.id] ?? zone.deliveryFee / 100),
        }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setMessage(result.message ?? 'Delivery fee could not be updated.');
        return;
      }

      setMessage(`${zone.name} delivery fee updated.`);
      router.refresh();
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  async function updateZoneEstimate(zone: AdminDeliveryZone) {
    const estimate = estimates[zone.id] ?? {
      enabled: zone.estimatedDeliveryEnabled,
      minBusinessDays: String(zone.estimatedDeliveryMinBusinessDays),
      maxBusinessDays: String(zone.estimatedDeliveryMaxBusinessDays),
    };
    const minBusinessDays = Number(estimate.minBusinessDays);
    const maxBusinessDays = Number(estimate.maxBusinessDays);
    if (!Number.isInteger(minBusinessDays) || !Number.isInteger(maxBusinessDays)
      || minBusinessDays < 1 || maxBusinessDays < minBusinessDays || maxBusinessDays > 30) {
      setMessage('Enter a valid delivery window between 1 and 30 business days.');
      return;
    }

    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/delivery-zones', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_estimate',
          zoneId: zone.id,
          estimatedDeliveryEnabled: estimate.enabled,
          estimatedDeliveryMinBusinessDays: minBusinessDays,
          estimatedDeliveryMaxBusinessDays: maxBusinessDays,
        }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setMessage(result.message ?? 'Delivery estimate could not be updated.');
        return;
      }

      setMessage(`${zone.name} delivery estimate updated.`);
      router.refresh();
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
      <div className="mb-6">
        <p className="mb-2 text-xs uppercase tracking-[0.24em] text-stone-500">Logistics</p>
        <h2 className="text-2xl font-semibold text-stone-900">Delivery areas and rates</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
          Configure areas, fees, and validated delivery windows. Fees and enabled estimates are recalculated on the server and snapshotted with each order.
        </p>
      </div>

      <form onSubmit={createZone} className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end">
        <label className="block space-y-2 text-sm font-medium text-stone-700">
          <span>Delivery area name</span>
          <input
            required
            minLength={2}
            maxLength={100}
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={inputClass}
            autoComplete="off"
          />
        </label>
        <label className="block space-y-2 text-sm font-medium text-stone-700">
          <span>Delivery fee (NGN)</span>
          <input
            required
            type="number"
            min="0"
            step="1"
            value={deliveryFee}
            onChange={(event) => setDeliveryFee(event.target.value)}
            className={inputClass}
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? 'Saving…' : 'Add area'}
        </button>
      </form>

      {zones.length === 0 ? (
        <p className="mt-6 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-5 text-sm text-stone-600">
          No delivery areas are configured. Customers can still choose free pickup.
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-stone-100">
          {zones.map((zone) => {
            const enteredFee = fees[zone.id];
            const feeNaira = Number(enteredFee ?? zone.deliveryFee / 100);
            const feeValid = enteredFee === undefined
              || (enteredFee.trim().length > 0 && Number.isInteger(feeNaira) && feeNaira >= 0);

            return (
              <li key={zone.id} className="space-y-4 py-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                  <p className="font-medium text-stone-900">{zone.name}</p>
                  <p className="mt-1 text-sm text-stone-600">{zone.active ? 'Available at checkout' : 'Disabled'}</p>
                  </div>
                  <div className="flex flex-wrap items-end gap-2">
                    <label className="block space-y-1 text-xs font-medium text-stone-600">
                      <span>Fee (NGN)</span>
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={enteredFee ?? zone.deliveryFee / 100}
                        onChange={(event) => setFees((current) => ({ ...current, [zone.id]: event.target.value }))}
                        className="w-32 rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-900"
                      />
                    </label>
                    <button
                      type="button"
                      disabled={busy || !feeValid || feeNaira === zone.deliveryFee / 100}
                      onClick={() => updateZoneFee(zone)}
                      className="rounded-full border border-stone-300 px-3 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Save fee
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setZoneActive(zone, !zone.active)}
                      className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {zone.active
                        ? demoMode ? 'Withdraw / disable' : 'Disable area'
                        : 'Enable area'}
                    </button>
                    {demoMode ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void deleteZone(zone)}
                        className="rounded-full border border-red-300 px-4 py-2 text-sm font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        Delete
                      </button>
                    ) : null}
                  </div>
                </div>
                <div className="grid gap-3 rounded-2xl bg-stone-50 p-4 sm:grid-cols-[minmax(0,1fr)_8rem_8rem_auto] sm:items-end">
                  {(() => {
                    const estimate = estimates[zone.id];
                    const enabled = estimate?.enabled ?? zone.estimatedDeliveryEnabled;
                    const minDays = estimate?.minBusinessDays ?? String(zone.estimatedDeliveryMinBusinessDays);
                    const maxDays = estimate?.maxBusinessDays ?? String(zone.estimatedDeliveryMaxBusinessDays);
                    const minValue = Number(minDays);
                    const maxValue = Number(maxDays);
                    const valid = Number.isInteger(minValue) && Number.isInteger(maxValue)
                      && minValue >= 1 && maxValue >= minValue && maxValue <= 30;

                    return (
                      <>
                        <label className="flex items-center gap-3 text-sm font-medium text-stone-700">
                          <input
                            type="checkbox"
                            checked={enabled}
                            onChange={(event) => setEstimates((current) => ({
                              ...current,
                              [zone.id]: { enabled: event.target.checked, minBusinessDays: minDays, maxBusinessDays: maxDays },
                            }))}
                            className="h-4 w-4 accent-stone-900"
                          />
                          Show estimate at checkout
                        </label>
                        <label className="block space-y-1 text-xs font-medium text-stone-600">
                          <span>Minimum business days</span>
                          <input
                            type="number"
                            min="1"
                            max="30"
                            step="1"
                            value={minDays}
                            onChange={(event) => setEstimates((current) => ({
                              ...current,
                              [zone.id]: { enabled, minBusinessDays: event.target.value, maxBusinessDays: maxDays },
                            }))}
                            className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-900"
                          />
                        </label>
                        <label className="block space-y-1 text-xs font-medium text-stone-600">
                          <span>Maximum business days</span>
                          <input
                            type="number"
                            min="1"
                            max="30"
                            step="1"
                            value={maxDays}
                            onChange={(event) => setEstimates((current) => ({
                              ...current,
                              [zone.id]: { enabled, minBusinessDays: minDays, maxBusinessDays: event.target.value },
                            }))}
                            className="w-full rounded-xl border border-stone-200 px-3 py-2 text-sm text-stone-900 outline-none focus:border-stone-900"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busy || !valid || (
                            enabled === zone.estimatedDeliveryEnabled
                            && minValue === zone.estimatedDeliveryMinBusinessDays
                            && maxValue === zone.estimatedDeliveryMaxBusinessDays
                          )}
                          onClick={() => updateZoneEstimate(zone)}
                          className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Save estimate
                        </button>
                      </>
                    );
                  })()}
                  <p className="text-xs leading-5 text-stone-500 sm:col-span-4">
                    Estimate is shown as business days after payment confirmation. Configure it only where operations can meet it; weekends and Nigerian public holidays may affect arrival.
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p role="status" aria-live="polite" className="mt-4 text-sm text-stone-600">{message}</p>
    </section>
  );
}

const inputClass = 'w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-900 outline-none focus:border-stone-900';
