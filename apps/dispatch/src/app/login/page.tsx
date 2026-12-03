import { RiderSignIn } from '@dispatch/components/rider-sign-in';

export const dynamic = 'force-dynamic';

export default function RiderLoginPage() {
  return (
    <main className="mx-auto grid min-h-[calc(100dvh-4.5rem)] w-full max-w-3xl items-center gap-8 px-4 py-8 sm:px-6 md:grid-cols-[1fr_1.1fr]">
      <section>
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-dispatch-700">Rider workspace</p>
        <h1 className="mt-3 text-3xl font-semibold tracking-tight text-stone-950 sm:text-4xl">Your assigned deliveries.</h1>
        <p className="mt-3 text-sm leading-6 text-stone-600">
          Sign in with your onboarded rider account to view and update only your assigned deliveries.
        </p>
      </section>
      <section className="w-full rounded-3xl border border-stone-200 bg-white p-5 shadow-sm sm:p-7">
        <h2 className="text-xl font-semibold text-stone-950">Rider sign in</h2>
        <p className="mt-2 text-sm text-stone-600">Your authenticator code is required after your password.</p>
        <div className="mt-6">
          <RiderSignIn demoAccessEnabled={process.env.DEMO_MODE === 'true'} />
        </div>
      </section>
    </main>
  );
}
