'use client';

export default function StorefrontError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <section role="alert" className="rounded-3xl border border-red-200 bg-red-50 p-6 sm:p-8">
        <h1 className="text-2xl font-semibold text-red-900">We could not load this page</h1>
        <p className="mt-2 text-sm leading-6 text-red-800">Please try again. If the problem continues, return to the shop or contact DEGEMS support.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <button type="button" onClick={reset} className="min-h-11 rounded-full bg-stone-900 px-5 text-sm font-semibold text-white">
            Try again
          </button>
          <a href="/products" className="min-h-11 rounded-full border border-stone-300 bg-white px-5 py-3 text-sm font-semibold text-stone-800">
            Browse products
          </a>
        </div>
      </section>
    </main>
  );
}
