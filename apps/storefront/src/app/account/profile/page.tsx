import Link from 'next/link';
import { AccountProfile } from '@/components/account-profile';

export default function AccountProfilePage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="mb-6">
        <p className="mb-2 text-xs uppercase tracking-[0.28em] text-stone-500">Account</p>
        <h1 className="text-4xl font-semibold tracking-tight text-stone-900">Profile and addresses</h1>
      </div>
      <section className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <AccountProfile />
        <Link href="/account/orders" className="mt-6 inline-flex text-sm font-medium underline">View order history</Link>
      </section>
    </main>
  );
}
