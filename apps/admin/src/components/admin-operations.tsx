'use client';

import { useEffect, useState } from 'react';
import { formatNairaFromKobo } from '@api/lib/utils';

type ReturnRecord = { id: string; status: string; reason: string; createdAt: string; customer: { name: string | null; email: string } | null; order: { id: string; status: string; total: number } };
type ReviewRecord = { id: string; rating: number; title: string | null; body: string; createdAt: string; product: { name: string; slug: string }; user: { name: string | null; email: string } };
type CouponRecord = { id: string; code: string; discountType: string; discountValue: number; usageCount: number; usageLimit: number | null; startsAt: string; endsAt: string; active: boolean };

export function AdminOperations() {
  const [returns, setReturns] = useState<ReturnRecord[]>([]);
  const [reviews, setReviews] = useState<ReviewRecord[]>([]);
  const [coupons, setCoupons] = useState<CouponRecord[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [couponBusy, setCouponBusy] = useState(false);
  const [couponDraft, setCouponDraft] = useState({
    code: '',
    discountType: 'PERCENTAGE',
    discountValue: '10',
    startsAt: new Date().toISOString().slice(0, 16),
    endsAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16),
  });

  useEffect(() => {
    let active = true;
    Promise.all([
      fetch('/api/admin/returns', { cache: 'no-store' }).then(async (r) => ({ r, d: await r.json() as { returnRequests?: ReturnRecord[] } })),
      fetch('/api/admin/reviews', { cache: 'no-store' }).then(async (r) => ({ r, d: await r.json() as { reviews?: ReviewRecord[] } })),
      fetch('/api/admin/coupons', { cache: 'no-store' }).then(async (r) => ({ r, d: await r.json() as { coupons?: CouponRecord[] } })),
    ]).then(([a, b, c]) => {
      if (!active) return;
      setReturns(a.r.ok ? a.d.returnRequests ?? [] : []);
      setReviews(b.r.ok ? b.d.reviews ?? [] : []);
      setCoupons(c.r.ok ? c.d.coupons ?? [] : []);
    }).catch(() => active && setMessage('One or more operation queues could not be loaded.'));
    return () => { active = false; };
  }, [refresh]);

  async function patch(path: string, body: object, success: string) {
    setBusy(success);
    setMessage('');
    try {
      const response = await fetch(path, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message ?? 'Update failed.');
      setMessage(success);
      setRefresh((value) => value + 1);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Update failed.');
    } finally {
      setBusy('');
    }
  }

  async function createCoupon(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCouponBusy(true);
    setMessage('');
    try {
      const discountType = couponDraft.discountType as 'PERCENTAGE' | 'AMOUNT_OFF' | 'FREE_SHIPPING';
      const response = await fetch('/api/admin/coupons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: couponDraft.code,
          discountType,
          discountValue: discountType === 'PERCENTAGE'
            ? Math.round(Number(couponDraft.discountValue) * 100)
            : discountType === 'FREE_SHIPPING'
              ? 0
              : Number(couponDraft.discountValue) * 100,
          minimumSubtotal: 0,
          maximumDiscount: null,
          usageLimit: null,
          perCustomerLimit: null,
          startsAt: new Date(couponDraft.startsAt).toISOString(),
          endsAt: new Date(couponDraft.endsAt).toISOString(),
        }),
      });
      const result = await response.json() as { message?: string };
      if (!response.ok) throw new Error(result.message ?? 'Coupon could not be created.');
      setMessage(`Coupon ${couponDraft.code.trim().toUpperCase()} created.`);
      setCouponDraft((current) => ({ ...current, code: '' }));
      setRefresh((value) => value + 1);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Coupon could not be created.');
    } finally {
      setCouponBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {message ? <p role="status" aria-live="polite" className="rounded-2xl border border-stone-200 bg-white p-4 text-sm text-stone-700">{message}</p> : null}
      <section className="rounded-3xl border border-stone-200 bg-white p-5 sm:p-6">
        <h2 className="text-xl font-semibold text-stone-900">Returns queue</h2>
        {returns.filter((item) => item.status === 'PENDING').length === 0 ? <p className="mt-4 text-sm text-stone-600">No pending returns.</p> : (
          <div className="mt-4 space-y-3">
            {returns.filter((item) => item.status === 'PENDING').map((item) => (
              <article key={item.id} className="rounded-2xl border border-stone-200 p-4">
                <p className="font-medium text-stone-900">{item.customer?.name ?? item.customer?.email ?? 'Customer'} · Order {item.order.id.slice(0, 8).toUpperCase()}</p>
                <p className="mt-1 text-sm text-stone-600">{item.reason}</p>
                <div className="mt-3 flex gap-2">
                  <button disabled={busy !== ''} onClick={() => void patch('/api/admin/returns', { returnRequestId: item.id, decision: 'APPROVE' }, 'Return approved.')} className="min-h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50">Approve</button>
                  <button disabled={busy !== ''} onClick={() => void patch('/api/admin/returns', { returnRequestId: item.id, decision: 'REJECT' }, 'Return rejected.')} className="min-h-10 rounded-xl border border-stone-300 px-4 text-sm font-semibold text-stone-800 disabled:opacity-50">Reject</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      <section className="rounded-3xl border border-stone-200 bg-white p-5 sm:p-6">
        <h2 className="text-xl font-semibold text-stone-900">Review moderation</h2>
        {reviews.length === 0 ? <p className="mt-4 text-sm text-stone-600">No reviews awaiting moderation.</p> : (
          <div className="mt-4 space-y-3">
            {reviews.map((item) => (
              <article key={item.id} className="rounded-2xl border border-stone-200 p-4">
                <p className="font-medium text-stone-900">{item.product.name} · {item.rating}/5</p>
                {item.title ? <p className="mt-1 text-sm font-semibold text-stone-800">{item.title}</p> : null}
                <p className="mt-1 text-sm text-stone-600">{item.body}</p>
                <div className="mt-3 flex gap-2">
                  <button disabled={busy !== ''} onClick={() => void patch('/api/admin/reviews', { reviewId: item.id, approved: true }, 'Review approved.')} className="min-h-10 rounded-xl bg-emerald-700 px-4 text-sm font-semibold text-white disabled:opacity-50">Approve</button>
                  <button disabled={busy !== ''} onClick={() => void patch('/api/admin/reviews', { reviewId: item.id, approved: false }, 'Review rejected.')} className="min-h-10 rounded-xl border border-stone-300 px-4 text-sm font-semibold text-stone-800 disabled:opacity-50">Reject</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>
      <section className="rounded-3xl border border-stone-200 bg-white p-5 sm:p-6">
        <h2 className="text-xl font-semibold text-stone-900">Coupons</h2>
        <form onSubmit={createCoupon} className="mt-4 grid gap-3 rounded-2xl bg-stone-50 p-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="text-sm font-medium text-stone-700">Code
            <input required minLength={3} maxLength={40} value={couponDraft.code}
              onChange={(event) => setCouponDraft((current) => ({ ...current, code: event.target.value }))}
              className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-3 uppercase" />
          </label>
          <label className="text-sm font-medium text-stone-700">Discount type
            <select value={couponDraft.discountType}
              onChange={(event) => setCouponDraft((current) => ({ ...current, discountType: event.target.value }))}
              className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-3">
              <option value="PERCENTAGE">Percentage</option>
              <option value="AMOUNT_OFF">Fixed amount (₦)</option>
              <option value="FREE_SHIPPING">Free shipping</option>
            </select>
          </label>
          {couponDraft.discountType !== 'FREE_SHIPPING' ? (
            <label className="text-sm font-medium text-stone-700">{couponDraft.discountType === 'PERCENTAGE' ? 'Discount (%)' : 'Discount (₦)'}
              <input required type="number" min="1" max={couponDraft.discountType === 'PERCENTAGE' ? 99 : 21474836}
                value={couponDraft.discountValue}
                onChange={(event) => setCouponDraft((current) => ({ ...current, discountValue: event.target.value }))}
                className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-3" />
            </label>
          ) : <div />}
          <div className="grid grid-cols-2 gap-2">
            <label className="text-sm font-medium text-stone-700">Starts
              <input required type="datetime-local" value={couponDraft.startsAt}
                onChange={(event) => setCouponDraft((current) => ({ ...current, startsAt: event.target.value }))}
                className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-2 text-xs" />
            </label>
            <label className="text-sm font-medium text-stone-700">Ends
              <input required type="datetime-local" value={couponDraft.endsAt}
                onChange={(event) => setCouponDraft((current) => ({ ...current, endsAt: event.target.value }))}
                className="mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-2 text-xs" />
            </label>
          </div>
          <button type="submit" disabled={couponBusy} className="min-h-11 rounded-xl bg-stone-900 px-4 text-sm font-semibold text-white sm:col-span-2 lg:col-span-4 disabled:opacity-50">
            {couponBusy ? 'Creating…' : 'Create coupon'}
          </button>
        </form>
        {coupons.length === 0 ? <p className="mt-4 text-sm text-stone-600">No coupons created.</p> : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead><tr className="border-b border-stone-200 text-stone-500"><th className="pb-3">Code</th><th className="pb-3">Value</th><th className="pb-3">Usage</th><th className="pb-3">Status</th><th className="pb-3 text-right">Action</th></tr></thead>
              <tbody>{coupons.map((coupon) => {
                const now = Date.now();
                const status = !coupon.active ? 'Inactive' : now < new Date(coupon.startsAt).getTime() ? 'Scheduled' : now > new Date(coupon.endsAt).getTime() ? 'Expired' : coupon.usageLimit !== null && coupon.usageCount >= coupon.usageLimit ? 'Used' : 'Active';
                const value = coupon.discountType === 'PERCENTAGE' ? `${coupon.discountValue / 100}%` : coupon.discountType === 'FREE_SHIPPING' ? 'Free shipping' : formatNairaFromKobo(coupon.discountValue);
                return (
                  <tr key={coupon.id} className="border-b border-stone-100 last:border-b-0">
                    <td className="py-3 pr-4 font-medium text-stone-900">{coupon.code}</td>
                    <td className="py-3 pr-4 text-stone-600">{value}</td>
                    <td className="py-3 pr-4 text-stone-600">{coupon.usageCount}{coupon.usageLimit ? ` / ${coupon.usageLimit}` : ''}</td>
                    <td className="py-3 pr-4 text-stone-600">{status}</td>
                    <td className="py-3 text-right"><button disabled={busy !== ''} onClick={() => void patch('/api/admin/coupons', { couponId: coupon.id, active: !coupon.active }, `${coupon.code} updated.`)} className="min-h-10 rounded-full border border-stone-300 px-3 text-xs font-semibold text-stone-800 disabled:opacity-50">{coupon.active ? 'Deactivate' : 'Activate'}</button></td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
