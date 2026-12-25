import { hasPublicContactDetails } from "./contact.ts";

/**
 * UI options and pure helpers for the TrueStay property listing flow, shared
 * by the web and mobile clients.
 *
 * These are listing choices tailored for the Nigerian market and mapped to
 * the shared property enums and amenity records before submission.
 */

export type ListingCategory = "residential" | "commercial" | "land";

export type ListingAdType = "rent" | "resale" | "pg" | "flatmates";

export type ListingStep = 1 | 2 | 3 | 4 | 5;

export type AdditionalFeeType =
  | "agency"
  | "agreement_legal"
  | "caution"
  | "service_charge"
  | "security_deposit"
  | "estate_fee"
  | "development_levy"
  | "other";

export type AdditionalFeeBasis = "fixed" | "percentage";

export type AdditionalFeeFrequency = "one_time" | "monthly" | "quarterly" | "annually";

export interface AdditionalFeeDraft {
  id: string;
  type: AdditionalFeeType;
  customLabel: string;
  basis: AdditionalFeeBasis;
  /** Whole Naira for fixed fees, percentage value (e.g. 10 or 7.5) for percentage fees. */
  amount: string;
  frequency: AdditionalFeeFrequency;
  description: string;
}

export interface ListingDraft {
  city: string;
  otherCity: string;
  otherState: string;
  propertyCategory: ListingCategory | "";
  adType: ListingAdType | "";
  homeType: string;
  ownerName: string;
  area: string;
  exactAddress: string;
  latitude: number | null;
  longitude: number | null;
  apartmentName: string;
  bhk: string;
  bathrooms: string;
  toilets: string;
  expectedRent: string;
  maintenance: string;
  inspectionFeeAvailable: boolean;
  inspectionFee: string;
  additionalFees: AdditionalFeeDraft[];
  amenities: string[];
  declarationAccepted: boolean;
}

export const MEDIA_SLOT_COUNT = 6;
export const OTHER_CITY_VALUE = "other";
export const MAX_NAIRA_DIGITS = 12;
export const MAX_IMAGE_SIZE_BYTES = 10 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export const LISTING_DECLARATION_VERSION = "2026-12-23-v1";

export const LISTING_DECLARATION_TEXT =
  "By publishing this listing, I confirm that all property details, photos and additional fees are accurate and complete; that I own the property or have the legal authority of the owner to advertise it; and that I have the authority to submit this listing on behalf of the owner where I am acting as an agent or representative. I understand that TrueStay may remove listings that are inaccurate or unauthorized, and that publishing does not verify my identity or property authorization.";

export const ADDITIONAL_FEE_TYPES: readonly { value: AdditionalFeeType; label: string }[] = [
  { value: "agency", label: "Agency fee" },
  { value: "agreement_legal", label: "Agreement / legal fee" },
  { value: "caution", label: "Caution deposit" },
  { value: "service_charge", label: "Service charge" },
  { value: "security_deposit", label: "Security deposit" },
  { value: "estate_fee", label: "Estate fee" },
  { value: "development_levy", label: "Development levy" },
  { value: "other", label: "Other / custom fee" },
] as const;

export const ADDITIONAL_FEE_BASES: readonly { value: AdditionalFeeBasis; label: string }[] = [
  { value: "fixed", label: "Fixed amount (₦)" },
  { value: "percentage", label: "Percentage (%)" },
] as const;

