import { TrackOrderForm } from '@/components/track-order-form';

export const metadata = {
  title: 'Track your DEGEMS order',
  referrer: 'no-referrer',
  robots: { index: false, follow: false },
};

export default function TrackOrderPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="mb-6">
        <p className="mb-2 text-xs uppercase tracking-[0.28em] text-stone-500">Order support</p>
        <h1 className="text-4xl font-semibold tracking-tight text-stone-900">Track your order</h1>
        <p className="mt-3 max-w-xl text-sm leading-6 text-stone-600">
          Use the private tracking link in your invoice to see delivery progress.
        </p>
      </div>
      <section className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <TrackOrderForm />
      </section>
    </main>
  );
}
