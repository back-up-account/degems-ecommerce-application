export default function StorefrontLoading() {
  return (
    <main className="mx-auto flex min-h-[50vh] max-w-3xl items-center px-4 py-12 sm:px-6" aria-busy="true">
      <p role="status" className="w-full rounded-2xl border border-stone-200 bg-stone-50 p-6 text-center text-sm text-stone-700">
        Loading DEGEMS…
      </p>
    </main>
  );
}
