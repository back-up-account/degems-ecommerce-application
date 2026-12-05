import Link from 'next/link';
import { AccountOrders } from '@/components/account-orders';
import { AccountReturnHistory } from '@/components/account-return-history';

export default function AccountOrdersPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <div className="mb-6">
        <p className="mb-2 text-xs uppercase tracking-[0.28em] text-stone-500">Account</p>
        <h1 className="text-4xl font-semibold tracking-tight text-stone-900">My orders</h1>
      </div>
      <section className="space-y-5 rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <AccountOrders />
        <AccountReturnHistory />
        <Link href="/products" className="inline-flex text-sm font-medium text-stone-700 underline">
          Continue shopping
        </Link>
      </section>
    </main>
  );
}
