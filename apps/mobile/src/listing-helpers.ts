import {
  HOME_TYPE_OPTIONS,
  type ListingCategory,
} from "@truestay/types";

/**
 * Convert a whole-Naira input string to minor units using integer arithmetic.
 * Returns null when the value is missing, non-numeric or too large to be
 * represented safely as a JSON number.
 */
export function nairaToMinorUnits(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return null;

  const minor = BigInt(trimmed) * 100n;
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(minor);
}

/**
 * Optional Naira amount: null means the field was left blank, while undefined
 * signals an invalid or oversized value.
 */
export function optionalNairaToMinorUnits(
  value: string,
): number | null | undefined {
  if (!value.trim()) return null;
  const minor = nairaToMinorUnits(value);
  return minor === null ? undefined : minor;
}

export function visibleHomeTypeOptions(category: ListingCategory | "") {
  return HOME_TYPE_OPTIONS.filter((option) => {
    if (category === "land") {
      return option.value === "land-plot" || option.value === "other";
    }
    if (category === "commercial") {
      return ["office-space", "shop", "warehouse", "other"].includes(
        option.value,
      );
    }
    return !["office-space", "shop", "warehouse", "land-plot"].includes(
      option.value,
    );
  });
}
