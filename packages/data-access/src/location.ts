import {
  normalizeLocationQuery,
  parseNominatimSuggestions,
  parsePhotonSuggestions,
  type AddressSuggestion,
} from "@truestay/types";

const PHOTON_ENDPOINT = "https://photon.komoot.io/api/";
const NOMINATIM_ENDPOINT = "https://nominatim.openstreetmap.org/search";

const PROVIDER_MIN_INTERVAL_MS = {
  photon: 400,
  nominatim: 1100,
} as const;

type Provider = keyof typeof PROVIDER_MIN_INTERVAL_MS;
const lastProviderRequestAt: Record<Provider, number> = {
  photon: 0,
  nominatim: 0,
};

function abortError(): Error {
  const error = new Error("Aborted");
  error.name = "AbortError";
  return error;
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function throttleProvider(provider: Provider, signal?: AbortSignal): Promise<void> {
  const waitMs =
    lastProviderRequestAt[provider] +
    PROVIDER_MIN_INTERVAL_MS[provider] -
    Date.now();
  await wait(waitMs, signal);
  if (signal?.aborted) throw abortError();
  lastProviderRequestAt[provider] = Date.now();
}

async function fetchJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok) {
    throw new Error(`Address provider returned HTTP ${response.status}.`);
  }
  return response.json();
}

async function searchPhoton(query: string, signal?: AbortSignal): Promise<AddressSuggestion[]> {
  await throttleProvider("photon", signal);
  const params = new URLSearchParams({
    q: query,
    limit: "6",
    lang: "en",
    lat: "9.082",
    lon: "8.6753",
    bbox: "2.6,4.2,14.8,13.9",
  });
  const payload = await fetchJson(`${PHOTON_ENDPOINT}?${params.toString()}`, signal);
  return parsePhotonSuggestions(payload);
}

async function searchNominatim(
  query: string,
  signal?: AbortSignal,
): Promise<AddressSuggestion[]> {
  await throttleProvider("nominatim", signal);
  const params = new URLSearchParams({
    q: query,
    format: "jsonv2",
    addressdetails: "1",
    countrycodes: "ng",
    viewbox: "2.6,13.9,14.8,4.2",
    bounded: "1",
    limit: "6",
    "accept-language": "en",
  });
  const payload = await fetchJson(`${NOMINATIM_ENDPOINT}?${params.toString()}`, signal);
  return parseNominatimSuggestions(payload);
}

export interface NigeriaAddressSearchResult {
  suggestions: AddressSuggestion[];
  provider: Provider;
}

/**
 * Search Nigerian addresses with provider fallback. Photon is tried first;
 * Nominatim is used when Photon is unavailable or has no matches. Each
 * provider is throttled to respect its public usage policy.
 */
export async function searchNigeriaAddresses(
  query: string,
  options: { signal?: AbortSignal } = {},
): Promise<NigeriaAddressSearchResult> {
  const normalized = normalizeLocationQuery(query);
  if (normalized.length < 3) return { suggestions: [], provider: "photon" };
  const { signal } = options;
  if (signal?.aborted) throw abortError();

  let photonError: unknown = null;
  let photonSucceeded = false;
  try {
    const suggestions = await searchPhoton(normalized, signal);
    photonSucceeded = true;
    if (suggestions.length > 0) return { suggestions, provider: "photon" };
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
      throw abortError();
    }
    photonError = error;
  }

  try {
    const suggestions = await searchNominatim(normalized, signal);
    return { suggestions, provider: "nominatim" };
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === "AbortError")) {
      throw abortError();
    }
    if (photonSucceeded) return { suggestions: [], provider: "photon" };
    throw new Error(
      "The address search service could not be reached. Check your connection, or place the pin manually on the map.",
      { cause: photonError ?? error },
    );
  }
}
