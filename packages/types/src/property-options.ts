/**
 * UI options for public property search.
 *
 * Values come from the approved `property_type` enum and the existing
 * bedrooms / price_minor fields on public_properties. They are display labels,
 * not new business rules.
 */
export const PROPERTY_TYPE_OPTIONS = [
  { value: "apartment", label: "Apartment" },
  { value: "house", label: "House" },
  { value: "duplex", label: "Duplex" },
  { value: "bungalow", label: "Bungalow" },
  { value: "land", label: "Land" },
  { value: "commercial", label: "Commercial" },
  { value: "other", label: "Other" },
] as const;

export const BEDROOM_OPTIONS = [
  { value: "1", label: "1+ bed" },
  { value: "2", label: "2+ beds" },
  { value: "3", label: "3+ beds" },
  { value: "4", label: "4+ beds" },
] as const;

export const BUDGET_OPTIONS = [
  { value: "1000000", label: "Up to ₦1m" },
  { value: "5000000", label: "Up to ₦5m" },
  { value: "20000000", label: "Up to ₦20m" },
  { value: "100000000", label: "Up to ₦100m" },
] as const;

export function propertyTypeLabel(value: string): string {
  const option = PROPERTY_TYPE_OPTIONS.find((item) => item.value === value);
  return option?.label ?? value.replaceAll("_", " ");
}
