/** Shared, integer-safe fee calculations for public property listings. */
export interface PropertyFeeLike {
  id: string;
  fee_type: string;
  custom_label: string | null;
  amount_basis: string;
  amount_minor: number | null;
  percentage_basis_points: number | null;
  frequency: string;
}

export interface PropertyFeeLine<TFee extends PropertyFeeLike> {
  fee: TFee;
  amountMinor: number;
}

export interface PublishedPropertyFeeBreakdown<TFee extends PropertyFeeLike> {
  basePriceMinor: number;
  oneTimeFeesMinor: number;
  initialPackageTotalMinor: number;
  lines: PropertyFeeLine<TFee>[];
  recurringLines: PropertyFeeLine<TFee>[];
  isSafe: boolean;
}

/**
 * Percentage fees use the same basis-point convention as listing creation.
 * BigInt arithmetic avoids floating-point money calculations.
 */
export function propertyFeeAmountMinor(
  basePriceMinor: number,
  fee: PropertyFeeLike,
): number {
  if (fee.amount_basis === "percentage") {
    const basisPoints = fee.percentage_basis_points ?? 0;
    if (!Number.isSafeInteger(basePriceMinor) || basePriceMinor < 0 ||
        !Number.isSafeInteger(basisPoints) || basisPoints < 0 || basisPoints > 10_000) return 0;
    const amount = (BigInt(basePriceMinor) * BigInt(basisPoints)) / 10_000n;
    return amount <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(amount) : 0;
  }
  const fixed = fee.amount_minor ?? 0;
  return Number.isSafeInteger(fixed) && fixed > 0 ? fixed : 0;
}

export function publishedPropertyFeeBreakdown<TFee extends PropertyFeeLike>(
  basePriceMinor: number,
  fees: readonly TFee[],
): PublishedPropertyFeeBreakdown<TFee> {
  const safeBase = Number.isSafeInteger(basePriceMinor) && basePriceMinor > 0 ? basePriceMinor : 0;
  const lines = fees.map((fee) => ({ fee, amountMinor: propertyFeeAmountMinor(safeBase, fee) }));
  const oneTimeTotal = lines
    .filter(({ fee }) => fee.frequency === "one_time")
    .reduce((sum, line) => sum + BigInt(line.amountMinor), 0n);
  const total = BigInt(safeBase) + oneTimeTotal;
  const isSafe = oneTimeTotal <= BigInt(Number.MAX_SAFE_INTEGER) && total <= BigInt(Number.MAX_SAFE_INTEGER);
  return {
    basePriceMinor: safeBase,
    oneTimeFeesMinor: isSafe ? Number(oneTimeTotal) : 0,
    initialPackageTotalMinor: isSafe ? Number(total) : 0,
    lines,
    recurringLines: lines.filter(({ fee }) => fee.frequency !== "one_time"),
    isSafe,
  };
}

export function propertyFeeLabel(fee: PropertyFeeLike): string {
  const labels: Record<string, string> = {
    agency: "Agency fee",
    agreement_legal: "Agreement / legal fee",
    caution: "Caution deposit",
    service_charge: "Service charge",
    security_deposit: "Security deposit",
    estate_fee: "Estate fee",
    development_levy: "Development levy",
    other: fee.custom_label || "Other fee",
  };
  return labels[fee.fee_type] || fee.custom_label || "Additional fee";
}

export function propertyFeeFrequencyLabel(frequency: string): string {
  const labels: Record<string, string> = {
    one_time: "One-time",
    monthly: "Monthly",
    quarterly: "Quarterly",
    annually: "Annually",
  };
  return labels[frequency] || frequency;
}
