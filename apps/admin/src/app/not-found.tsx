import Link from 'next/link';

export default function AdminNotFound() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <section className="rounded-2xl border border-stone-200 bg-white p-6 text-center">
        <h1 className="text-2xl font-semibold text-stone-900">Administration page not found</h1>
        <Link href="/admin" className="mt-5 inline-flex min-h-11 items-center rounded-lg bg-stone-900 px-5 text-sm font-semibold text-white">
          Open dashboard
        </Link>
      </section>
    </main>
  );
}
