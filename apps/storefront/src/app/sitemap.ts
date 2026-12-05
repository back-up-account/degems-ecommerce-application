import type { MetadataRoute } from 'next';
import { departments } from '@api/lib/departments';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = (process.env.STOREFRONT_URL ?? process.env.NEXT_PUBLIC_STOREFRONT_URL ?? 'https://degems.com').replace(/\/$/, '');
  const entries: MetadataRoute.Sitemap = [
    { url: baseUrl, changeFrequency: 'daily', priority: 1 },
    { url: `${baseUrl}/products`, changeFrequency: 'daily', priority: 0.9 },
  ];
  for (const department of departments) {
    entries.push({ url: `${baseUrl}/products?category=${department.slug}`, changeFrequency: 'weekly', priority: 0.7 });
  }

  if (process.env.DATABASE_URL) {
    try {
      const { prisma } = await import('@api/lib/prisma');
      const products = await prisma.product.findMany({
        where: { published: true },
        select: { slug: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      });
      for (const product of products) {
        entries.push({
          url: `${baseUrl}/products/${encodeURIComponent(product.slug)}`,
          lastModified: product.createdAt,
          changeFrequency: 'weekly',
          priority: 0.8,
        });
      }
    } catch {
      // Sitemap remains usable when the catalog database is unavailable.
    }
  }
  return entries;
}
