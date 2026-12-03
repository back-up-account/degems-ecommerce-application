export function formatNairaFromKobo(valueInKobo: number) {
  return new Intl.NumberFormat('en-NG', {
    style: 'currency',
    currency: 'NGN',
    maximumFractionDigits: 2,
  }).format(valueInKobo / 100);
}

export function calculateReferencePriceSavings(priceKobo: number, referencePriceKobo: number) {
  if (!Number.isSafeInteger(priceKobo)
    || !Number.isSafeInteger(referencePriceKobo)
    || priceKobo < 0
    || referencePriceKobo <= priceKobo) {
    return null;
  }

  const amountKobo = referencePriceKobo - priceKobo;
  return {
    amountKobo,
    percentage: Math.floor((amountKobo * 100) / referencePriceKobo),
  };
}
