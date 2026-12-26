"use client";

import { useEffect, useRef, useState } from "react";
import {
  searchNigeriaAddresses,
  type NigeriaAddressSearchResult,
} from "@truestay/data-access";
import {
  isValidCoordinates,
  isInNigeria,
  normalizeLocationQuery,
  type AddressSuggestion,
  type LocationPoint,
} from "@truestay/types";

type Coordinates = LocationPoint;
type LeafletLatLng = { lat: number; lng: number };
type LeafletMarker = {
  setLatLng(point: Coordinates): LeafletMarker;
  on(event: string, callback: () => void): LeafletMarker;
  getLatLng(): LeafletLatLng;
  addTo(map: LeafletMap): LeafletMarker;
  remove(): void;
};
type LeafletMap = {
  setView(point: Coordinates, zoom: number): LeafletMap;
  on(event: string, callback: (event: { latlng: LeafletLatLng }) => void): LeafletMap;
  remove(): void;
  invalidateSize(): void;
};
type LeafletTileLayer = {
  remove(): unknown;
  addTo(map: LeafletMap): unknown;
  on(event: string, callback: () => void): LeafletTileLayer;
};
type LeafletApi = {
  map(element: HTMLElement, options?: Record<string, unknown>): LeafletMap;
  tileLayer(url: string, options: Record<string, unknown>): LeafletTileLayer;
  marker(point: Coordinates, options?: Record<string, unknown>): LeafletMarker;
};
declare global {
  interface Window { L?: LeafletApi }
}

const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";

let leafletLoader: Promise<LeafletApi> | null = null;
function loadLeaflet(): Promise<LeafletApi> {
  if (typeof window === "undefined") return Promise.reject(new Error("Map can only load in a browser."));
  if (leafletLoader) return leafletLoader;

  // Wait for the stylesheet as well as the script: without Leaflet's CSS the tiles render as a broken grid.
  const addAsset = (tag: "link" | "script", url: string) => new Promise<void>((resolve, reject) => {
    const element = document.createElement(tag);
    element.onload = () => resolve();
    element.onerror = () => { element.remove(); reject(new Error("Could not load the map library. Check your internet connection.")); };
    if (element instanceof HTMLLinkElement) { element.rel = "stylesheet"; element.href = url; }
    else element.src = url;
    document.head.appendChild(element);
  });
  const addWithFallback = (tag: "link" | "script", url: string) =>
    addAsset(tag, url).catch(() => addAsset(tag, url.replace("https://unpkg.com/", "https://cdn.jsdelivr.net/npm/")));
  leafletLoader = Promise.all([addWithFallback("link", LEAFLET_CSS), addWithFallback("script", LEAFLET_JS)])
    .then(() => { if (!window.L) throw new Error("Leaflet loaded but its map API was not found."); return window.L; })
    .catch((error: unknown) => { leafletLoader = null; throw error; });
  return leafletLoader;
}

type PreviewLocation = { point: Coordinates; address?: string };

