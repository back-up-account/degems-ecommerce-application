'use client';

import { useEffect } from 'react';
import { recordRecentlyViewed } from '@/components/recently-viewed';

export function RecordRecentlyViewed({ slug, name, image, price }: { slug: string; name: string; image: string; price: number }) {
  useEffect(() => {
    recordRecentlyViewed({ slug, name, image, price });
  }, [slug, name, image, price]);
  return null;
}
