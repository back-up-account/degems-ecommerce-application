'use client';

import { useEffect, useMemo, useState } from 'react';
import { formatNairaFromKobo } from '@api/lib/utils';

type CampaignTarget = { type: 'category' | 'product' | 'variant'; id: string };
type CampaignInput = {
  name: string;
  description: string | null;
  discountType: 'PERCENTAGE' | 'AMOUNT_OFF';
  discountValue: number;
  startsAt: string;
  endsAt: string;
  targets: CampaignTarget[];
};
type CampaignForm = {
  name: string;
  description: string;
  discountType: 'PERCENTAGE' | 'AMOUNT_OFF';
  discountValue: string;
  startsAt: string;
  endsAt: string;
  targets: CampaignTarget[];
};
type CampaignRecord = {
  id: string;
  name: string;
  description: string | null;
  discountType: CampaignInput['discountType'];
  discountValue: number;
  status: 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'WITHDRAWN';
  startsAt: string;
  endsAt: string;
  targets: Array<{
    category: { id: string; name: string } | null;
    product: { id: string; name: string } | null;
    variant: { id: string; name: string; productId: string } | null;
  }>;
};
type CampaignData = {
  campaigns: CampaignRecord[];
  categories: Array<{ id: string; name: string }>;
  products: Array<{
    id: string;
    name: string;
    categoryId: string;
    price: number;
    variants: Array<{ id: string; name: string; price: number | null }>;
  }>;
};

