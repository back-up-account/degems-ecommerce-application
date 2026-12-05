import { AccountWishlist } from '@/components/account-wishlist';

export default function WishlistPage() {
  return (
    <main className="mx-auto max-w-3xl px-4 py-12 sm:px-6">
      <p className="mb-2 text-xs uppercase tracking-[0.28em] text-stone-500">Account</p>
      <h1 className="mb-6 text-4xl font-semibold tracking-tight text-stone-900">My wishlist</h1>
      <section className="rounded-[2rem] border border-stone-200 bg-white p-6 shadow-sm sm:p-8">
        <AccountWishlist />
      </section>
    </main>
  );
}
