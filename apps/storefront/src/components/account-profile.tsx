'use client';

import { useEffect, useState } from 'react';

type Address = {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  address: string;
  city: string;
  region: string;
  isDefaultShipping: boolean;
  isDefaultBilling: boolean;
};

const blankAddress = {
  label: 'Home',
  recipient: '',
  phone: '',
  address: '',
  city: '',
  region: '',
  isDefaultShipping: false,
  isDefaultBilling: false,
};

export function AccountProfile() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [form, setForm] = useState(blankAddress);
  const [message, setMessage] = useState('Loading account details…');

  async function load() {
    try {
      const [profileResponse, addressResponse] = await Promise.all([
        fetch('/api/account/profile', { cache: 'no-store' }),
        fetch('/api/account/addresses', { cache: 'no-store' }),
      ]);
      const [profileResult, addressResult] = await Promise.all([profileResponse.json(), addressResponse.json()]);
      if (!profileResponse.ok || !addressResponse.ok) {
        setMessage(profileResult.message ?? addressResult.message ?? 'Account details could not be loaded.');
        return;
      }
      setName(profileResult.profile.name ?? '');
      setEmail(profileResult.profile.email);
      setAddresses(addressResult.addresses);
      setMessage('');
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    }
  }

  useEffect(() => {
    let active = true;
    async function fetchInitialProfile() {
      try {
        const [profileResponse, addressResponse] = await Promise.all([
          fetch('/api/account/profile', { cache: 'no-store' }),
          fetch('/api/account/addresses', { cache: 'no-store' }),
        ]);
        const [profileResult, addressResult] = await Promise.all([profileResponse.json(), addressResponse.json()]);
        if (!active) return;
        if (!profileResponse.ok || !addressResponse.ok) {
          setMessage(profileResult.message ?? addressResult.message ?? 'Account details could not be loaded.');
          return;
        }
        setName(profileResult.profile.name ?? '');
        setEmail(profileResult.profile.email);
        setAddresses(addressResult.addresses);
        setMessage('');
      } catch {
        if (active) setMessage('Could not reach the server. Try again shortly.');
      }
    }
    void fetchInitialProfile();
    return () => { active = false; };
  }, []);

  async function saveProfile(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response = await fetch('/api/account/profile', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name }),
    });
    const result = await response.json();
    setMessage(response.ok ? 'Profile updated.' : result.message ?? 'Profile could not be updated.');
  }

  async function addAddress(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const response = await fetch('/api/account/addresses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(form),
    });
    const result = await response.json();
    if (!response.ok) {
      setMessage(result.message ?? 'Address could not be saved.');
      return;
    }
    setForm(blankAddress);
    setMessage('Address saved.');
    await load();
  }

  async function makeDefault(address: Address, type: 'shipping' | 'billing') {
    const response = await fetch('/api/account/addresses', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: address.id,
        address: {
          ...address,
          isDefaultShipping: type === 'shipping' || address.isDefaultShipping,
          isDefaultBilling: type === 'billing' || address.isDefaultBilling,
        },
      }),
    });
    const result = await response.json();
    setMessage(response.ok ? `Default ${type} address updated.` : result.message ?? 'Address could not be updated.');
    if (response.ok) await load();
  }

  async function removeAddress(id: string) {
    const response = await fetch(`/api/account/addresses?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
    const result = await response.json();
    setMessage(response.ok ? 'Address removed.' : result.message ?? 'Address could not be removed.');
    if (response.ok) await load();
  }

  return (
    <div className="space-y-8">
      {message ? <p role="status" className="rounded-xl bg-stone-50 p-3 text-sm text-stone-700">{message}</p> : null}
      <form onSubmit={saveProfile} className="space-y-4">
        <h2 className="text-lg font-semibold">Personal details</h2>
        <label className="block text-sm font-medium">Name
          <input required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} className={inputClass} />
        </label>
        <label className="block text-sm font-medium">Email
          <input readOnly value={email} className={`${inputClass} bg-stone-100`} />
        </label>
        <button className={buttonClass}>Save profile</button>
      </form>

      <section className="space-y-4 border-t border-stone-200 pt-6">
        <h2 className="text-lg font-semibold">Saved addresses</h2>
        {addresses.map((address) => (
          <article key={address.id} className="rounded-xl border border-stone-200 p-4">
            <div className="flex flex-wrap justify-between gap-3">
              <div>
                <p className="font-semibold">{address.label} · {address.recipient}</p>
                <p className="mt-1 text-sm text-stone-600">{address.address}, {address.city}, {address.region} · {address.phone}</p>
                <p className="mt-1 text-xs text-stone-500">
                  {address.isDefaultShipping ? 'Default shipping' : ''}{address.isDefaultShipping && address.isDefaultBilling ? ' · ' : ''}
                  {address.isDefaultBilling ? 'Default billing' : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-start gap-3 text-sm">
                {!address.isDefaultShipping ? <button type="button" onClick={() => void makeDefault(address, 'shipping')} className="underline">Set shipping default</button> : null}
                {!address.isDefaultBilling ? <button type="button" onClick={() => void makeDefault(address, 'billing')} className="underline">Set billing default</button> : null}
                <button type="button" onClick={() => void removeAddress(address.id)} className="text-red-700 underline">Remove</button>
              </div>
            </div>
          </article>
        ))}
        {addresses.length === 0 ? <p className="text-sm text-stone-600">No addresses saved yet.</p> : null}
      </section>

      <form onSubmit={addAddress} className="grid gap-4 border-t border-stone-200 pt-6 sm:grid-cols-2">
        <h2 className="text-lg font-semibold sm:col-span-2">Add an address</h2>
        {([
          ['label', 'Label'], ['recipient', 'Recipient'], ['phone', 'Phone'],
          ['address', 'Street address'], ['city', 'City'], ['region', 'State or region'],
        ] as const).map(([field, label]) => (
          <label key={field} className={`block text-sm font-medium ${field === 'address' ? 'sm:col-span-2' : ''}`}>
            {label}
            <input
              required
              value={form[field]}
              onChange={(event) => setForm((current) => ({ ...current, [field]: event.target.value }))}
              className={inputClass}
            />
          </label>
        ))}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isDefaultShipping} onChange={(event) => setForm((current) => ({ ...current, isDefaultShipping: event.target.checked }))} />Default shipping address</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isDefaultBilling} onChange={(event) => setForm((current) => ({ ...current, isDefaultBilling: event.target.checked }))} />Default billing address</label>
        <button className={`${buttonClass} sm:col-span-2`}>Save address</button>
      </form>
    </div>
  );
}

const inputClass = 'mt-2 min-h-11 w-full rounded-xl border border-stone-300 px-3 text-stone-900';
const buttonClass = 'min-h-11 rounded-xl bg-degems-brand px-4 font-semibold text-white';
