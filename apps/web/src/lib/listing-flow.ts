/**
 * UI options and pure helpers for the web property listing flow.
 *
 * These are client-side flow choices tailored for the Nigerian market. They
 * intentionally do not change the approved property enums or business rules in
 * the backend schema; the final mapping to persisted listing fields will be
 * handled by the backend listing workflow once it is enabled.
 */

export type ListingCategory = "residential" | "commercial" | "land";

export type ListingAdType = "rent" | "resale" | "pg" | "flatmates";

export type ListingStep = 1 | 2 | 3 | 4;

export interface ListingDraft {
  city: string;
  otherCity: string;
  propertyCategory: ListingCategory | "";
  adType: ListingAdType | "";
  homeType: string;
  apartmentName: string;
  bhk: string;
  expectedRent: string;
  maintenance: string;
}

export const MEDIA_SLOT_COUNT = 6;
export const OTHER_CITY_VALUE = "other";
export const MAX_NAIRA_DIGITS = 12;

export const LISTING_STEPS: readonly { id: ListingStep; label: string; title: string; description: string }[] = [
  {
    id: 1,
    label: "City",
    title: "Where is your property?",
    description: "Choose the city where your property is located so the right tenants and buyers can find it.",
  },
  {
    id: 2,
    label: "Type",
    title: "What are you listing?",
    description: "Pick the property type, then choose the ad type that best describes your offer.",
  },
  {
    id: 3,
    label: "Details",
    title: "Tell us the essentials",
    description: "Share the key details tenants and buyers need. We keep this short so you can post quickly.",
  },
  {
    id: 4,
    label: "Photos",
    title: "Add photos of your property",
    description: "Upload up to six photos. Clear, well-lit images help your listing stand out.",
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

export function createEmptyListingDraft(): ListingDraft {
  return {
    city: "",
    otherCity: "",
    propertyCategory: "",
    adType: "",
    homeType: "",
    apartmentName: "",
    bhk: "",
    expectedRent: "",
    maintenance: "",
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

export function isPositiveNaira(value: string): boolean {
  return /^[1-9]\d*$/.test(digitsOnly(value));
}

export function resolveCityName(draft: Pick<ListingDraft, "city" | "otherCity">): string {
  if (draft.city === OTHER_CITY_VALUE) {
    return draft.otherCity.trim();
  }

  return NIGERIAN_CITIES.find((city) => city.value === draft.city)?.label ?? "";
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
      if (draft.city === OTHER_CITY_VALUE) {
        return draft.otherCity.trim().length >= 2;
      }
      return NIGERIAN_CITIES.some((city) => city.value === draft.city);
    }
    case 2:
      return (
        PROPERTY_CATEGORY_OPTIONS.some((option) => option.value === draft.propertyCategory) &&
        AD_TYPE_OPTIONS.some((option) => option.value === draft.adType)
      );
    case 3:
      return (
        HOME_TYPE_OPTIONS.some((option) => option.value === draft.homeType) &&
        BHK_OPTIONS.some((option) => option.value === draft.bhk) &&
        isPositiveNaira(draft.expectedRent) &&
        (draft.maintenance === "" || /^\d+$/.test(draft.maintenance))
      );
    case 4:
      return true;
  }
}

export function stepValidationMessage(step: ListingStep, draft: ListingDraft): string {
  switch (step) {
    case 1:
      if (draft.city === OTHER_CITY_VALUE && draft.otherCity.trim().length < 2) {
        return "Enter the name of your city to continue.";
      }
      return "Choose the city where your property is located to continue.";
    case 2:
      if (!PROPERTY_CATEGORY_OPTIONS.some((option) => option.value === draft.propertyCategory)) {
        return "Choose a property type to continue.";
      }
      return "Choose an ad type to continue.";
    case 3:
      if (!HOME_TYPE_OPTIONS.some((option) => option.value === draft.homeType)) {
        return "Select the home type.";
      }
      if (!BHK_OPTIONS.some((option) => option.value === draft.bhk)) {
        return "Select the BHK for your property.";
      }
      if (!isPositiveNaira(draft.expectedRent)) {
        return "Enter the expected rent in Naira as a whole number greater than zero.";
      }
      return "Maintenance should be a whole number in Naira, or left blank.";
    case 4:
      return "";
  }
}
