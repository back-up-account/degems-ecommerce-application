import { describe, expect, it } from 'vitest';
import { calculateReferencePriceSavings } from '@api/lib/utils';

describe('reference price savings', () => {
  it('calculates whole-kobo savings and rounds the percentage down', () => {
    expect(calculateReferencePriceSavings(8_500, 10_000)).toEqual({
      amountKobo: 1_500,
      percentage: 15,
    });
  });

  it('does not present equal, lower, negative, or unsafe reference prices as savings', () => {
    expect(calculateReferencePriceSavings(10_000, 10_000)).toBeNull();
    expect(calculateReferencePriceSavings(10_000, 9_000)).toBeNull();
    expect(calculateReferencePriceSavings(-1, 10_000)).toBeNull();
    expect(calculateReferencePriceSavings(1, Number.MAX_SAFE_INTEGER + 1)).toBeNull();
  });
});
