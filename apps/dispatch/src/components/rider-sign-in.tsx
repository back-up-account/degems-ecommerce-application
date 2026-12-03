'use client';

import { ArrowLeft, ArrowRight, KeyRound, LockKeyhole, Mail } from 'lucide-react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

type SignInStep = 'credentials' | 'mfa';

export function RiderSignIn({ demoAccessEnabled = false }: { demoAccessEnabled?: boolean }) {
  const router = useRouter();
  const [step, setStep] = useState<SignInStep>('credentials');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [challenge, setChallenge] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [demoBusy, setDemoBusy] = useState(false);

  async function tryDemoRider() {
    setDemoBusy(true);
    setMessage('');
    try {
      const result = await signIn('credentials', {
        demoLogin: 'rider',
        redirect: false,
      });
      if (!result?.ok || result.error) {
        setMessage('The demo rider account is unavailable. Seed the isolated demo database and try again.');
        return;
      }
      router.replace('/');
      router.refresh();
    } catch {
      setMessage('Could not sign in to the demo rider workspace.');
    } finally {
      setDemoBusy(false);
    }
  }

  async function checkCredentials(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/auth/admin/preflight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        body: JSON.stringify({ email, password }),
      });
      const result = await response.json() as {
        status?: 'mfa' | 'setup';
        challenge?: string;
        message?: string;
      };
      if (!response.ok) {
        setMessage(result.message ?? 'Email or password is incorrect.');
        return;
      }
      if (result.status === 'setup') {
        setMessage('Complete your rider password and MFA setup before signing in.');
        return;
      }
      if (result.status !== 'mfa' || !result.challenge) {
        setMessage('Could not verify this rider account. Try again shortly.');
        return;
      }
      setChallenge(result.challenge);
      setStep('mfa');
    } catch {
      setMessage('Could not reach the server. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  async function verifyMfa(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!challenge) {
      setStep('credentials');
      setMessage('Enter your email and password to continue.');
      return;
    }
    setBusy(true);
    setMessage('');
    try {
      const result = await signIn('credentials', {
        adminLogin: 'true',
        adminChallenge: challenge,
        mfaCode,
        redirect: false,
      });
      if (!result?.ok || result.error) {
        setMessage('Verification code is incorrect or the sign-in challenge has expired.');
        return;
      }
      router.replace('/');
      router.refresh();
    } catch {
      setMessage('Could not sign in right now. Try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      {demoAccessEnabled ? (
        <div className="space-y-3">
          <button
            type="button"
            onClick={() => void tryDemoRider()}
            disabled={busy || demoBusy}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-dispatch-900 px-4 py-3 text-base font-semibold text-white hover:bg-dispatch-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {demoBusy ? 'Opening demo workspace…' : 'Try Demo Rider'}
          </button>
          <div className="flex items-center gap-3" aria-hidden="true">
            <span className="h-px flex-1 bg-stone-200" />
            <span className="text-xs font-medium text-stone-500">or sign in normally</span>
            <span className="h-px flex-1 bg-stone-200" />
          </div>
        </div>
      ) : null}
      {step === 'credentials' ? (
        <form onSubmit={(event) => void checkCredentials(event)} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="rider-email" className="block text-sm font-medium text-stone-700">Email</label>
            <div className="flex min-h-12 items-center gap-3 rounded-xl border border-stone-300 bg-stone-50 px-3 focus-within:ring-2 focus-within:ring-dispatch-100">
              <Mail className="h-4 w-4 shrink-0 text-stone-500" aria-hidden="true" />
              <input
                id="rider-email"
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="min-w-0 w-full bg-transparent py-2 text-base text-stone-950 outline-none"
              />
            </div>
          </div>
          <div className="space-y-2">
            <label htmlFor="rider-password" className="block text-sm font-medium text-stone-700">Password</label>
            <div className="flex min-h-12 items-center gap-3 rounded-xl border border-stone-300 bg-stone-50 px-3 focus-within:ring-2 focus-within:ring-dispatch-100">
              <LockKeyhole className="h-4 w-4 shrink-0 text-stone-500" aria-hidden="true" />
              <input
                id="rider-password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="min-w-0 w-full bg-transparent py-2 text-base text-stone-950 outline-none"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-dispatch-900 px-4 py-3 text-base font-semibold text-white hover:bg-dispatch-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Checking credentials…' : 'Continue'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      ) : (
        <form onSubmit={(event) => void verifyMfa(event)} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="rider-mfa-code" className="block text-sm font-medium text-stone-700">Authenticator or recovery code</label>
            <div className="flex min-h-12 items-center gap-3 rounded-xl border border-stone-300 bg-stone-50 px-3 focus-within:ring-2 focus-within:ring-dispatch-100">
              <KeyRound className="h-4 w-4 shrink-0 text-stone-500" aria-hidden="true" />
              <input
                id="rider-mfa-code"
                type="text"
                autoComplete="one-time-code"
                inputMode="text"
                required
                maxLength={32}
                value={mfaCode}
                onChange={(event) => setMfaCode(event.target.value)}
                className="min-w-0 w-full bg-transparent py-2 text-base text-stone-950 outline-none"
              />
            </div>
            <p className="text-xs leading-5 text-stone-500">Enter the current authenticator code or an unused recovery code.</p>
          </div>
          <button
            type="submit"
            disabled={busy}
            className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-dispatch-900 px-4 py-3 text-base font-semibold text-white hover:bg-dispatch-700 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? 'Verifying…' : 'Verify and sign in'}
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => {
              setChallenge('');
              setMfaCode('');
              setStep('credentials');
              setMessage('');
            }}
            className="inline-flex min-h-11 w-full items-center justify-center gap-2 text-sm font-medium text-stone-600 underline"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Use a different account
          </button>
        </form>
      )}
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-red-700">{message}</p>
    </div>
  );
}
