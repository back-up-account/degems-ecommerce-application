import Link from 'next/link';

export default function StorefrontNotFound() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <section className="rounded-3xl border border-stone-200 bg-stone-50 p-6 text-center sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-[0.24em] text-stone-500">404</p>
        <h1 className="mt-3 text-3xl font-semibold text-stone-900">Page not found</h1>
        <p className="mt-3 text-sm text-stone-600">The link may be incorrect or the item may no longer be available.</p>
        <Link href="/products" className="mt-6 inline-flex min-h-11 items-center rounded-full bg-stone-900 px-5 text-sm font-semibold text-white">
          Continue shopping
        </Link>
      </section>
    </main>
  );
}
