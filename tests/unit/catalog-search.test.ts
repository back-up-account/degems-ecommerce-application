import { describe, expect, it } from 'vitest';
import { getCatalogPagination } from '@api/lib/catalog';

describe('catalog database pagination', () => {
  it('clamps an out-of-range page to the last database result page', () => {
    expect(getCatalogPagination(3, 99, 2)).toEqual({
      page: 2,
      pageSize: 2,
      total: 3,
      pageCount: 2,
    });
  });

  it('returns a stable first page for an empty result set', () => {
    expect(getCatalogPagination(0, 3, 24)).toEqual({
      page: 1,
      pageSize: 24,
      total: 0,
      pageCount: 1,
    });
  });
});
