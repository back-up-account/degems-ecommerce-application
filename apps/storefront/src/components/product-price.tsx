import { calculateReferencePriceSavings, formatNairaFromKobo } from '@api/lib/utils';

export function ProductPrice({
  price,
  regularPrice,
  discountAmount,
  discountPercentage,
  promotionCampaignId,
  promotionCampaignName,
  referencePrice,
  label,
  compact = false,
}: {
  price: number;
  regularPrice: number;
  discountAmount: number;
  discountPercentage: number;
  promotionCampaignId: string | null;
  promotionCampaignName: string | null;
  referencePrice?: number | null;
  label?: string;
  compact?: boolean;
}) {
  const isPromotion = Boolean(promotionCampaignId && discountAmount > 0);
  const referenceSavings = !isPromotion && referencePrice !== null && referencePrice !== undefined
    ? calculateReferencePriceSavings(price, referencePrice)
    : null;

  return (
    <div className={compact ? 'space-y-0.5' : 'space-y-1'}>
      {label ? <p className="text-xs text-stone-600">{label}</p> : null}
      {isPromotion ? (
        <>
          <p className="text-xs text-stone-500">
            <s>{formatNairaFromKobo(regularPrice)}</s>
          </p>
          <p className={compact ? 'font-semibold text-stone-900' : 'text-lg font-semibold tracking-tight text-stone-900 sm:text-xl'}>
            {formatNairaFromKobo(price)}
          </p>
          <p className="text-xs font-semibold text-emerald-800">
            {discountPercentage > 0
              ? `${discountPercentage}% OFF`
              : `Save ${formatNairaFromKobo(discountAmount)}`}
            {promotionCampaignName ? ` · ${promotionCampaignName}` : ''}
          </p>
        </>
      ) : (
        <>
          {referenceSavings && referencePrice !== null && referencePrice !== undefined ? (
            <p className="text-xs text-stone-500">
              Reference <s>{formatNairaFromKobo(referencePrice)}</s>
            </p>
          ) : null}
          <p className={compact ? 'font-semibold text-stone-900' : 'text-lg font-semibold tracking-tight text-stone-900 sm:text-xl'}>
            {formatNairaFromKobo(price)}
          </p>
          {referenceSavings ? (
            <p className="text-xs font-semibold text-stone-600">
              {referenceSavings.percentage}% below reference
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
