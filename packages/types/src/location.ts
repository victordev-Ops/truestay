export type LocationPoint = {
  lat: number;
  lng: number;
};

export type AddressSuggestion = {
  address: string;
  point: LocationPoint;
  provider: "photon" | "nominatim";
};

export const NIGERIA_BOUNDS = {
  minLat: 4.2,
  maxLat: 13.9,
  minLng: 2.6,
  maxLng: 14.8,
} as const;

export function isValidCoordinates(value: unknown): value is LocationPoint {
  if (!value || typeof value !== "object") return false;
  const point = value as { lat?: unknown; lng?: unknown };
  return (
    typeof point.lat === "number" &&
    Number.isFinite(point.lat) &&
    point.lat >= -90 &&
    point.lat <= 90 &&
    typeof point.lng === "number" &&
    Number.isFinite(point.lng) &&
    point.lng >= -180 &&
    point.lng <= 180
  );
}

export function isInNigeria(value: unknown): value is LocationPoint {
  return (
    isValidCoordinates(value) &&
    value.lat >= NIGERIA_BOUNDS.minLat &&
    value.lat <= NIGERIA_BOUNDS.maxLat &&
    value.lng >= NIGERIA_BOUNDS.minLng &&
    value.lng <= NIGERIA_BOUNDS.maxLng
  );
}

export function normalizeLocationQuery(query: string): string {
  return query.trim().replace(/\s+/g, " ").slice(0, 200);
}

function cleanText(value: unknown, maxLength = 240): string {
  if (typeof value !== "string") return "";
  return value.trim().replace(/\s+/g, " ").slice(0, maxLength);
}

function pointKey(point: LocationPoint): string {
  return `${point.lat.toFixed(5)},${point.lng.toFixed(5)}`;
}

function dedupeSuggestions(suggestions: AddressSuggestion[]): AddressSuggestion[] {
  const seen = new Set<string>();
  const unique: AddressSuggestion[] = [];
  for (const suggestion of suggestions) {
    const key = `${cleanText(suggestion.address).toLowerCase()}|${pointKey(suggestion.point)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(suggestion);
  }
  return unique.slice(0, 8);
}

/** Validate and normalize a Photon GeoJSON response. */
export function parsePhotonSuggestions(payload: unknown): AddressSuggestion[] {
  if (!payload || typeof payload !== "object") return [];
  const features = (payload as { features?: unknown }).features;
  if (!Array.isArray(features)) return [];
  const suggestions: AddressSuggestion[] = [];
  for (const feature of features) {
    if (!feature || typeof feature !== "object") continue;
    const geometry = (feature as { geometry?: unknown }).geometry;
    const coordinates =
      geometry && typeof geometry === "object"
        ? (geometry as { coordinates?: unknown }).coordinates
        : null;
    if (!Array.isArray(coordinates) || coordinates.length < 2) continue;
    const lng = Number(coordinates[0]);
    const lat = Number(coordinates[1]);
    const point = { lat, lng };
    if (!isInNigeria(point)) continue;
    const props =
      (feature as { properties?: unknown }).properties &&
      typeof (feature as { properties?: unknown }).properties === "object"
        ? ((feature as { properties?: Record<string, unknown> }).properties ?? {})
        : {};
    const country = cleanText(props.country).toLowerCase();
    const countryCode = cleanText(props.countrycode).toLowerCase();
    if (country !== "nigeria" && countryCode !== "ng") continue;
    const parts = [
      props.name,
      props.street,
      props.district,
      props.city,
      props.state,
      props.country,
    ]
      .map((part) => cleanText(part))
      .filter((part) => part.length > 0)
      .filter((part, index, all) => all.indexOf(part) === index);
    const address = cleanText(parts.join(", "), 300);
    if (!address) continue;
    suggestions.push({ address, point, provider: "photon" });
  }
  return dedupeSuggestions(suggestions);
}

/** Validate and normalize a Nominatim search response. */
export function parseNominatimSuggestions(payload: unknown): AddressSuggestion[] {
  if (!Array.isArray(payload)) return [];
  const suggestions: AddressSuggestion[] = [];
  for (const item of payload) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const latValue = typeof row.lat === "string" || typeof row.lat === "number" ? row.lat : NaN;
    const lngValue = typeof row.lon === "string" || typeof row.lon === "number" ? row.lon : NaN;
    const lat = Number(latValue);
    const lng = Number(lngValue);
    const point = { lat, lng };
    if (!isInNigeria(point)) continue;
    const address = cleanText(row.display_name, 300);
    if (!address) continue;
    suggestions.push({ address, point, provider: "nominatim" });
  }
  return dedupeSuggestions(suggestions);
}
