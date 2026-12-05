export default function AdminLoading() {
  return (
    <main className="mx-auto flex min-h-[50vh] max-w-5xl items-center px-4 py-10" aria-busy="true">
      <p role="status" className="w-full rounded-2xl border border-stone-200 bg-white p-6 text-center text-sm text-stone-700">
        Loading administration…
      </p>
    </main>
  );
}