export function PropertyLocationPicker({
  address,
  latitude,
  longitude,
  onAddressChange,
  onCoordinatesChange,
}: {
  address: string;
  latitude: number | null;
  longitude: number | null;
  onAddressChange: (value: string) => void;
  onCoordinatesChange: (latitude: number | null, longitude: number | null) => void;
}) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const leafletRef = useRef<LeafletApi | null>(null);
  const mapInstance = useRef<LeafletMap | null>(null);
  const previewMarker = useRef<LeafletMarker | null>(null);
  const addressChangeRef = useRef(onAddressChange);
  const coordinatesChangeRef = useRef(onCoordinatesChange);
  const previewRef = useRef<PreviewLocation | null>(null);
  const selectedSuggestionRef = useRef("");
  const hasEditedAddressRef = useRef(false);
  const searchSeqRef = useRef(0);
  const activeControllerRef = useRef<AbortController | null>(null);
  const resizeCleanupRef = useRef<(() => void) | null>(null);
  const [preview, setPreviewState] = useState<PreviewLocation | null>(null);
  const [mapStatus, setMapStatus] = useState("Loading map…");
  const [mapError, setMapError] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [searchNotice, setSearchNotice] = useState("");
  const [suggestions, setSuggestions] = useState<AddressSuggestion[]>([]);
  const [mapReady, setMapReady] = useState(false);

  useEffect(() => {
    addressChangeRef.current = onAddressChange;
    coordinatesChangeRef.current = onCoordinatesChange;
  }, [onAddressChange, onCoordinatesChange]);

  function ensureMarker(point: Coordinates): LeafletMarker | null {
    const L = leafletRef.current;
    const map = mapInstance.current;
    if (!L || !map) return null;
    if (!previewMarker.current) {
      const marker = L.marker(point, { draggable: true }).addTo(map);
      marker.on("dragend", () => {
        const moved = marker.getLatLng();
        const next: PreviewLocation = {
          point: { lat: moved.lat, lng: moved.lng },
          address: previewRef.current?.address,
        };
        previewRef.current = next;
        setPreviewState(next);
        setSearchError("");
      });
      previewMarker.current = marker;
    } else {
      previewMarker.current.setLatLng(point);
    }
    return previewMarker.current;
  }

  function removeMarker() {
    previewMarker.current?.remove();
    previewMarker.current = null;
  }

  function applyPreview(next: PreviewLocation) {
    const point = { lat: next.point.lat, lng: next.point.lng };
    const normalized: PreviewLocation = { point, address: next.address };
    previewRef.current = normalized;
    setPreviewState(normalized);
    setSearchError("");
    ensureMarker(point);
    mapInstance.current?.setView(point, 16);
  }

  function clearPreview(options: { resetMarker?: boolean } = {}) {
    previewRef.current = null;
    setPreviewState(null);
    if (options.resetMarker) {
      if (latitude !== null && longitude !== null && isValidCoordinates({ lat: latitude, lng: longitude })) {
        ensureMarker({ lat: latitude, lng: longitude });
      } else {
        removeMarker();
      }
    }
  }

  function confirmPreview() {
    const current = previewRef.current;
    if (!current || !isValidCoordinates(current.point)) return;
    if (current.address) {
      selectedSuggestionRef.current = current.address;
      addressChangeRef.current(current.address);
    }
    coordinatesChangeRef.current(current.point.lat, current.point.lng);
    previewRef.current = null;
    setPreviewState(null);
    setSuggestions([]);
    setSearchNotice("");
    setSearchError("");
    setMapError("");
    ensureMarker(current.point);
  }

  async function executeSearch(
    query: string,
    controller: AbortController,
    sequence: number,
  ): Promise<void> {
    setSearching(true);
    setSearchError("");
    setSearchNotice("");
    try {
      const result: NigeriaAddressSearchResult = await searchNigeriaAddresses(query, {
        signal: controller.signal,
      });
      if (controller.signal.aborted || sequence !== searchSeqRef.current) return;
      setSuggestions(result.suggestions);
      if (result.suggestions.length === 0) {
        setSearchNotice(
          "No matching Nigerian address was found. Try a nearby landmark or place the pin manually on the map.",
        );
      } else {
        applyPreview({
          point: result.suggestions[0].point,
          address: result.suggestions[0].address,
        });
        setSearchNotice("Best match previewed on the map. Confirm it to use this location.");
      }
    } catch (cause) {
      if (controller.signal.aborted || sequence !== searchSeqRef.current) return;
      if (cause instanceof Error && cause.name === "AbortError") return;
      setSuggestions([]);
      setSearchError(
        cause instanceof Error
          ? cause.message
          : "Address suggestions could not be loaded. Check your connection or place the pin manually.",
      );
    } finally {
      if (sequence === searchSeqRef.current && !controller.signal.aborted) {
        setSearching(false);
      }
    }
  }

  useEffect(() => {
    if (!hasEditedAddressRef.current) return;
    const query = normalizeLocationQuery(address);
    if (query.length < 3 || selectedSuggestionRef.current === address.trim()) {
      if (selectedSuggestionRef.current === address.trim()) {
        selectedSuggestionRef.current = "";
      }
      setSuggestions([]);
      setSearching(false);
      setSearchError("");
      setSearchNotice("");
      return;
    }
    const controller = new AbortController();
    const sequence = ++searchSeqRef.current;
    const timer = window.setTimeout(() => {
      activeControllerRef.current = controller;
      void executeSearch(query, controller, sequence);
    }, 450);
    return () => {
      window.clearTimeout(timer);
      if (activeControllerRef.current === controller) activeControllerRef.current = null;
      controller.abort();
    };
    // The debounced autocomplete runs only when the user types a new address.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);

  useEffect(() => {
    let active = true;
    let createdMap: LeafletMap | null = null;
    void loadLeaflet().then((L) => {
      if (!active || !mapRef.current) return;
      leafletRef.current = L;
      const initialPoint =
        isValidCoordinates({ lat: latitude, lng: longitude })
          ? { lat: Number(latitude), lng: Number(longitude) }
          : { lat: 9.082, lng: 8.6753 };
      const map = L.map(mapRef.current, { scrollWheelZoom: true }).setView(
        initialPoint,
        isValidCoordinates({ lat: latitude, lng: longitude }) ? 16 : 6,
      );
      createdMap = map;
      mapInstance.current = map;
      map.on("click", (event) => {
        const next: PreviewLocation = {
          point: { lat: event.latlng.lat, lng: event.latlng.lng },
          address: previewRef.current?.address,
        };
        previewRef.current = next;
        setPreviewState(next);
        setSearchError("");
        ensureMarker(next.point);
      });

      const addTileLayer = (index: number) => {
        if (!active || index >= 3) return;
        const sources = [
          ["https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }, "OpenStreetMap"],
          ["https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png", { maxZoom: 20, subdomains: "abcd", attribution: '&copy; OpenStreetMap contributors &copy; CARTO' }, "CARTO"],
          ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", { maxZoom: 19, attribution: "Tiles &copy; Esri" }, "Esri"],
        ] as const;
        const [url, options, label] = sources[index];
        let loaded = false;
        let fallbackQueued = false;
        // OSM blocks tile requests that arrive without a Referer.
        const layer = L.tileLayer(url, { referrerPolicy: "strict-origin-when-cross-origin", ...options });
        const tryFallback = () => {
          if (loaded || fallbackQueued || index >= 2 || !active) return;
          fallbackQueued = true;
          window.setTimeout(() => {
            if (loaded || !active) return;
            setMapStatus(`${label} tiles unavailable. Trying another map provider…`);
            layer.remove();
            addTileLayer(index + 1);
          }, 800);
        };
        layer.on("tileload", () => {
          loaded = true;
          setMapReady(true);
          setMapStatus("Map ready. Tap the map or drag the pin, then confirm the location.");
        });
        layer.on("tileerror", tryFallback);
        layer.addTo(map);
        if (index === 0) window.setTimeout(tryFallback, 4500);
      };
      addTileLayer(0);

      if (previewRef.current) {
        const pending = previewRef.current;
        ensureMarker(pending.point);
        map.setView(pending.point, 16);
      } else if (isValidCoordinates({ lat: latitude, lng: longitude })) {
        ensureMarker({ lat: Number(latitude), lng: Number(longitude) });
      }

      const invalidate = () => map.invalidateSize();
      window.requestAnimationFrame(invalidate);
      const initialResizeTimer = window.setTimeout(invalidate, 250);
      const resizeObserver =
        typeof ResizeObserver !== "undefined"
          ? new ResizeObserver(invalidate)
          : null;
      if (resizeObserver && mapRef.current) resizeObserver.observe(mapRef.current);
      window.addEventListener("resize", invalidate);
      window.addEventListener("orientationchange", invalidate);
      window.visualViewport?.addEventListener("resize", invalidate);
      resizeCleanupRef.current = () => {
        window.clearTimeout(initialResizeTimer);
        resizeObserver?.disconnect();
        window.removeEventListener("resize", invalidate);
        window.removeEventListener("orientationchange", invalidate);
        window.visualViewport?.removeEventListener("resize", invalidate);
      };
      setMapStatus("Tap the map or drag the pin to preview the exact property location. Search an address above.");
      setMapError("");
    }).catch((error: unknown) => {
      if (!active) return;
      setMapStatus("Map unavailable");
      setMapError(error instanceof Error ? error.message : "The map could not load.");
    });
    return () => {
      active = false;
      resizeCleanupRef.current?.();
      resizeCleanupRef.current = null;
      createdMap?.remove();
      mapInstance.current = null;
      previewMarker.current = null;
      leafletRef.current = null;
    };
    // Map initialises once; coordinate updates are applied through explicit preview/confirm handlers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mapInstance.current || previewRef.current) return;
    if (latitude !== null && longitude !== null && isValidCoordinates({ lat: latitude, lng: longitude })) {
      ensureMarker({ lat: latitude, lng: longitude });
    } else if (latitude === null && longitude === null) {
      removeMarker();
    }
  }, [latitude, longitude]);

  function handleAddressInput(value: string) {
    hasEditedAddressRef.current = true;
    selectedSuggestionRef.current = "";
    setSuggestions([]);
    setSearchNotice("");
    setSearchError("");
    onAddressChange(value);
    if ((latitude !== null || longitude !== null) && value.trim() !== address.trim()) {
      // A changed address no longer matches the previously confirmed pin.
      coordinatesChangeRef.current(null, null);
    }
    if (previewRef.current) {
      clearPreview({ resetMarker: true });
    }
  }

  function startManualSearch() {
    const query = normalizeLocationQuery(address);
    if (query.length < 3) {
      setSearchError("Enter at least 3 characters to search for an address.");
      return;
    }
    activeControllerRef.current?.abort();
    const controller = new AbortController();
    const sequence = ++searchSeqRef.current;
    activeControllerRef.current = controller;
    setSuggestions([]);
    setSearchNotice("");
    void executeSearch(query, controller, sequence);
  }

  function useMyLocation() {
    if (!navigator.geolocation) {
      setMapError("Location is not supported by this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        if (!isInNigeria(point)) {
          setMapError("Your current location appears to be outside Nigeria. Search for the property or place the pin manually.");
          return;
        }
        applyPreview({ point });
        setSearchNotice("Current location previewed on the map. Confirm it to use this pin.");
        setMapError("");
      },
      () => setMapError("We couldn't access your location. Check browser location permission."),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  function clearPin() {
    selectedSuggestionRef.current = "";
    clearPreview();
    removeMarker();
    coordinatesChangeRef.current(null, null);
    setSuggestions([]);
    setSearchNotice("");
  }

  const hasConfirmedPin = latitude !== null && longitude !== null;

  return (
    <div className="lf-location-picker">
      <label className="lf-field lf-location-address">
        Exact property address
        <input
          type="text"
          value={address}
          maxLength={500}
          placeholder="Search street, estate, neighbourhood, LGA or village in Nigeria"
          autoComplete="street-address"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={suggestions.length > 0}
          aria-controls="lf-location-suggestions"
          onChange={(event) => handleAddressInput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              startManualSearch();
            }
          }}
        />
        <span className="lf-optional">Private address. Suggestions are verified for Nigeria; manual entry and a manual map pin are also available.</span>
      </label>
      {searching && <p className="lf-location-loading" role="status" aria-live="polite">Searching Nigerian addresses…</p>}
      {searchNotice && <p className="lf-location-notice" role="status">{searchNotice}</p>}
      {searchError && <p className="lf-location-error" role="alert">{searchError}</p>}
      {suggestions.length > 0 && <div className="lf-location-suggestions" id="lf-location-suggestions" role="listbox" aria-label="Address suggestions">
        {suggestions.map((item, index) => <button
          type="button"
          role="option"
          aria-selected={preview?.address === item.address}
          className="lf-location-suggestion"
          key={`${item.provider}-${item.point.lat}-${item.point.lng}-${index}`}
          onClick={() => {
            applyPreview({ point: item.point, address: item.address });
            setSearchNotice("Location previewed on the map. Confirm it to use this address and pin.");
          }}
        >
          <strong>{item.address}</strong><span>Preview this result on the map before confirming</span>
        </button>)}
      </div>}
      <div className="lf-location-map-head">
        <span>{mapStatus}</span>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="lf-location-current" onClick={startManualSearch} disabled={searching}>
            {searching ? "Searching…" : "Search address"}
          </button>
          <button type="button" className="lf-location-current" onClick={useMyLocation}>Use my location</button>
          {(hasConfirmedPin || preview) && <button type="button" className="lf-location-current" onClick={clearPin}>Clear pin</button>}
        </div>
      </div>
      <div ref={mapRef} className="lf-location-map" role="application" aria-label="Choose the property's exact location on the OpenStreetMap map" />
      {!mapReady && !mapError && <p className="lf-location-loading" role="status">Loading map…</p>}
      {mapError && <p className="lf-location-error" role="status">{mapError}</p>}
      {preview ? (
        <div className="lf-location-preview" role="status" aria-live="polite">
          <strong>Preview only — not saved until you confirm</strong>
          {preview.address && <p>{preview.address}</p>}
          <p>Latitude {preview.point.lat.toFixed(6)} · Longitude {preview.point.lng.toFixed(6)}</p>
          <div className="lf-location-preview-actions">
            <button type="button" className="lf-location-current lf-location-confirm" onClick={confirmPreview}>
              Confirm this location
            </button>
            <button type="button" className="lf-location-current" onClick={() => clearPreview({ resetMarker: true })}>
              Cancel preview
            </button>
          </div>
        </div>
      ) : hasConfirmedPin ? (
        <p className="lf-location-coordinates">
          Confirmed pin · Latitude {latitude.toFixed(6)} · Longitude {longitude.toFixed(6)}
        </p>
      ) : (
        <p className="lf-location-coordinates">No map pin confirmed yet. Search an address or click the map to preview a pin, then confirm it.</p>
      )}
    </div>
  );
}
