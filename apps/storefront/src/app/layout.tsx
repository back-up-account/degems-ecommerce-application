import type { Metadata } from 'next';
import Link from 'next/link';
import { Geist, Geist_Mono } from 'next/font/google';
import { SiteHeader } from '@/components/site-header';
import { departments } from '@api/lib/departments';
import { NewsletterSignup } from '@/components/newsletter-signup';
import { ReferralTracker } from '@/components/referral-tracker';
import './globals.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'DEGEMS | Everyday Living. Made Better.',
  description: 'Everyday Living. Made Better.',
};

export default function StorefrontLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="storefront-shell min-h-full bg-white text-foreground">
        <Link href="#main-content" className="sr-only fixed left-4 top-4 z-[100] rounded-lg bg-stone-900 px-4 py-3 text-sm font-semibold text-white focus:not-sr-only focus:outline-none focus:ring-2 focus:ring-white">
          Skip to main content
        </Link>
        <ReferralTracker />
        <SiteHeader />
        {children}
        <footer className="mt-16 border-t border-stone-200 bg-stone-50">
          <div className="mx-auto grid max-w-[88rem] gap-10 px-4 py-12 sm:grid-cols-2 sm:px-6 sm:py-14 lg:grid-cols-[1.4fr_1fr_1fr_1.3fr] lg:gap-12 lg:px-10">
            <div>
              <p className="text-2xl font-semibold tracking-tight text-stone-900">DEGEMS</p>
              <p className="mt-3 max-w-xs text-base leading-7 text-stone-600">
                Thoughtfully selected essentials for home, wellbeing, and everyday living.
              </p>
              <Link href="/#brand-story-heading" className="mt-5 inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-degems-brand transition-colors hover:text-degems-secondary">
                Our approach
              </Link>
            </div>
            <nav aria-label="Shop departments">
              <h2 className="text-sm font-semibold text-stone-900">Explore</h2>
              <ul className="mt-4 space-y-3 text-sm text-stone-600">
                <li><Link href="/products" className="transition-colors hover:text-degems-brand">Shop all</Link></li>
                {departments.map((department) => (
                  <li key={department.slug}>
                    <Link href={`/products?category=${department.slug}`} className="transition-colors hover:text-degems-brand">
                      {department.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
            <nav aria-label="Your DEGEMS account">
              <h2 className="text-sm font-semibold text-stone-900">Your DEGEMS</h2>
              <ul className="mt-4 space-y-3 text-sm text-stone-600">
                <li><Link href="/account" className="transition-colors hover:text-degems-brand">Account</Link></li>
                <li><Link href="/cart" className="transition-colors hover:text-degems-brand">Your cart</Link></li>
                <li><Link href="/products" className="transition-colors hover:text-degems-brand">Continue shopping</Link></li>
              </ul>
            </nav>
            <div>
              <h2 className="text-sm font-semibold text-stone-900">A considered experience</h2>
              <p className="mt-4 text-base leading-7 text-stone-600">
                Product availability is checked before purchase. Delivery options and fees are confirmed during checkout.
              </p>
              <h2 className="mt-6 text-sm font-semibold text-stone-900">DEGEMS updates</h2>
              <NewsletterSignup />
            </div>
          </div>
          <div className="border-t border-stone-200">
            <p className="mx-auto max-w-[88rem] px-4 py-4 text-xs text-stone-500 sm:px-6 lg:px-10">
              DEGEMS · Everyday Living. Made Better.
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
