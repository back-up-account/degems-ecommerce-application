'use client';

export default function AdminError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <section role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-6">
        <h1 className="text-2xl font-semibold text-red-900">Administration page unavailable</h1>
        <p className="mt-2 text-sm text-red-800">Try again or sign in again if your session expired.</p>
        <button type="button" onClick={reset} className="mt-5 min-h-11 rounded-lg bg-stone-900 px-5 text-sm font-semibold text-white">
          Try again
        </button>
      </section>
    </main>
  );
}
