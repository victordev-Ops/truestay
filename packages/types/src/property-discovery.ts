/**
 * Device-local property discovery helpers shared by web and mobile.
 *
 * Saved properties and recent searches are convenience data on the current
 * device, not account records. The storage keys and serialized search hrefs
 * are identical across clients so a user's experience stays consistent.
 */

export const SAVED_PROPERTIES_KEY = "truestay.home.saved-properties";
export const RECENT_PROPERTY_SEARCHES_KEY = "truestay.property.recent-searches";
export const MAX_RECENT_PROPERTY_SEARCHES = 5;

export type PropertySearchMode = "rent" | "sale" | "commercial" | "all";

export interface RecentPropertySearch {
  href: string;
  query: string;
  mode: PropertySearchMode;
  propertyType: string;
  bedrooms: string;
  maxPrice: string;
  savedAt: number;
}

export interface PropertySearchInput {
  query: string;
  mode: PropertySearchMode;
  propertyType: string;
  bedrooms: string;
  maxPrice: string;
}

/** Minimal published-property fields used by discovery matching. */
export interface DiscoverableProperty {
  title: string;
  description: string;
  city: string;
  area: string | null;
  state: string;
  purpose: "rent" | "sale";
  property_type: string;
  bedrooms: number | null;
  price_minor: number;
}

function safeRead<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function readSavedPropertyIds(): string[] {
  const value: unknown = safeRead<unknown>(SAVED_PROPERTIES_KEY, []);
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

export function writeSavedPropertyIds(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAVED_PROPERTIES_KEY, JSON.stringify([...new Set(ids)]));
  } catch {
    // Saving is a convenience; the discovery feed remains usable if storage is blocked.
  }
}

export function readRecentPropertySearches(): RecentPropertySearch[] {
  const value: unknown = safeRead<unknown>(RECENT_PROPERTY_SEARCHES_KEY, []);
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is RecentPropertySearch => {
      if (!item || typeof item !== "object") return false;
      const candidate = item as Partial<RecentPropertySearch>;
      return (
        typeof candidate.href === "string" &&
        (candidate.href === "/properties" || candidate.href.startsWith("/properties?")) &&
        typeof candidate.query === "string" &&
        (candidate.mode === "rent" ||
          candidate.mode === "sale" ||
          candidate.mode === "commercial" ||
          candidate.mode === "all") &&
        typeof candidate.propertyType === "string" &&
        typeof candidate.bedrooms === "string" &&
        typeof candidate.maxPrice === "string" &&
        typeof candidate.savedAt === "number"
      );
    })
    .slice(0, MAX_RECENT_PROPERTY_SEARCHES);
}

export function recordRecentPropertySearch(input: PropertySearchInput): RecentPropertySearch[] {
  if (typeof window === "undefined") return [];

  const params = new URLSearchParams();
  const query = input.query.trim();
  if (query) params.set("q", query);
  if (input.mode === "commercial") {
    params.set("type", "commercial");
  } else {
    if (input.mode !== "all") params.set("purpose", input.mode);
    if (input.propertyType !== "all") params.set("type", input.propertyType);
  }
  if (input.bedrooms !== "all") params.set("bedrooms", input.bedrooms);
  if (input.maxPrice) params.set("max_price", input.maxPrice);

  const serialized = params.toString();
  const href = `/properties${serialized ? `?${serialized}` : ""}`;
  const next: RecentPropertySearch = {
    href,
    query,
    mode: input.mode,
    propertyType: input.mode === "commercial" ? "commercial" : input.propertyType,
    bedrooms: input.bedrooms,
    maxPrice: input.maxPrice,
    savedAt: Date.now(),
  };
  const searches = [
    next,
    ...readRecentPropertySearches().filter((item) => item.href !== href),
  ].slice(0, MAX_RECENT_PROPERTY_SEARCHES);

  try {
    window.localStorage.setItem(RECENT_PROPERTY_SEARCHES_KEY, JSON.stringify(searches));
  } catch {
    // Recent searches are device-local convenience data, not account records.
  }
  return searches;
}

export function recordRecentPropertySearchFromParams(params: URLSearchParams): void {
  const hasExplicitFilters = ["q", "type", "bedrooms", "max_price", "view"].some((key) =>
    params.has(key),
  );
  if (!hasExplicitFilters) return;
  const type = params.get("type") ?? "all";
  const purpose = params.get("purpose");
  const mode: PropertySearchMode =
    type === "commercial"
      ? "commercial"
      : purpose === "rent" || purpose === "sale"
        ? purpose
        : "all";
  recordRecentPropertySearch({
    query: params.get("q") ?? "",
    mode,
    propertyType: type,
    bedrooms: params.get("bedrooms") ?? "all",
    maxPrice: params.get("max_price") ?? "",
  });
}

export function matchesRecentPropertySearch(
  property: DiscoverableProperty,
  search: RecentPropertySearch,
): boolean {
  if (search.mode === "commercial" && property.property_type !== "commercial") return false;
  if (search.mode !== "all" && search.mode !== "commercial" && property.purpose !== search.mode) {
    return false;
  }
  if (search.propertyType !== "all" && property.property_type !== search.propertyType) {
    return false;
  }

  const minimumBedrooms = search.bedrooms === "all" ? null : Number(search.bedrooms);
  if (
    minimumBedrooms !== null &&
    Number.isFinite(minimumBedrooms) &&
    (property.bedrooms ?? 0) < minimumBedrooms
  ) {
    return false;
  }

  const maximumPrice = search.maxPrice ? Number(search.maxPrice) : null;
  if (
    maximumPrice !== null &&
    Number.isFinite(maximumPrice) &&
    Number(property.price_minor) / 100 > maximumPrice
  ) {
    return false;
  }

  const term = search.query.trim().toLocaleLowerCase();
  if (!term) return true;
  return [property.title, property.city, property.area, property.state, property.description]
    .filter(Boolean)
    .some((value) => String(value).toLocaleLowerCase().includes(term));
}

export function describeRecentPropertySearch(search: RecentPropertySearch): string {
  const parts: string[] = [];
  parts.push(
    search.mode === "commercial"
      ? "Commercial"
      : search.mode === "sale"
        ? "For sale"
        : search.mode === "rent"
          ? "For rent"
          : "All properties",
  );
  if (search.query) parts.push(search.query);
  if (search.propertyType !== "all" && search.propertyType !== "commercial") {
    parts.push(search.propertyType.replaceAll("_", " "));
  }
  if (search.bedrooms !== "all") parts.push(`${search.bedrooms}+ bedrooms`);
  if (search.maxPrice) parts.push(`up to ₦${Number(search.maxPrice).toLocaleString("en-NG")}`);
  return parts.join(" · ");
}
