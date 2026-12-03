import Image from 'next/image';
import Link from 'next/link';
import type { StorefrontBanner } from '@storefront/lib/catalog-api';

export function StorefrontBanners({ banners }: { banners: StorefrontBanner[] }) {
  if (!banners.length) return null;

  return (
    <div className="space-y-3">
      {banners.map((banner) => {
        const content = (
          <div
            className="relative isolate min-h-48 overflow-hidden rounded-3xl border border-stone-200 px-5 py-7 text-stone-900 sm:px-10 sm:py-9"
            style={{ backgroundColor: banner.backgroundColor ?? '#f5f5f4' }}
          >
            {banner.imageUrl ? (
              <>
                <Image
                  src={banner.imageUrl}
                  alt=""
                  width={1600}
                  height={500}
                  unoptimized
                  className="absolute inset-0 -z-10 h-full w-full object-cover opacity-45"
                />
                <div className="absolute inset-0 -z-10 bg-white/75 sm:bg-gradient-to-r sm:from-white/95 sm:via-white/75 sm:to-white/20" />
              </>
            ) : null}
            <p className="text-sm font-medium text-degems-brand">From DEGEMS</p>
            <h2 className="mt-2 max-w-2xl text-2xl font-semibold tracking-tight sm:text-4xl">{banner.headline}</h2>
            {banner.description ? <p className="mt-3 max-w-2xl text-base leading-7 text-stone-700">{banner.description}</p> : null}
            {banner.ctaLabel ? (
              <span className="mt-5 inline-flex min-h-11 items-center rounded-full bg-degems-brand px-5 py-2.5 text-sm font-semibold text-white">
                {banner.ctaLabel}
              </span>
            ) : null}
          </div>
        );
        const external = banner.ctaUrl?.startsWith('https://') ?? false;
        const href = banner.ctaUrl;
        return (
          <section key={banner.id} aria-label={banner.headline}>
            {href ? external ? (
              <a href={href} target="_blank" rel="noreferrer">{content}</a>
            ) : (
              <Link href={href}>{content}</Link>
            ) : content}
          </section>
        );
      })}
    </div>
  );
}
