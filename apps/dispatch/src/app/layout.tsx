import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'DEGEMS Dispatch',
  description: 'Secure rider delivery workspace for DEGEMS.',
};

export default function DispatchLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-stone-200 bg-white">
          <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 sm:px-6">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-dispatch-900 text-white" aria-hidden="true">
              <span className="text-sm font-bold">D</span>
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-dispatch-700">DEGEMS</p>
              <p className="text-sm font-medium text-stone-700">Rider dispatch</p>
            </div>
          </div>
        </header>
        {children}
      </body>
    </html>
  );
}