export const ADDITIONAL_FEE_FREQUENCIES: readonly {
  value: AdditionalFeeFrequency;
  label: string;
}[] = [
  { value: "one_time", label: "One-time" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
  { value: "annually", label: "Annually" },
] as const;

export const MAX_ADDITIONAL_FEES = 12;

type ListingImageFileInfo = Pick<File, "type"> & Partial<Pick<File, "name">>;

export function listingImageMimeType(file: ListingImageFileInfo): (typeof ACCEPTED_IMAGE_TYPES)[number] | null {
  const declaredType = file.type.toLowerCase() === "image/jpg" ? "image/jpeg" : file.type.toLowerCase();
  if (ACCEPTED_IMAGE_TYPES.some((type) => type === declaredType)) {
    return declaredType as (typeof ACCEPTED_IMAGE_TYPES)[number];
  }

  // Some Android file providers return an empty MIME type. Use the extension
  // only as a fallback, then validate the actual size and supported format.
  if (declaredType && declaredType !== "application/octet-stream") return null;
  const extension = (file.name ?? "").toLowerCase().split(".").pop();
  if (extension === "jpg" || extension === "jpeg") return "image/jpeg";
  if (extension === "png") return "image/png";
  if (extension === "webp") return "image/webp";
  return null;
}

export function normalizeListingImageFile(file: File): File {
  const mimeType = listingImageMimeType(file);
  if (!mimeType || file.type === mimeType) return file;
  return new File([file], file.name, { type: mimeType, lastModified: file.lastModified });
}

export function listingImageValidationError(file: Pick<File, "type" | "size"> & Partial<Pick<File, "name">>): string | null {
  if (!listingImageMimeType(file)) {
    return "Choose a JPG, PNG or WebP image.";
  }

  if (file.size <= 0 || file.size > MAX_IMAGE_SIZE_BYTES) {
    return "Each image must be 10 MB or smaller.";
  }

  return null;
}

export const LISTING_STEPS: readonly { id: ListingStep; label: string; title: string; description: string }[] = [
  {
    id: 1,
    label: "Location & type",
    title: "Where is your property and what are you listing?",
    description: "Choose the Nigerian location and the property classification so the right renters and buyers can find it.",
  },
  {
    id: 2,
    label: "Details",
    title: "Tell us the essentials",
    description: "Share the property details and pin the exact address privately on the map.",
  },
  {
    id: 3,
    label: "Pricing",
    title: "Set the price and additional fees",
    description: "Enter the main price, maintenance and any additional property fees. These are property fees, not TrueStay platform fees.",
  },
  {
    id: 4,
    label: "Amenities",
    title: "Show what the property offers",
    description: "Select the power, water, internet and property amenities available to tenants or buyers.",
  },
  {
    id: 5,
    label: "Photos & review",
    title: "Add photos, review and publish",
    description: "Choose up to six clear photos, check every detail and confirm the publication declaration before publishing.",
  },
];

export const NIGERIAN_CITIES = [
  { value: "lagos", label: "Lagos", state: "Lagos State" },
  { value: "abuja", label: "Abuja", state: "FCT" },
  { value: "port-harcourt", label: "Port Harcourt", state: "Rivers State" },
  { value: "ibadan", label: "Ibadan", state: "Oyo State" },
  { value: "benin-city", label: "Benin City", state: "Edo State" },
  { value: "enugu", label: "Enugu", state: "Enugu State" },
  { value: "kano", label: "Kano", state: "Kano State" },
  { value: "kaduna", label: "Kaduna", state: "Kaduna State" },
  { value: "owerri", label: "Owerri", state: "Imo State" },
  { value: "uyo", label: "Uyo", state: "Akwa Ibom State" },
  { value: "abeokuta", label: "Abeokuta", state: "Ogun State" },
  { value: "jos", label: "Jos", state: "Plateau State" },
] as const;

export const NIGERIAN_STATES = [
  "Abia State",
  "Adamawa State",
  "Akwa Ibom State",
  "Anambra State",
  "Bauchi State",
  "Bayelsa State",
  "Benue State",
  "Borno State",
  "Cross River State",
  "Delta State",
  "Ebonyi State",
  "Edo State",
  "Ekiti State",
  "Enugu State",
  "Gombe State",
  "Imo State",
  "Jigawa State",
  "Kaduna State",
  "Kano State",
  "Katsina State",
  "Kebbi State",
  "Kogi State",
  "Kwara State",
  "Lagos State",
  "Nasarawa State",
  "Niger State",
  "Ogun State",
  "Ondo State",
  "Osun State",
  "Oyo State",
  "Plateau State",
  "Rivers State",
  "Sokoto State",
  "Taraba State",
  "Yobe State",
  "Zamfara State",
  "Federal Capital Territory",
] as const;

export const PROPERTY_CATEGORY_OPTIONS = [
  {
    value: "residential",
    label: "Residential",
    description: "Homes, flats and apartments",
  },
  {
    value: "commercial",
    label: "Commercial",
    description: "Offices, shops and warehouses",
  },
  {
    value: "land",
    label: "Land",
    description: "Plots and development land",
  },
] as const;

export const AD_TYPE_OPTIONS = [
  { value: "rent", label: "Rent", description: "Long-term rental" },
  { value: "resale", label: "Resale", description: "Sell the property" },
  { value: "pg", label: "PG", description: "Paying guest / shared stay" },
  { value: "flatmates", label: "Flatmates", description: "Share with a flatmate" },
] as const;

export const HOME_TYPE_OPTIONS = [
  { value: "apartment", label: "Apartment / Flat" },
  { value: "self-contained", label: "Self-contained" },
  { value: "duplex", label: "Duplex" },
  { value: "bungalow", label: "Bungalow" },
  { value: "detached-house", label: "Detached house" },
  { value: "semi-detached-house", label: "Semi-detached house" },
  { value: "terraced-house", label: "Terraced house" },
  { value: "studio", label: "Studio" },
  { value: "penthouse", label: "Penthouse" },
  { value: "office-space", label: "Office space" },
  { value: "shop", label: "Shop / Retail" },
  { value: "warehouse", label: "Warehouse" },
  { value: "land-plot", label: "Land / Plot" },
  { value: "other", label: "Other" },
] as const;

export const BHK_OPTIONS = [
  { value: "1", label: "1 BHK" },
  { value: "2", label: "2 BHK" },
  { value: "3", label: "3 BHK" },
  { value: "4", label: "4 BHK" },
  { value: "5+", label: "5+ BHK" },
  { value: "na", label: "Not applicable" },
] as const;

export const ROOM_COUNT_OPTIONS = [
  { value: "0", label: "None" },
  { value: "1", label: "1" },
  { value: "2", label: "2" },
  { value: "3", label: "3" },
  { value: "4", label: "4" },
  { value: "5", label: "5+" },
] as const;

export const AMENITY_GROUPS = [
  {
    label: "Power",
    options: [
      { slug: "reliable-electricity", label: "Reliable electricity" },
      { slug: "24-hour-electricity", label: "24-hour power" },
      { slug: "generator", label: "Generator" },
      { slug: "inverter", label: "Inverter" },
      { slug: "solar-power", label: "Solar power" },
      { slug: "prepaid-meter", label: "Prepaid meter" },
      { slug: "estate-transformer", label: "Estate transformer" },
      { slug: "backup-generator", label: "Standby generator" },
    ],
  },
  {
    label: "Water & internet",
    options: [
      { slug: "borehole-water", label: "Borehole water" },
      { slug: "24-hour-water", label: "24-hour water" },
      { slug: "treated-water", label: "Treated water" },
      { slug: "water-heater", label: "Water heater" },
      { slug: "water-treatment", label: "Water treatment" },
      { slug: "reliable-internet", label: "Reliable internet" },
      { slug: "fiber-internet", label: "Fiber internet" },
      { slug: "starlink-internet", label: "Starlink internet" },
      { slug: "cable-tv-ready", label: "Cable TV ready" },
    ],
  },
  {
    label: "Property amenities",
    options: [
      { slug: "security", label: "Security" },
      { slug: "cctv", label: "CCTV" },
      { slug: "gated-estate", label: "Gated estate" },
      { slug: "security-gate", label: "Security gate" },
      { slug: "parking", label: "Parking" },
      { slug: "covered-parking", label: "Covered parking" },
      { slug: "furnished", label: "Furnished" },
      { slug: "air-conditioning", label: "Air conditioning" },
      { slug: "fitted-kitchen", label: "Fitted kitchen" },
      { slug: "fitted-wardrobe", label: "Fitted wardrobe" },
      { slug: "swimming-pool", label: "Swimming pool" },
      { slug: "gym", label: "Gym" },
      { slug: "elevator", label: "Elevator" },
      { slug: "balcony", label: "Balcony" },
      { slug: "garden", label: "Garden" },
      { slug: "boys-quarters", label: "Boys quarters" },
      { slug: "laundry-room", label: "Laundry room" },
      { slug: "pet-friendly", label: "Pet friendly" },
    ],
  },
] as const;

function createLocalId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${random}`;
}

export function createAdditionalFeeDraft(
  overrides: Partial<AdditionalFeeDraft> = {},
): AdditionalFeeDraft {
  return {
    id: overrides.id ?? createLocalId("fee"),
    type: overrides.type ?? "agency",
    customLabel: overrides.customLabel ?? "",
    basis: overrides.basis ?? "fixed",
    amount: overrides.amount ?? "",
    frequency: overrides.frequency ?? "one_time",
    description: overrides.description ?? "",
  };
}

export function createEmptyListingDraft(): ListingDraft {
  return {
    city: "",
    otherCity: "",
    otherState: "",
    propertyCategory: "",
    adType: "",
    homeType: "",
    ownerName: "",
    area: "",
    exactAddress: "",
    latitude: null,
    longitude: null,
    apartmentName: "",
    bhk: "",
    bathrooms: "",
    toilets: "",
    expectedRent: "",
    maintenance: "",
    inspectionFeeAvailable: false,
    inspectionFee: "",
    additionalFees: [],
    amenities: [],
    declarationAccepted: false,
  };
}

/** Keep digits only, drop leading zeros and cap the amount length. */
export function digitsOnly(value: string): string {
  return value
    .replace(/\D+/g, "")
    .replace(/^0+(?=\d)/, "")
    .slice(0, MAX_NAIRA_DIGITS);
}

/** Group digits without converting to a floating-point number. */
export function formatNairaInput(value: string): string {
  const clean = digitsOnly(value);
  return clean.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
}

export function formatNaira(value: string): string {
  return `₦${formatNairaInput(value)}`;
}

export function formatMinorUnits(amountMinor: number): string {
  const safe = Number.isSafeInteger(amountMinor) ? Math.max(0, amountMinor) : 0;
  const naira = Math.floor(safe / 100);
  return `₦${naira.toLocaleString("en-NG")}`;
}

export function isPositiveNaira(value: string): boolean {
  return /^[1-9]\d*$/.test(digitsOnly(value));
}

export function additionalFeeTypeLabel(type: AdditionalFeeType): string {
  return ADDITIONAL_FEE_TYPES.find((option) => option.value === type)?.label ?? "Other fee";
}

export function additionalFeeFrequencyLabel(frequency: AdditionalFeeFrequency): string {
  return ADDITIONAL_FEE_FREQUENCIES.find((option) => option.value === frequency)?.label ?? "One-time";
}

export function additionalFeeLabel(fee: Pick<AdditionalFeeDraft, "type" | "customLabel">): string {
  if (fee.type === "other" && fee.customLabel.trim()) return fee.customLabel.trim();
  return additionalFeeTypeLabel(fee.type);
}

/** Parse a percentage string into basis points without floating-point arithmetic. */
export function percentageToBasisPoints(value: string): number | null {
  const trimmed = value.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, fraction = ""] = trimmed.split(".");
  const basisPoints = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(basisPoints) || basisPoints <= 0 || basisPoints > 10_000) {
    return null;
  }
  return basisPoints;
}

export function additionalFeeValidationError(fee: AdditionalFeeDraft): string | null {
  if (!ADDITIONAL_FEE_TYPES.some((option) => option.value === fee.type)) {
    return "Choose a fee type.";
  }
  if (fee.type === "other" && fee.customLabel.trim().length < 2) {
    return "Enter a name for the custom fee.";
  }
  if (fee.customLabel.length > 80 || fee.description.length > 240) {
    return "Keep the fee name and description concise.";
  }
  if (!ADDITIONAL_FEE_FREQUENCIES.some((option) => option.value === fee.frequency)) {
    return "Choose how often the fee applies.";
  }
  if (fee.basis === "fixed") {
    if (!/^\d+$/.test(fee.amount) || !isPositiveNaira(fee.amount)) {
      return "Enter a fixed fee amount as a whole Naira value greater than zero.";
    }
    return null;
  }
  if (fee.basis === "percentage") {
    if (percentageToBasisPoints(fee.amount) === null) {
      return "Enter a percentage greater than 0 and no more than 100, with up to two decimal places.";
    }
    return null;
  }
  return "Choose whether the fee is a fixed amount or a percentage.";
}

export function isAdditionalFeeValid(fee: AdditionalFeeDraft): boolean {
  return additionalFeeValidationError(fee) === null;
}

/**
 * Convert an additional fee to minor units (kobo) using integer arithmetic.
 * Percentage fees are calculated against the listing price/rent. Returns null
 * for invalid fees or values that cannot be safely represented.
 */
export function additionalFeeAmountMinor(
  fee: AdditionalFeeDraft,
  priceMinor: number | null,
): number | null {
  if (additionalFeeValidationError(fee) !== null) return null;
  if (fee.basis === "fixed") {
    const minor = BigInt(fee.amount.trim()) * 100n;
    if (minor > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    return Number(minor);
  }
  if (priceMinor === null || !Number.isSafeInteger(priceMinor) || priceMinor <= 0) return null;
  const basisPoints = percentageToBasisPoints(fee.amount);
  if (basisPoints === null) return null;
  const amount = (BigInt(priceMinor) * BigInt(basisPoints)) / 10_000n;
  if (amount > BigInt(Number.MAX_SAFE_INTEGER)) return null;
  return Number(amount);
}

export function additionalFeeDisplay(fee: AdditionalFeeDraft): string {
  const frequency = additionalFeeFrequencyLabel(fee.frequency);
  if (fee.basis === "percentage") {
    return `${fee.amount.trim()}% of price · ${frequency}`;
  }
  return `${formatNaira(fee.amount)} · ${frequency}`;
}

export interface ListingFinancialBreakdownLine {
  id: string;
  label: string;
  display: string;
  frequency: AdditionalFeeFrequency;
  basis: AdditionalFeeBasis;
  amountMinor: number | null;
}

export interface ListingFinancialBreakdown {
  priceMinor: number | null;
  maintenanceFeeMinor: number | null;
  lines: ListingFinancialBreakdownLine[];
  additionalFeesTotalMinor: number;
  oneTimeAdditionalFeesMinor: number;
  recurringAdditionalFeesMinor: number;
  inspectionFeeMinor: number;
  initialPackageTotalMinor: number | null;
  hasInvalidFees: boolean;
}

/** Pure integer-money breakdown shown to the lister before saving. */
export function listingFinancialBreakdown(draft: ListingDraft): ListingFinancialBreakdown {
  const priceMinor = isPositiveNaira(draft.expectedRent)
    ? Number(BigInt(digitsOnly(draft.expectedRent)) * 100n)
    : null;
  const safePriceMinor =
    priceMinor !== null && Number.isSafeInteger(priceMinor) ? priceMinor : null;
  const maintenanceMinor =
    draft.maintenance && /^\d+$/.test(draft.maintenance)
      ? Number(BigInt(draft.maintenance) * 100n)
      : null;
  const safeMaintenanceMinor =
    maintenanceMinor !== null && Number.isSafeInteger(maintenanceMinor)
      ? maintenanceMinor
      : null;

  let additionalFeesTotalMinor = 0;
  let oneTimeAdditionalFeesMinor = 0;
  let recurringAdditionalFeesMinor = 0;
  const inspectionFeeMinor = draft.inspectionFeeAvailable && isPositiveNaira(draft.inspectionFee)
    ? Number(BigInt(digitsOnly(draft.inspectionFee)) * 100n)
    : 0;
  const safeInspectionFeeMinor = Number.isSafeInteger(inspectionFeeMinor) ? inspectionFeeMinor : null;
  let hasInvalidFees = false;
  if (draft.inspectionFeeAvailable && (!isPositiveNaira(draft.inspectionFee) || safeInspectionFeeMinor === null)) {
    hasInvalidFees = true;
  }
  const lines: ListingFinancialBreakdownLine[] = draft.additionalFees.map((fee) => {
    const amountMinor = additionalFeeAmountMinor(fee, safePriceMinor);
    if (additionalFeeValidationError(fee) !== null) hasInvalidFees = true;
    if (amountMinor !== null) {
      if (Number.isSafeInteger(additionalFeesTotalMinor + amountMinor)) {
        additionalFeesTotalMinor += amountMinor;
        if (fee.frequency === "one_time") oneTimeAdditionalFeesMinor += amountMinor;
        else recurringAdditionalFeesMinor += amountMinor;
      } else {
        hasInvalidFees = true;
      }
    } else if (fee.basis === "fixed") {
      hasInvalidFees = true;
    }
    return {
      id: fee.id,
      label: additionalFeeLabel(fee),
      display: additionalFeeDisplay(fee),
      frequency: fee.frequency,
      basis: fee.basis,
      amountMinor,
    };
  });

  const initialTotal = safePriceMinor === null || safeInspectionFeeMinor === null
    ? null
    : BigInt(safePriceMinor) + BigInt(oneTimeAdditionalFeesMinor) + BigInt(safeInspectionFeeMinor);
  const initialPackageTotalMinor =
    initialTotal !== null && initialTotal <= BigInt(Number.MAX_SAFE_INTEGER)
      ? Number(initialTotal)
      : null;
  if (initialTotal !== null && initialPackageTotalMinor === null) hasInvalidFees = true;

  return {
    priceMinor: safePriceMinor,
    maintenanceFeeMinor: safeMaintenanceMinor,
    lines,
    additionalFeesTotalMinor,
    oneTimeAdditionalFeesMinor,
    recurringAdditionalFeesMinor,
    inspectionFeeMinor: safeInspectionFeeMinor ?? 0,
    initialPackageTotalMinor,
    hasInvalidFees,
  };
}

export function resolveCityName(draft: Pick<ListingDraft, "city" | "otherCity">): string {
  if (draft.city === OTHER_CITY_VALUE) {
    return draft.otherCity.trim();
  }

  return NIGERIAN_CITIES.find((city) => city.value === draft.city)?.label ?? "";
}

export function resolveStateName(draft: Pick<ListingDraft, "city" | "otherState">): string {
  if (draft.city === OTHER_CITY_VALUE) {
    return draft.otherState;
  }

  return NIGERIAN_CITIES.find((city) => city.value === draft.city)?.state ?? "";
}

export function formatPublicPropertyLocation(input: {
  area?: string | null;
  city?: string | null;
  state?: string | null;
}): string {
  return (
    [input.area, input.city, input.state]
      .map((part) => part?.trim())
      .filter(Boolean)
      .join(", ") || "Location available on request"
  );
}

/**
 * Build a Google Maps search link using only publicly displayed location
 * fields. Exact street addresses, coordinates and contact details must never
 * be passed to this helper.
 */
export function publicLocationMapUrl(input: {
  area?: string | null;
  city?: string | null;
  state?: string | null;
}): string {
  const query = formatPublicPropertyLocation(input);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function propertyTypeForDraft(
  draft: Pick<ListingDraft, "propertyCategory" | "homeType">,
):
  | "apartment"
  | "house"
  | "duplex"
  | "bungalow"
  | "land"
  | "commercial"
  | "other" {
  if (draft.propertyCategory === "land") return "land";
  if (draft.propertyCategory === "commercial") return "commercial";
  if (draft.homeType === "duplex") return "duplex";
  if (draft.homeType === "bungalow") return "bungalow";
  if (["apartment", "self-contained", "studio", "penthouse"].includes(draft.homeType)) {
    return "apartment";
  }
  if (["detached-house", "semi-detached-house", "terraced-house"].includes(draft.homeType)) {
    return "house";
  }
  if (draft.homeType === "land-plot") return "land";
  if (["office-space", "shop", "warehouse"].includes(draft.homeType)) return "commercial";
  return "other";
}

export function purposeForDraft(draft: Pick<ListingDraft, "adType">): "rent" | "sale" {
  return draft.adType === "resale" ? "sale" : "rent";
}

export function bedroomCount(value: string): number | null {
  if (value === "na" || value === "") return null;
  if (value === "5+") return 5;
  const count = Number(value);
  return Number.isInteger(count) && count > 0 ? count : null;
}

export function roomCount(value: string): number | null {
  if (value === "0") return 0;
  if (value === "5+") return 5;
  const count = Number(value);
  return Number.isInteger(count) && count > 0 ? count : null;
}

export function listingTitle(draft: ListingDraft): string {
  const beds = bedroomCount(draft.bhk);
  const homeType = homeTypeLabel(draft.homeType).toLowerCase();
  const typeLabel = draft.bhk === "na" ? homeType : `${beds ?? 0}-bedroom ${homeType}`;
  const purpose = purposeForDraft(draft) === "sale" ? "for sale" : "for rent";
  const propertyName = draft.apartmentName.trim();
  return `${propertyName ? `${propertyName} — ` : ""}${typeLabel} ${purpose} in ${resolveCityName(draft)}`;
}

export function listingDescription(draft: ListingDraft): string {
  const place = draft.area.trim()
    ? `${draft.area.trim()}, ${resolveCityName(draft)}`
    : resolveCityName(draft);
  const amenities = draft.amenities.map(amenityLabel);
  const featureCopy = amenities.length ? ` Features include ${amenities.join(", ")}.` : "";
  return `${listingTitle(draft)}. Located in ${place}, ${resolveStateName(draft)}.${featureCopy}`;
}

export function amenityLabel(slug: string): string {
  for (const group of AMENITY_GROUPS) {
    const amenity = group.options.find((option) => option.slug === slug);
    if (amenity) return amenity.label;
  }

  return slug;
}

export function categoryLabel(value: ListingCategory | ""): string {
  return PROPERTY_CATEGORY_OPTIONS.find((option) => option.value === value)?.label ?? "";
}

export function adTypeLabel(value: ListingAdType | ""): string {
  return AD_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? "";
}

export function homeTypeLabel(value: string): string {
  return HOME_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? "";
}

export function bhkLabel(value: string): string {
  return BHK_OPTIONS.find((option) => option.value === value)?.label ?? "";
}

export function isStepValid(step: ListingStep, draft: ListingDraft): boolean {
  switch (step) {
    case 1: {
      const validCity =
        draft.city === OTHER_CITY_VALUE
          ? draft.otherCity.trim().length >= 2 &&
            !hasPublicContactDetails(draft.otherCity) &&
            NIGERIAN_STATES.includes(draft.otherState as (typeof NIGERIAN_STATES)[number])
          : NIGERIAN_CITIES.some((city) => city.value === draft.city);
      return (
        validCity &&
        PROPERTY_CATEGORY_OPTIONS.some((option) => option.value === draft.propertyCategory) &&
        AD_TYPE_OPTIONS.some((option) => option.value === draft.adType) &&
        draft.exactAddress.trim().length >= 5
      );
    }
    case 2:
      return (
        HOME_TYPE_OPTIONS.some((option) => option.value === draft.homeType) &&
        BHK_OPTIONS.some((option) => option.value === draft.bhk) &&
        ROOM_COUNT_OPTIONS.some((option) => option.value === draft.bathrooms) &&
        ROOM_COUNT_OPTIONS.some((option) => option.value === draft.toilets) &&
        !hasPublicContactDetails(draft.apartmentName) &&
        !hasPublicContactDetails(draft.area)
      );
    case 3:
      return (
        isPositiveNaira(draft.expectedRent) &&
        (!draft.inspectionFeeAvailable || isPositiveNaira(draft.inspectionFee)) &&
        (draft.maintenance === "" || /^\d+$/.test(draft.maintenance)) &&
        draft.additionalFees.every(isAdditionalFeeValid) &&
        listingFinancialBreakdown(draft).additionalFeesTotalMinor >= 0
      );
    case 4:
    case 5:
      return true;
  }
}

export function stepValidationMessage(step: ListingStep, draft: ListingDraft): string {
  switch (step) {
    case 1:
      if (draft.city === OTHER_CITY_VALUE && draft.otherCity.trim().length < 2) {
        return "Enter the name of your city to continue.";
      }
      if (draft.city === OTHER_CITY_VALUE && hasPublicContactDetails(draft.otherCity)) {
        return "Remove phone numbers, emails or website links from the city field.";
      }
      if (
        draft.city === OTHER_CITY_VALUE &&
        !NIGERIAN_STATES.includes(draft.otherState as (typeof NIGERIAN_STATES)[number])
      ) {
        return "Choose the state where your property is located.";
      }
      if (
        !NIGERIAN_CITIES.some((city) => city.value === draft.city) &&
        draft.city !== OTHER_CITY_VALUE
      ) {
        return "Choose the city where your property is located to continue.";
      }
      if (!PROPERTY_CATEGORY_OPTIONS.some((option) => option.value === draft.propertyCategory)) {
        return "Choose a property type to continue.";
      }
      if (!AD_TYPE_OPTIONS.some((option) => option.value === draft.adType)) {
        return "Choose an ad type to continue.";
      }
      if (draft.exactAddress.trim().length < 5) {
        return "Enter the property's exact address. It will stay private.";
      }
      return "";
    case 2:
      if (!HOME_TYPE_OPTIONS.some((option) => option.value === draft.homeType)) {
        return "Select the home type.";
      }
      if (!BHK_OPTIONS.some((option) => option.value === draft.bhk)) {
        return "Select the number of bedrooms.";
      }
      if (!ROOM_COUNT_OPTIONS.some((option) => option.value === draft.bathrooms)) {
        return "Select the number of bathrooms.";
      }
      if (!ROOM_COUNT_OPTIONS.some((option) => option.value === draft.toilets)) {
        return "Select the number of toilets.";
      }
      if (hasPublicContactDetails(draft.apartmentName) || hasPublicContactDetails(draft.area)) {
        return "Remove phone numbers, emails or website links from the public property name and area.";
      }
      return "";
    case 3:
      if (!isPositiveNaira(draft.expectedRent)) {
        return "Enter the expected rent or sale price in Naira as a whole number greater than zero.";
      }
      if (draft.maintenance !== "" && !/^\d+$/.test(draft.maintenance)) {
        return "Maintenance should be a whole number in Naira, or left blank.";
      }
      if (draft.inspectionFeeAvailable && !isPositiveNaira(draft.inspectionFee)) {
        return "Enter a valid inspection fee in Naira, or turn off inspection-fee availability.";
      }
      for (const fee of draft.additionalFees) {
        const feeError = additionalFeeValidationError(fee);
        if (feeError) return feeError;
      }
      return "";
    case 4:
    case 5:
      return "";
  }
}
