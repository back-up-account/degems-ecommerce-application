'use client';

import Image from 'next/image';
import { useEffect, useState } from 'react';

type BannerType = 'GREETING' | 'FESTIVE' | 'PROMOTION' | 'NEW_PRODUCT' | 'ANNOUNCEMENT';
type BannerPlacement = 'HOME_HERO' | 'HOME_ANNOUNCEMENT' | 'CATALOG_TOP';
type BannerStatus = 'DRAFT' | 'PUBLISHED' | 'PAUSED' | 'WITHDRAWN';
type BannerForm = {
  headline: string;
  description: string;
  type: BannerType;
  imageUrl: string;
  backgroundColor: string;
  ctaLabel: string;
  ctaUrl: string;
  placement: BannerPlacement;
  displayOrder: string;
  startsAt: string;
  endsAt: string;
};
type BannerRecord = Omit<BannerForm, 'displayOrder'> & {
  id: string;
  displayOrder: number;
  status: BannerStatus;
};

function localDateTimeValue(value: Date) {
  return new Date(value.getTime() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function newBannerForm(): BannerForm {
  const startsAt = new Date(Date.now() + 60 * 60 * 1000);
  const endsAt = new Date(startsAt.getTime() + 24 * 60 * 60 * 1000);
  return {
    headline: '',
    description: '',
    type: 'ANNOUNCEMENT',
    imageUrl: '',
    backgroundColor: '#f5f5f4',
    ctaLabel: '',
    ctaUrl: '',
    placement: 'HOME_ANNOUNCEMENT',
    displayOrder: '0',
    startsAt: localDateTimeValue(startsAt),
    endsAt: localDateTimeValue(endsAt),
  };
}

function bannerStatus(banner: BannerRecord) {
  if (banner.status !== 'PUBLISHED') return banner.status;
  const now = Date.now();
  if (new Date(banner.endsAt).getTime() <= now) return 'EXPIRED';
  return new Date(banner.startsAt).getTime() > now ? 'SCHEDULED' : 'PUBLISHED';
}

export function AdminBannerManager({
  canManage,
  canPublish,
}: {
  canManage: boolean;
  canPublish: boolean;
}) {
  const [banners, setBanners] = useState<BannerRecord[]>([]);
  const [form, setForm] = useState(newBannerForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const response = await fetch('/api/admin/banners', { cache: 'no-store' });
        const result = await response.json() as { banners?: BannerRecord[]; message?: string };
        if (!active) return;
        if (!response.ok || !Array.isArray(result.banners)) {
          setError(result.message ?? 'Banners could not be loaded.');
          return;
        }
        setBanners(result.banners);
      } catch {
        if (active) setError('Could not reach the server. Try again shortly.');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => { active = false; };
  }, [refreshKey]);

  function resetForm() {
    setForm(newBannerForm());
    setEditingId(null);
    setPreview(false);
    setMessage('');
    setError('');
  }

  function editBanner(banner: BannerRecord) {
    setEditingId(banner.id);
    setForm({
      headline: banner.headline,
      description: banner.description ?? '',
      type: banner.type,
      imageUrl: banner.imageUrl ?? '',
      backgroundColor: banner.backgroundColor ?? '#f5f5f4',
      ctaLabel: banner.ctaLabel ?? '',
      ctaUrl: banner.ctaUrl ?? '',
      placement: banner.placement,
      displayOrder: String(banner.displayOrder),
      startsAt: localDateTimeValue(new Date(banner.startsAt)),
      endsAt: localDateTimeValue(new Date(banner.endsAt)),
    });
    setPreview(false);
    setMessage('');
    setError('');
  }

  async function uploadImage(file: File) {
    setUploading(true);
    setError('');
    setMessage('');
    try {
      const uploadData = new FormData();
      uploadData.append('file', file);
      const response = await fetch('/api/admin/products/images', { method: 'POST', body: uploadData });
      const result = await response.json() as { secureUrl?: string; message?: string };
      if (!response.ok || typeof result.secureUrl !== 'string') {
        setError(result.message ?? 'The image could not be uploaded.');
        return;
      }
      setForm((current) => ({ ...current, imageUrl: result.secureUrl! }));
      setMessage('Image uploaded. Save the banner draft to keep this image URL.');
    } catch {
      setError('Could not reach the image service. Try again shortly.');
    } finally {
      setUploading(false);
    }
  }

  async function saveBanner(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canManage) return;
    const startsAt = new Date(form.startsAt);
    const endsAt = new Date(form.endsAt);
    const displayOrder = Number(form.displayOrder);
    if (Number.isNaN(startsAt.getTime()) || Number.isNaN(endsAt.getTime()) || startsAt >= endsAt
      || !Number.isSafeInteger(displayOrder) || displayOrder < 0 || displayOrder > 10_000) {
      setError('Enter a valid schedule and non-negative display order.');
      return;
    }
    setBusy(true);
    setError('');
    setMessage('');
    const payload = {
      ...form,
      description: form.description.trim() || null,
      imageUrl: form.imageUrl.trim() || null,
      backgroundColor: form.backgroundColor || null,
      ctaLabel: form.ctaLabel.trim() || null,
      ctaUrl: form.ctaUrl.trim() || null,
      displayOrder,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    };
    try {
      const response = await fetch('/api/admin/banners', {
        method: editingId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingId
          ? { action: 'update', bannerId: editingId, banner: payload }
          : payload),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setError(result.message ?? 'Banner could not be saved.');
        return;
      }
      const successMessage = editingId ? 'Banner changes saved.' : 'Banner draft saved; it is not visible to customers.';
      resetForm();
      setMessage(successMessage);
      setRefreshKey((current) => current + 1);
    } catch {
      setError('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(banner: BannerRecord, action: 'publish' | 'pause' | 'withdraw') {
    if (!canPublish || !window.confirm(
      action === 'publish'
        ? `Publish "${banner.headline}"? It will display in the selected placement during its schedule.`
        : `${action === 'pause' ? 'Pause' : 'Withdraw'} "${banner.headline}"?`,
    )) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const response = await fetch('/api/admin/banners', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, bannerId: banner.id }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) {
        setError(result.message ?? 'Banner status could not be changed.');
        return;
      }
      setMessage(`Banner ${action === 'publish' ? 'published' : action === 'pause' ? 'paused' : 'withdrawn'}.`);
      setRefreshKey((current) => current + 1);
    } catch {
      setError('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      <div className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">Storefront content</p>
            <h2 className="mt-1 text-2xl font-semibold text-stone-900">Banners & announcements</h2>
            <p className="mt-2 max-w-3xl text-sm leading-6 text-stone-600">Drafts stay private. Published content is displayed only in its selected storefront placement and schedule.</p>
          </div>
          <button type="button" onClick={resetForm} className="rounded-full border border-stone-300 px-4 py-2 text-sm font-medium">New draft</button>
        </div>
        {loading ? <p role="status" className="mt-4 text-sm text-stone-600">Loading banners…</p> : null}
        {error ? <p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        {message ? <p role="status" className="mt-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{message}</p> : null}
        <div className="mt-5 space-y-3">
          {banners.map((banner) => (
            <article key={banner.id} className="flex flex-col gap-3 rounded-2xl border border-stone-200 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-semibold text-stone-900">{banner.headline}</h3>
                  <span className="rounded-full bg-stone-100 px-2.5 py-1 text-xs text-stone-700">{bannerStatus(banner)}</span>
                </div>
                <p className="mt-1 text-sm text-stone-600">{banner.type.replaceAll('_', ' ')} · {banner.placement.replaceAll('_', ' ')}</p>
                <p className="mt-1 text-xs text-stone-500">{new Date(banner.startsAt).toLocaleString('en-NG')} – {new Date(banner.endsAt).toLocaleString('en-NG')} · Order {banner.displayOrder}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(banner.status === 'DRAFT' || banner.status === 'PAUSED') ? (
                  <button type="button" onClick={() => editBanner(banner)} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium">Edit</button>
                ) : null}
                {canPublish && banner.status !== 'PUBLISHED' && banner.status !== 'WITHDRAWN' ? (
                  <button type="button" disabled={busy} onClick={() => void changeStatus(banner, 'publish')} className="rounded-full bg-stone-900 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50">Publish</button>
                ) : null}
                {canPublish && banner.status === 'PUBLISHED' ? (
                  <button type="button" disabled={busy} onClick={() => void changeStatus(banner, 'pause')} className="rounded-full border border-stone-300 px-3 py-1.5 text-xs font-medium">Pause</button>
                ) : null}
                {canPublish && banner.status !== 'WITHDRAWN' ? (
                  <button type="button" disabled={busy} onClick={() => void changeStatus(banner, 'withdraw')} className="rounded-full border border-red-200 px-3 py-1.5 text-xs font-medium text-red-700">Withdraw</button>
                ) : null}
              </div>
            </article>
          ))}
          {!loading && banners.length === 0 ? <p className="rounded-2xl bg-stone-50 p-5 text-sm text-stone-600">No banners created yet.</p> : null}
        </div>
      </div>

      <form onSubmit={saveBanner} className="space-y-5 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-stone-500">{editingId ? 'Banner draft' : 'New banner'}</p>
          <h2 className="mt-1 text-xl font-semibold text-stone-900">{editingId ? 'Edit banner' : 'Create a banner draft'}</h2>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="space-y-1.5 text-sm font-medium text-stone-700">Headline
            <input required minLength={2} maxLength={120} value={form.headline} onChange={(event) => setForm((current) => ({ ...current, headline: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">Announcement type
            <select value={form.type} onChange={(event) => setForm((current) => ({ ...current, type: event.target.value as BannerType }))} className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5">
              <option value="GREETING">Special-day greeting</option>
              <option value="FESTIVE">Holiday or festive</option>
              <option value="PROMOTION">Promotion or flash sale</option>
              <option value="NEW_PRODUCT">New product</option>
              <option value="ANNOUNCEMENT">General announcement</option>
            </select>
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700 sm:col-span-2">Description
            <textarea maxLength={500} rows={3} value={form.description} onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">Image URL
            <input type="url" value={form.imageUrl} onChange={(event) => setForm((current) => ({ ...current, imageUrl: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" placeholder="Optional HTTPS image URL" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">Upload image
            <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" disabled={uploading} onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void uploadImage(file);
              event.target.value = '';
            }} className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm file:mr-3 file:rounded-full file:border-0 file:bg-stone-100 file:px-3 file:py-1.5" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">Background color
            <span className="flex gap-2">
              <input type="color" value={form.backgroundColor || '#ffffff'} onChange={(event) => setForm((current) => ({ ...current, backgroundColor: event.target.value }))} className="h-11 w-14 rounded-lg border border-stone-300 bg-white p-1" />
              <input value={form.backgroundColor} onChange={(event) => setForm((current) => ({ ...current, backgroundColor: event.target.value }))} className="min-w-0 flex-1 rounded-xl border border-stone-300 px-3 py-2.5" />
            </span>
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">Placement
            <select value={form.placement} onChange={(event) => setForm((current) => ({ ...current, placement: event.target.value as BannerPlacement }))} className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2.5">
              <option value="HOME_HERO">Homepage hero</option>
              <option value="HOME_ANNOUNCEMENT">Homepage announcement</option>
              <option value="CATALOG_TOP">Product catalogue top</option>
            </select>
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">Display order
            <input type="number" min="0" max="10000" step="1" value={form.displayOrder} onChange={(event) => setForm((current) => ({ ...current, displayOrder: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">CTA label
            <input maxLength={40} value={form.ctaLabel} onChange={(event) => setForm((current) => ({ ...current, ctaLabel: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" placeholder="Optional" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">CTA URL
            <input value={form.ctaUrl} onChange={(event) => setForm((current) => ({ ...current, ctaUrl: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" placeholder="/products or HTTPS URL" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">Starts at
            <input required type="datetime-local" value={form.startsAt} onChange={(event) => setForm((current) => ({ ...current, startsAt: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" />
          </label>
          <label className="space-y-1.5 text-sm font-medium text-stone-700">Expires at
            <input required type="datetime-local" value={form.endsAt} onChange={(event) => setForm((current) => ({ ...current, endsAt: event.target.value }))} className="w-full rounded-xl border border-stone-300 px-3 py-2.5" />
          </label>
        </div>

        <div className="flex flex-wrap gap-3">
          <button type="button" onClick={() => setPreview((current) => !current)} className="rounded-full border border-stone-300 px-4 py-2.5 text-sm font-medium">{preview ? 'Hide preview' : 'Preview banner'}</button>
          <button type="submit" disabled={busy || uploading || !canManage} className="rounded-full bg-stone-900 px-5 py-2.5 text-sm font-medium text-white disabled:opacity-50">{busy ? 'Saving…' : editingId ? 'Save changes' : 'Save draft'}</button>
          {editingId ? <button type="button" onClick={resetForm} className="rounded-full border border-stone-300 px-4 py-2.5 text-sm font-medium">Cancel edit</button> : null}
        </div>
        {preview ? (
          <div className="rounded-2xl border border-stone-200 p-3" style={{ backgroundColor: /^#[0-9a-fA-F]{6}$/.test(form.backgroundColor) ? form.backgroundColor : '#f5f5f4' }}>
            <p className="mb-2 text-xs font-medium text-stone-600">Preview · {form.placement.replaceAll('_', ' ')}</p>
            <article className="relative overflow-hidden rounded-xl border border-black/10 p-5 text-stone-900">
              {form.imageUrl ? <Image src={form.imageUrl} alt="" width={1000} height={400} unoptimized className="absolute inset-0 h-full w-full object-cover opacity-20" /> : null}
              <div className="relative">
                <p className="text-xs font-semibold uppercase tracking-[0.16em]">{form.type.replaceAll('_', ' ')}</p>
                <h3 className="mt-2 text-2xl font-semibold">{form.headline || 'Your headline'}</h3>
                {form.description ? <p className="mt-2 max-w-2xl text-sm">{form.description}</p> : null}
                {form.ctaLabel ? <span className="mt-4 inline-flex rounded-full bg-stone-900 px-4 py-2 text-sm font-medium text-white">{form.ctaLabel}</span> : null}
              </div>
            </article>
          </div>
        ) : null}
        {uploading ? <p role="status" className="text-sm text-stone-600">Uploading image…</p> : null}
      </form>
    </section>
  );
}
