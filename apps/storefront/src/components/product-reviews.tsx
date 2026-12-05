'use client';

import { useEffect, useState } from 'react';

type Review = { id: string; rating: number; title: string | null; body: string; createdAt: string };

export function ProductReviews({ slug }: { slug: string }) {
  const [reviews, setReviews] = useState<Review[]>([]);
  const [message, setMessage] = useState('');
  const [orderId, setOrderId] = useState('');
  const [rating, setRating] = useState('5');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');

  async function load() {
    try {
      const response = await fetch(`/api/catalog/products/${encodeURIComponent(slug)}/reviews`, { cache: 'no-store' });
      const result = await response.json() as { reviews?: Review[] };
      if (response.ok) setReviews(result.reviews ?? []);
    } catch {
      setMessage('Reviews could not be loaded.');
    }
  }

  useEffect(() => {
    let active = true;
    async function fetchReviews() {
      try {
        const response = await fetch(`/api/catalog/products/${encodeURIComponent(slug)}/reviews`, { cache: 'no-store' });
        const result = await response.json() as { reviews?: Review[] };
        if (active && response.ok) setReviews(result.reviews ?? []);
      } catch {
        if (active) setMessage('Reviews could not be loaded.');
      }
    }
    void fetchReviews();
    return () => { active = false; };
  }, [slug]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage('');
    try {
      const response = await fetch(`/api/catalog/products/${encodeURIComponent(slug)}/reviews`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, rating: Number(rating), title, body }),
      });
      const result = await response.json() as { message?: string };
      setMessage(response.ok ? 'Review submitted for moderation.' : result.message ?? 'Review could not be submitted.');
      if (response.ok) {
        setOrderId('');
        setTitle('');
        setBody('');
      }
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    }
  }

  return (
    <section className="mt-14 border-t border-stone-200 pt-8" aria-labelledby="product-reviews-heading">
      <h2 id="product-reviews-heading" className="text-2xl font-semibold text-stone-900">Customer reviews</h2>
      {reviews.length ? (
        <ol className="mt-5 space-y-4">
          {reviews.map((review) => (
            <li key={review.id} className="rounded-xl border border-stone-200 p-4">
              <p className="font-medium text-stone-900">
                <span role="img" aria-label={`${review.rating} out of 5 stars`}>
                  {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}
                </span>{' '}
                {review.title}
              </p>
              <p className="mt-2 text-sm text-stone-700">{review.body}</p>
              <p className="mt-2 text-xs text-stone-500">Verified buyer · {new Date(review.createdAt).toLocaleDateString('en-NG')}</p>
            </li>
          ))}
        </ol>
      ) : <p className="mt-3 text-sm text-stone-600">No published reviews yet.</p>}
      <form onSubmit={submit} className="mt-6 grid gap-3 rounded-xl bg-stone-50 p-4 sm:grid-cols-2">
        <h3 className="font-semibold sm:col-span-2">Review a verified purchase</h3>
        <label className="text-sm font-medium">Order ID
          <input required value={orderId} onChange={(event) => setOrderId(event.target.value)} className={inputClass} />
        </label>
        <label className="text-sm font-medium">Rating
          <select value={rating} onChange={(event) => setRating(event.target.value)} className={inputClass}>
            {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} stars</option>)}
          </select>
        </label>
        <label className="text-sm font-medium sm:col-span-2">Title (optional)
          <input maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} className={inputClass} />
        </label>
        <label className="text-sm font-medium sm:col-span-2">Review
          <textarea required minLength={10} maxLength={2000} rows={4} value={body} onChange={(event) => setBody(event.target.value)} className={inputClass} />
        </label>
        <button className="min-h-11 rounded-xl bg-stone-900 px-4 font-medium text-white sm:col-span-2">Submit review</button>
        {message ? <p role="status" className="text-sm text-stone-700 sm:col-span-2">{message}</p> : null}
      </form>
    </section>
  );
}

const inputClass = 'mt-1 min-h-10 w-full rounded-lg border border-stone-300 bg-white px-3 text-stone-900';