function localDateTimeValue(value: Date) {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function newCampaignForm(): CampaignForm {
  const startsAt = new Date(Date.now() + 60 * 60 * 1000);
  const endsAt = new Date(startsAt.getTime() + 24 * 60 * 60 * 1000);
  return {
    name: '',
    description: '',
    discountType: 'PERCENTAGE' as const,
    discountValue: '',
    startsAt: localDateTimeValue(startsAt),
    endsAt: localDateTimeValue(endsAt),
    targets: [] as CampaignTarget[],
  };
}

function campaignStatus(campaign: CampaignRecord) {
  if (campaign.status !== 'PUBLISHED') return campaign.status;
  const now = Date.now();
  if (new Date(campaign.endsAt).getTime() <= now) return 'ENDED';
  if (new Date(campaign.startsAt).getTime() > now) return 'SCHEDULED';
  return 'ACTIVE';
}

function targetName(target: CampaignRecord['targets'][number]) {
  if (target.category) return `Catalogue · ${target.category.name}`;
  if (target.variant) return `Variant · ${target.variant.name}`;
  return `Product · ${target.product?.name ?? 'Unknown product'}`;
}

export function AdminCampaignManager({
  canManage,
  canPublish,
}: {
  canManage: boolean;
  canPublish: boolean;
}) {
  const [data, setData] = useState<CampaignData | null>(null);
  const [form, setForm] = useState<CampaignForm>(newCampaignForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [targetType, setTargetType] = useState<CampaignTarget['type']>('product');
  const [targetId, setTargetId] = useState('');
  const [showPreview, setShowPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch('/api/admin/promotions', { cache: 'no-store' });
        const result = await response.json() as CampaignData & { message?: string };
        if (!active) return;
        if (!response.ok || !Array.isArray(result.campaigns)
          || !Array.isArray(result.categories) || !Array.isArray(result.products)) {
          setError(result.message ?? 'Campaigns could not be loaded.');
          return;
        }
        setData(result);
      } catch {
        if (active) setError('Could not reach the server. Try again shortly.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [refreshKey]);

  const targetOptions = useMemo(() => {
    if (!data) return [];
    if (targetType === 'category') return data.categories.map((item) => ({ id: item.id, label: item.name }));
    if (targetType === 'product') return data.products.map((item) => ({ id: item.id, label: item.name }));
    return data.products.flatMap((product) => product.variants.map((variant) => ({
      id: variant.id,
      label: `${product.name} · ${variant.name}`,
    })));
  }, [data, targetType]);

  const previewPrices = useMemo(() => {
    if (!data || !form.targets.length) return [];
    const discountValue = Number(form.discountValue);
    if (!Number.isFinite(discountValue) || discountValue <= 0) return [];
    return data.products.flatMap((product) => {
      const targetsProduct = form.targets.some((target) => (
        target.type === 'category' && target.id === product.categoryId
        || target.type === 'product' && target.id === product.id
      ));
      const specificVariants = form.targets
        .filter((target) => target.type === 'variant')
        .map((target) => product.variants.find((variant) => variant.id === target.id))
        .filter((variant) => variant !== undefined);
      const candidates = targetsProduct
        ? product.variants.length
          ? product.variants.map((variant) => ({ name: `${product.name} · ${variant.name}`, price: variant.price ?? product.price }))
          : [{ name: product.name, price: product.price }]
        : specificVariants.map((variant) => ({ name: `${product.name} · ${variant.name}`, price: variant.price ?? product.price }));
      return candidates.map((candidate) => {
        const amountOff = form.discountType === 'PERCENTAGE'
          ? Math.floor((candidate.price * Math.round(discountValue * 100)) / 10_000)
          : Math.round(discountValue * 100);
        return {
          ...candidate,
          amountOff,
          nextPrice: candidate.price - amountOff,
          valid: amountOff > 0 && amountOff < candidate.price,
        };
      });
    });
  }, [data, form.discountType, form.discountValue, form.targets]);

  function resetForm() {
    setForm(newCampaignForm());
    setEditingId(null);
    setTargetId('');
    setShowPreview(false);
    setMessage('');
    setError('');
  }

  function editCampaign(campaign: CampaignRecord) {
    const targets: CampaignTarget[] = campaign.targets.map((target) => {
      if (target.category) return { type: 'category', id: target.category.id };
      if (target.variant) return { type: 'variant', id: target.variant.id };
      if (target.product) return { type: 'product', id: target.product.id };
      throw new Error('Campaign data contained an invalid target.');
    });
    setEditingId(campaign.id);
    setForm({
      name: campaign.name,
      description: campaign.description ?? '',
      discountType: campaign.discountType,
      discountValue: campaign.discountType === 'PERCENTAGE'
        ? (campaign.discountValue / 100).toString()
        : (campaign.discountValue / 100).toString(),
      startsAt: localDateTimeValue(new Date(campaign.startsAt)),
      endsAt: localDateTimeValue(new Date(campaign.endsAt)),
      targets,
    });
    setShowPreview(false);
    setMessage('');
    setError('');
  }

  async function saveCampaign(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) return;
    const value = Number(form.discountValue);
    const startsAt = new Date(form.startsAt);
    const endsAt = new Date(form.endsAt);
    const discountValue = Math.round(value * 100);
    if (!Number.isFinite(value) || value <= 0 || !Number.isSafeInteger(discountValue)
      || Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || startsAt >= endsAt) {
      setError('Enter a positive discount and a valid schedule with the end after the start.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    const payload: CampaignInput = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      discountType: form.discountType,
      discountValue,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
      targets: form.targets,
    };

    try {
      const response = await fetch('/api/admin/promotions', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingId
          ? { action: 'update', campaignId: editingId, campaign: payload }
          : payload),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setError(result.message ?? 'Campaign could not be saved.');
        return;
      }
      const successMessage = editingId ? 'Campaign changes saved.' : 'Campaign draft saved.';
      resetForm();
      setMessage(successMessage);
      setRefreshKey((current) => current + 1);
    } catch {
      setError('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(campaign: CampaignRecord, action: 'publish' | 'pause' | 'withdraw') {
    if (!canPublish || !window.confirm(
      action === 'publish'
        ? `Publish "${campaign.name}"? Prices will change for its eligible products during the scheduled period.`
        : `${action === 'pause' ? 'Pause' : 'Withdraw'} "${campaign.name}"?`,
    )) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/promotions', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, campaignId: campaign.id }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setError(result.message ?? 'Campaign status could not be changed.');
        return;
      }
      setMessage(`Campaign ${action === 'publish' ? 'published' : action === 'pause' ? 'paused' : 'withdrawn'}.`);
      setRefreshKey((current) => current + 1);
    } catch {
      setError('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  function addTarget() {
    if (!targetId || form.targets.some((target) => target.type === targetType && target.id === targetId)) return;
    setForm((current) => ({ ...current, targets: [...current.targets, { type: targetType, id: targetId }] }));
    setTargetId('');
  }

  return (
    <section className="space-y-5">
      <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Pricing operations</p>
            <h2 className="mt-1 text-2xl font-semibold text-stone-900">Promotional campaigns</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-stone-600">
              Campaign prices are calculated by the backend at catalogue, cart, quote, and order time. Overlapping published discounts are rejected.
            </p>
          </div>
          <button type="button" onClick={resetForm} className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700">
            New draft
          </button>
        </div>
        {loading ? <p role="status" className="mt-4 text-sm text-stone-600">Loading campaigns…</p> : null}
        {error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        {message ? <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p> : null}

        <div className="mt-5 space-y-3">
          {data?.campaigns.length ? data.campaigns.map((campaign) => {
            const status = campaignStatus(campaign);
            return (
              <article key={campaign.id} className="rounded-2xl border border-stone-200 p-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-semibold text-stone-900">{campaign.name}</h3>
                      <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs font-medium text-stone-700">{status}</span>
                    </div>
                    <p className="mt-1 text-sm text-stone-600">
                      {campaign.discountType === 'PERCENTAGE'
                        ? `${(campaign.discountValue / 100).toFixed(2).replace(/\.?0+$/, '')}% off`
                        : `${formatNairaFromKobo(campaign.discountValue)} off`}
                      {' · '}{new Date(campaign.startsAt).toLocaleString('en-NG')} – {new Date(campaign.endsAt).toLocaleString('en-NG')}
                    </p>
                    <p className="mt-1 text-xs text-stone-500">{campaign.targets.map(targetName).join(' · ')}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {(campaign.status === 'DRAFT' || campaign.status === 'PAUSED') ? (
                      <button type="button" onClick={() => editCampaign(campaign)} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium">
                        Edit
                      </button>
                    ) : null}
                    {canPublish && campaign.status !== 'PUBLISHED' && campaign.status !== 'WITHDRAWN' ? (
                      <button type="button" disabled={busy} onClick={() => void changeStatus(campaign, 'publish')} className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">
                        Publish
                      </button>
                    ) : null}
                    {canPublish && campaign.status === 'PUBLISHED' ? (
                      <button type="button" disabled={busy} onClick={() => void changeStatus(campaign, 'pause')} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium disabled:opacity-50">
                        Pause
                      </button>
                    ) : null}
                    {canPublish && campaign.status !== 'WITHDRAWN' ? (
                      <button type="button" disabled={busy} onClick={() => void changeStatus(campaign, 'withdraw')} className="rounded-full border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700 disabled:opacity-50">
                        Withdraw
                      </button>
                    ) : null}
                  </div>
                </div>
              </article>
            );
          }) : !loading && data ? (
            <p className="rounded-2xl bg-stone-50 p-5 text-sm text-stone-600">No campaigns yet. Create a draft to preview promotional pricing.</p>
          ) : null}
        </div>
      </div>

      <form onSubmit={saveCampaign} className="space-y-5 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">{editingId ? 'Campaign draft' : 'New campaign'}</p>
          <h2 className="mt-1 text-xl font-semibold text-stone-900">{editingId ? 'Edit campaign' : 'Create a campaign draft'}</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm font-medium text-stone-700">
            Campaign name
            <input required minLength={2} maxLength={120} value={form.name} onChange={(event) => setForm((current) => ({ ...current, name: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">
            Discount type
            <select value={form.discountType} onChange={(event) => setForm((current) => ({ ...current, discountType: event.target.value as CampaignInput['discountType'], discountValue: '' }))} className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5">
              <option value="PERCENTAGE">Percentage</option>
              <option value="AMOUNT_OFF">Fixed amount (NGN)</option>
            </select>
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">
            {form.discountType === 'PERCENTAGE' ? 'Discount percentage' : 'Amount off (NGN)'}
            <input required type="number" min="0.01" max={form.discountType === 'PERCENTAGE' ? '99.99' : undefined} step="0.01" value={form.discountValue} onChange={(event) => setForm((current) => ({ ...current, discountValue: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">
            Description
            <input maxLength={1000} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">
            Starts at
            <input required type="datetime-local" value={form.startsAt} onChange={(event) => setForm((current) => ({ ...current, startsAt: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">
            Ends at
            <input required type="datetime-local" value={form.endsAt} onChange={(event) => setForm((current) => ({ ...current, endsAt: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" />
          </label>
        </div>

        <fieldset className="space-y-3 rounded-2xl border border-stone-200 p-4">
          <legend className="px-1 text-sm font-semibold text-stone-900">Eligible targets</legend>
          <div className="flex flex-col gap-2 sm:flex-row">
            <select value={targetType} onChange={(event) => { setTargetType(event.target.value as CampaignTarget['type']); setTargetId(''); }} className="rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm">
              <option value="product">Product</option>
              <option value="variant">Variant</option>
              <option value="category">Catalogue</option>
            </select>
            <select value={targetId} onChange={(event) => setTargetId(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-stone-300 bg-white px-3 py-2.5 text-sm">
              <option value="">Choose {targetType}</option>
              {targetOptions.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
            </select>
            <button type="button" onClick={addTarget} disabled={!targetId} className="rounded-xl border border-stone-300 px-4 py-2.5 text-sm font-medium disabled:opacity-50">Add target</button>
          </div>
          {form.targets.length ? (
            <ul className="flex flex-wrap gap-2">
              {form.targets.map((target) => {
                const label = targetType === target.type
                  ? targetOptions.find((option) => option.id === target.id)?.label
                  : data?.categories.find((category) => target.type === 'category' && category.id === target.id)?.name
                    ?? data?.products.find((product) => target.type === 'product' && product.id === target.id)?.name
                    ?? data?.products.flatMap((product) => product.variants).find((variant) => target.type === 'variant' && variant.id === target.id)?.name;
                return (
                  <li key={`${target.type}:${target.id}`} className="flex items-center gap-2 rounded-full bg-stone-100 px-3 py-1.5 text-xs text-stone-700">
                    <span>{target.type} · {label ?? 'Selected item'}</span>
                    <button type="button" onClick={() => setForm((current) => ({ ...current, targets: current.targets.filter((item) => item.type !== target.type || item.id !== target.id) }))} aria-label={`Remove ${label ?? target.type} target`} className="font-semibold">×</button>
                  </li>
                );
              })}
            </ul>
          ) : <p className="text-xs text-stone-500">Choose one or more products, variants, or catalogues.</p>}
        </fieldset>

        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => setShowPreview((current) => !current)} className="rounded-full border border-stone-300 px-4 py-2.5 text-sm font-medium text-stone-700">
            {showPreview ? 'Hide preview' : 'Preview prices'}
          </button>
          <button type="submit" disabled={busy || !canManage || !form.targets.length || !Number(form.discountValue)} className="rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50">
            {busy ? 'Saving…' : editingId ? 'Save changes' : 'Save draft'}
          </button>
          {editingId ? <button type="button" onClick={resetForm} className="rounded-full border border-stone-300 px-4 py-2.5 text-sm font-medium">Cancel edit</button> : null}
        </div>
        {showPreview ? (
          <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4">
            <h3 className="font-semibold text-stone-900">Price preview</h3>
            {previewPrices.length ? (
              <div className="mt-3 max-h-72 overflow-auto">
                <table className="w-full text-left text-sm">
                  <thead><tr className="text-xs uppercase text-stone-500"><th className="py-2">Item</th><th className="py-2">Regular</th><th className="py-2">Campaign</th></tr></thead>
                  <tbody>
                    {previewPrices.map((item) => (
                      <tr key={item.name} className="border-t border-stone-200">
                        <td className="py-2 pr-3">{item.name}</td>
                        <td className="py-2 pr-3">{formatNairaFromKobo(item.price)}</td>
                        <td className={`py-2 ${item.valid ? 'text-emerald-800' : 'font-medium text-red-700'}`}>
                          {item.valid ? formatNairaFromKobo(item.nextPrice) : 'Discount must leave a positive price'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : <p className="mt-2 text-sm text-stone-600">Add a valid discount and select eligible targets to preview prices.</p>}
            <p className="mt-3 text-xs leading-5 text-stone-500">Preview is informational. The backend revalidates prices, schedules, and overlap rules before publication.</p>
          </div>
        ) : null}
      </form>
    </section>
  );
}
