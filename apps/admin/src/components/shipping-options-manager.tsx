'use client';

import { useState, type FormEvent } from 'react';
import type { AdminPickupLocation, AdminShippingSettings } from '@api/lib/admin-dashboard-types';
import { MAX_DELIVERY_DEADLINE_DAYS } from '@api/lib/delivery-deadline';

type PickupLocationDraft = {
  name: string;
  address: string;
  phone: string;
  email: string;
  instructions: string;
  openingHours: string;
  latitude: string;
  longitude: string;
};

const emptyDraft: PickupLocationDraft = {
  name: '',
  address: '',
  phone: '',
  email: '',
  instructions: '',
  openingHours: '',
  latitude: '',
  longitude: '',
};

export function ShippingOptionsManager({
  settings: initialSettings,
  pickupLocations: initialPickupLocations,
}: {
  settings: AdminShippingSettings;
  pickupLocations: AdminPickupLocation[];
}) {
  const [settings, setSettings] = useState({
    ...initialSettings,
    deliveryDeadlineDays: Math.min(initialSettings.deliveryDeadlineDays, MAX_DELIVERY_DEADLINE_DAYS),
  });
  const [pickupLocations, setPickupLocations] = useState(initialPickupLocations);
  const [thresholdNaira, setThresholdNaira] = useState(String(initialSettings.freeShippingThreshold / 100));
  const [deadlineDays, setDeadlineDays] = useState(String(
    Math.min(initialSettings.deliveryDeadlineDays, MAX_DELIVERY_DEADLINE_DAYS),
  ));
  const [draft, setDraft] = useState(emptyDraft);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function saveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/shipping-options', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'update_settings',
          freeShippingEnabled: settings.freeShippingEnabled,
          pickupStationsEnabled: settings.pickupStationsEnabled,
          freeShippingThresholdNaira: Number(thresholdNaira),
          deliveryDeadlineDays: Number(deadlineDays),
        }),
      });
      const result = await response.json() as {
        message?: string;
        settings?: AdminShippingSettings;
      };
      if (!response.ok || !result.settings) {
        setMessage(result.message ?? 'Shipping settings could not be saved.');
        return;
      }

      setSettings(result.settings);
      setThresholdNaira(String(result.settings.freeShippingThreshold / 100));
      setDeadlineDays(String(result.settings.deliveryDeadlineDays));
      setMessage('Shipping settings saved.');
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  async function savePickupLocation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    const body = {
      ...draft,
      email: draft.email,
      instructions: draft.instructions,
      latitude: draft.latitude.trim() ? Number(draft.latitude) : null,
      longitude: draft.longitude.trim() ? Number(draft.longitude) : null,
    };

    try {
      const response = await fetch('/api/admin/shipping-options', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingId
          ? { action: 'update_pickup_location', locationId: editingId, ...body }
          : body),
      });
      const result = await response.json() as { message?: string; location?: { id: string; name: string } };
      if (!response.ok || !result.location) {
        setMessage(result.message ?? 'Pickup location could not be saved.');
        return;
      }

      const savedLocation: AdminPickupLocation = {
        ...body,
        id: result.location.id,
        email: body.email || null,
        instructions: body.instructions || null,
        active: editingId
          ? pickupLocations.find((location) => location.id === editingId)?.active ?? true
          : true,
      };
      setPickupLocations((current) => editingId
        ? current.map((location) => location.id === editingId ? savedLocation : location)
        : [...current, savedLocation].sort((left, right) => left.name.localeCompare(right.name)));
      setDraft(emptyDraft);
      setEditingId(null);
      setMessage(editingId ? 'Pickup location updated.' : 'Pickup location added.');
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  async function setPickupLocationActive(location: AdminPickupLocation, active: boolean) {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/admin/shipping-options', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'set_pickup_location_status',
          locationId: location.id,
          active,
        }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setMessage(result.message ?? 'Pickup location status could not be changed.');
        return;
      }

      setPickupLocations((current) => current.map((item) => item.id === location.id ? { ...item, active } : item));
      setMessage(`${location.name} ${active ? 'enabled' : 'disabled'}.`);
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  function editPickupLocation(location: AdminPickupLocation) {
    setEditingId(location.id);
    setDraft({
      name: location.name,
      address: location.address,
      phone: location.phone,
      email: location.email ?? '',
      instructions: location.instructions ?? '',
      openingHours: location.openingHours,
      latitude: location.latitude === null ? '' : String(location.latitude),
      longitude: location.longitude === null ? '' : String(location.longitude),
    });
    setMessage('');
  }

  return (
    <section className="space-y-8 rounded-3xl border border-stone-200 bg-white p-6 shadow-sm">
      <div>
        <p className="mb-2 text-xs uppercase tracking-[0.24em] text-stone-500">Shipping rules</p>
        <h2 className="text-2xl font-semibold text-stone-900">Free delivery and pickup stations</h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-stone-600">
          Enable each behavior independently. Free door delivery applies to merchandise subtotals at or above the threshold, before shipping.
          Existing zone rates remain in effect below the threshold and whenever free delivery is disabled.
        </p>
      </div>

      <form onSubmit={saveSettings} className="grid gap-4 rounded-2xl bg-stone-50 p-4 sm:grid-cols-[minmax(0,1fr)_14rem_14rem_auto] sm:items-end">
        <div className="space-y-3">
          <label className="flex items-center gap-3 text-sm font-medium text-stone-700">
            <input
              type="checkbox"
              checked={settings.freeShippingEnabled}
              onChange={(event) => setSettings((current) => ({ ...current, freeShippingEnabled: event.target.checked }))}
              className="h-4 w-4 accent-stone-900"
            />
            Enable free delivery threshold
          </label>
          <label className="flex items-center gap-3 text-sm font-medium text-stone-700">
            <input
              type="checkbox"
              checked={settings.pickupStationsEnabled}
              onChange={(event) => setSettings((current) => ({ ...current, pickupStationsEnabled: event.target.checked }))}
              className="h-4 w-4 accent-stone-900"
            />
            Enable pickup station selection
          </label>
        </div>
        <label className="block space-y-2 text-sm font-medium text-stone-700">
          <span>Free delivery threshold (NGN)</span>
          <input
            required
            type="number"
            min="0"
            step="1"
            value={thresholdNaira}
            onChange={(event) => setThresholdNaira(event.target.value)}
            className={inputClass}
          />
        </label>
        <label className="block space-y-2 text-sm font-medium text-stone-700">
          <span>Maximum delivery commitment (days)</span>
          <input
            required
            type="number"
            min="1"
            max={MAX_DELIVERY_DEADLINE_DAYS}
            step="1"
            value={deadlineDays}
            onChange={(event) => setDeadlineDays(event.target.value)}
            className={inputClass}
          />
        </label>
        <button type="submit" disabled={busy} className={buttonClass}>
          {busy ? 'Saving…' : 'Save rules'}
        </button>
      </form>

      <div className="border-t border-stone-100 pt-6">
        <h3 className="text-lg font-semibold text-stone-900">Pickup locations</h3>
        <p className="mt-1 text-sm text-stone-600">Orders keep a snapshot of the selected station details.</p>
        <form onSubmit={savePickupLocation} className="mt-4 grid gap-4 sm:grid-cols-2">
          <TextField label="Station name" required value={draft.name} onChange={(value) => setDraft((current) => ({ ...current, name: value }))} />
          <TextField label="Phone" required value={draft.phone} onChange={(value) => setDraft((current) => ({ ...current, phone: value }))} />
          <TextField label="Address" required value={draft.address} onChange={(value) => setDraft((current) => ({ ...current, address: value }))} />
          <TextField label="Email (optional)" type="email" value={draft.email} onChange={(value) => setDraft((current) => ({ ...current, email: value }))} />
          <TextField label="Opening hours" required value={draft.openingHours} onChange={(value) => setDraft((current) => ({ ...current, openingHours: value }))} />
          <TextField label="Pickup instructions (optional)" value={draft.instructions} onChange={(value) => setDraft((current) => ({ ...current, instructions: value }))} />
          <TextField label="Latitude (optional)" type="number" value={draft.latitude} onChange={(value) => setDraft((current) => ({ ...current, latitude: value }))} />
          <TextField label="Longitude (optional)" type="number" value={draft.longitude} onChange={(value) => setDraft((current) => ({ ...current, longitude: value }))} />
          <div className="flex gap-2 sm:col-span-2">
            <button type="submit" disabled={busy} className={buttonClass}>
              {busy ? 'Saving…' : editingId ? 'Save station' : 'Add pickup station'}
            </button>
            {editingId ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => { setEditingId(null); setDraft(emptyDraft); }}
                className="rounded-full border border-stone-300 px-5 py-3 text-sm font-medium text-stone-700 disabled:opacity-60"
              >
                Cancel
              </button>
            ) : null}
          </div>
        </form>

        {pickupLocations.length > 0 ? (
          <ul className="mt-6 divide-y divide-stone-100">
            {pickupLocations.map((location) => (
              <li key={location.id} className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div className="min-w-0">
                  <p className="font-medium text-stone-900">{location.name}</p>
                  <p className="mt-1 whitespace-pre-line text-sm text-stone-600">{location.address}</p>
                  <p className="mt-1 text-sm text-stone-500">{location.phone} · {location.openingHours}</p>
                  <p className="mt-1 text-xs text-stone-500">{location.active ? 'Available at checkout' : 'Disabled'}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => editPickupLocation(location)}
                    className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 disabled:opacity-60"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void setPickupLocationActive(location, !location.active)}
                    className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700 disabled:opacity-60"
                  >
                    {location.active ? 'Disable' : 'Enable'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-5 rounded-2xl border border-dashed border-stone-300 bg-stone-50 p-4 text-sm text-stone-600">
            No pickup stations are configured. Free pickup without a station remains available.
          </p>
        )}
      </div>

      <p role="status" aria-live="polite" className="text-sm text-stone-600">{message}</p>
    </section>
  );
}

function TextField({
  label,
  value,
  onChange,
  required = false,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: string;
}) {
  return (
    <label className="block space-y-2 text-sm font-medium text-stone-700">
      <span>{label}</span>
      <input
        required={required}
        type={type}
        step={type === 'number' ? 'any' : undefined}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={inputClass}
      />
    </label>
  );
}

const inputClass = 'w-full rounded-2xl border border-stone-200 bg-white px-4 py-3 text-sm text-stone-900 outline-none focus:border-stone-900';
const buttonClass = 'rounded-full bg-stone-900 px-5 py-3 text-sm font-medium text-white hover:bg-stone-700 disabled:cursor-not-allowed disabled:opacity-60';
