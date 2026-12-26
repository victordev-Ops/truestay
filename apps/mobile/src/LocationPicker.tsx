import { useEffect, useRef, useState } from "react";

type Coordinates = { lat: number; lng: number };
type LeafletLatLng = { lat: number; lng: number };
type LeafletMarker = {
  setLatLng(point: Coordinates): LeafletMarker;
  on(event: string, callback: () => void): LeafletMarker;
  getLatLng(): LeafletLatLng;
  addTo(map: LeafletMap): LeafletMarker;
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
declare global { interface Window { L?: LeafletApi } }

const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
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

function isInNigeria(point: Coordinates) {
  return point.lat >= 4.2 && point.lat <= 13.9 && point.lng >= 2.6 && point.lng <= 14.8;
}

type AddressSuggestion = { address: string; point: Coordinates };

async function searchNigeriaAddress(query: string, signal?: AbortSignal): Promise<AddressSuggestion[]> {
  const params = new URLSearchParams({
    q: query, limit: "6", lang: "en", lat: "9.082", lon: "8.6753",
    bbox: "2.6,4.2,14.8,13.9",
  });
  const response = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, {
    headers: { Accept: "application/geo+json" }, signal,
  });
  if (!response.ok) throw new Error(`Address suggestions are temporarily unavailable (${response.status}).`);
  const payload = await response.json() as { features?: Array<{
    geometry?: { coordinates?: [number, number] };
    properties?: Record<string, unknown>;
  }> };
  return (payload.features ?? []).flatMap((feature) => {
    const coordinates = feature.geometry?.coordinates;
    const props = feature.properties ?? {};
    const point = coordinates ? { lng: Number(coordinates[0]), lat: Number(coordinates[1]) } : null;
    if (!point || !isInNigeria(point) || String(props.country ?? "").toLowerCase() !== "nigeria") return [];
    const address = [props.name, props.street, props.district, props.city, props.state, props.country]
      .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
      .filter((value, index, all) => all.indexOf(value) === index).join(", ");
    return address ? [{ address, point: { lat: point.lat, lng: point.lng } }] : [];
  });
}

export function LocationPicker({
  address, latitude, longitude, areaHint, onAddressChange, onCoordinatesChange,
}: {
  address: string;
  latitude: number | null;
  longitude: number | null;
  areaHint?: string;
  onAddressChange: (value: string) => void;
  onCoordinatesChange: (latitude: number | null, longitude: number | null) => void;
}) {
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapInstance = useRef<LeafletMap | null>(null);
  const markerInstance = useRef<LeafletMarker | null>(null);
  const addressChangeRef = useRef(onAddressChange);
  const coordinatesChangeRef = useRef(onCoordinatesChange);
  const lastSearchAt = useRef(0);
  const selectedSuggestion = useRef("");
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const [mapError, setMapError] = useState("");
  const [mapReady, setMapReady] = useState(false);
  const [searching, setSearching] = useState(false);
  const [suggestions, setSuggestions] = useState<Array<{ address: string; point: Coordinates }>>([]);

  useEffect(() => {
    addressChangeRef.current = onAddressChange;
    coordinatesChangeRef.current = onCoordinatesChange;
  }, [onAddressChange, onCoordinatesChange]);

  useEffect(() => {
    const query = address.trim();
    if (query.length < 3 || selectedSuggestion.current === query) {
      if (selectedSuggestion.current === query) selectedSuggestion.current = "";
      setSuggestions([]);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setSearching(true);
      setMapError("");
      void searchNigeriaAddress(query, controller.signal)
        .then((results) => { if (!controller.signal.aborted) setSuggestions(results); })
        .catch((cause) => {
          if (!controller.signal.aborted) {
            setSuggestions([]);
            setMapError(cause instanceof Error ? cause.message : "Address suggestions could not be loaded.");
          }
        })
        .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 550);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [address]);

  useEffect(() => {
    let active = true;
    let createdMap: LeafletMap | null = null;
    void loadLeaflet().then((L) => {
      if (!active || !mapRef.current) return;
      const initial = latitude !== null && longitude !== null ? { lat: latitude, lng: longitude } : { lat: 9.082, lng: 8.6753 };
      const map = L.map(mapRef.current, { scrollWheelZoom: true }).setView(initial, latitude !== null ? 16 : 6);
      createdMap = map;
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
            setMapError(`${label} tiles unavailable. Trying another map provider…`);
            layer.remove();
            addTileLayer(index + 1);
          }, 800);
        };
        layer.on("tileload", () => { loaded = true; setMapReady(true); });
        layer.on("tileerror", tryFallback);
        layer.addTo(map);
        if (index === 0) window.setTimeout(tryFallback, 4500);
      };
      addTileLayer(0);
      const marker = L.marker(initial, { draggable: true }).addTo(map);
      marker.on("dragend", () => {
        const point = marker.getLatLng();
        coordinatesChangeRef.current(point.lat, point.lng);
      });
      map.on("click", (event) => {
        marker.setLatLng(event.latlng);
        coordinatesChangeRef.current(event.latlng.lat, event.latlng.lng);
      });
      mapInstance.current = map;
      markerInstance.current = marker;
      window.setTimeout(() => map.invalidateSize(), 150);
      resizeObserverRef.current = typeof ResizeObserver !== "undefined" && mapRef.current ? new ResizeObserver(() => map.invalidateSize()) : null;
      if (resizeObserverRef.current && mapRef.current) resizeObserverRef.current.observe(mapRef.current);
      setMapReady(true);
      setMapError("");
    }).catch((error: unknown) => {
      if (active) setMapError(error instanceof Error ? error.message : "The map could not load.");
    });
    return () => {
      active = false;
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
      createdMap?.remove();
      mapInstance.current = null;
      markerInstance.current = null;
    };
    // Initial coordinates are read once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyPoint(point: Coordinates) {
    markerInstance.current?.setLatLng(point);
    mapInstance.current?.setView(point, 16);
    coordinatesChangeRef.current(point.lat, point.lng);
  }

  async function searchAddress() {
    const query = address.trim();
    if (query.length < 3) { setMapError("Enter at least 3 characters to search."); return; }
    if (Date.now() - lastSearchAt.current < 1100) { setMapError("Please wait a moment before searching again."); return; }
    lastSearchAt.current = Date.now();
    setSearching(true); setMapError("");
    try {
      const results = await searchNigeriaAddress(query);
      setSuggestions(results);
      if (!results.length) setMapError("No matching Nigerian address found. Try a landmark or place the pin manually.");
    } catch (error) { setMapError(error instanceof Error ? error.message : "Address search failed."); }
    finally { setSearching(false); }
  }

  function useMyLocation() {
    if (!navigator.geolocation) { setMapError("Location is not supported by this browser."); return; }
    navigator.geolocation.getCurrentPosition((position) => {
      const point = { lat: position.coords.latitude, lng: position.coords.longitude };
      if (!isInNigeria(point)) { setMapError("Your current location appears outside Nigeria. Search for the property or move the pin."); return; }
      applyPoint(point);
      setMapError("");
    }, () => setMapError("We couldn't access your location. Check browser location permission."), {
      enableHighAccuracy: true, timeout: 12000, maximumAge: 0,
    });
  }

  function updateLatitude(value: string) {
    if (!value.trim()) { if (longitude === null) onCoordinatesChange(null, null); return; }
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= -90 && parsed <= 90) onCoordinatesChange(parsed, longitude);
  }
  function updateLongitude(value: string) {
    if (!value.trim()) { if (latitude === null) onCoordinatesChange(null, null); return; }
    const parsed = Number(value);
    if (Number.isFinite(parsed) && parsed >= -180 && parsed <= 180) onCoordinatesChange(latitude, parsed);
  }

  return (
    <div className="m-lf-location">
      <label className="m-lf-field">
        Exact property address <span>Private</span>
        <input
          type="text" value={address} maxLength={500}
          placeholder="Search or enter street, estate and neighbourhood"
          autoComplete="street-address"
          onChange={(event) => { selectedSuggestion.current = ""; onAddressChange(event.target.value); }}
          onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); void searchAddress(); } }}
        />
      </label>
      {suggestions.length > 0 && <div className="m-lf-location-suggestions" role="listbox" aria-label="Address suggestions">
        {suggestions.map((item, index) => <button type="button" role="option" aria-selected="false" className="m-lf-location-suggestion" key={`${item.point.lat}-${item.point.lng}-${index}`} onClick={() => { selectedSuggestion.current = item.address; addressChangeRef.current(item.address); applyPoint(item.point); setSuggestions([]); setMapError(""); }}><strong>{item.address}</strong><span>Choose this result and set the map pin</span></button>)}
      </div>}
      <div className="m-lf-location-head">
        <span>{latitude !== null && longitude !== null ? `Pin selected · ${latitude.toFixed(6)}, ${longitude.toFixed(6)}` : "No map pin selected yet"}</span>
        <div className="m-lf-location-actions"><button type="button" className="m-lf-location-btn" onClick={() => void searchAddress()} disabled={searching}>{searching ? "Searching…" : "Search address"}</button><button type="button" className="m-lf-location-btn" onClick={useMyLocation}>Use my location</button></div>
      </div>
      <div ref={mapRef} className="m-lf-location-map" role="application" aria-label="Choose the property's exact location on the OpenStreetMap map" />
      <div className="m-lf-field-grid">
        <label className="m-lf-field">
          Latitude
          <input type="text" inputMode="decimal" value={latitude !== null ? String(latitude) : ""} placeholder="e.g. 6.447832" onChange={(event) => updateLatitude(event.target.value)} />
        </label>
        <label className="m-lf-field">
          Longitude
          <input type="text" inputMode="decimal" value={longitude !== null ? String(longitude) : ""} placeholder="e.g. 3.394112" onChange={(event) => updateLongitude(event.target.value)} />
        </label>
      </div>
      <div className="m-lf-field-grid">
        <button type="button" className="m-lf-location-btn" onClick={() => void searchAddress()} disabled={searching}>
          {searching ? "Searching…" : "Search address"}
        </button>
        {(latitude !== null || longitude !== null) && (
          <button type="button" className="m-lf-location-btn" onClick={() => onCoordinatesChange(null, null)}>Clear pin</button>
        )}
      </div>
      {mapError && <p className="m-lf-error" role="status">{mapError}</p>}
      {!mapReady && !mapError && <p className="m-lf-hint">Loading OpenStreetMap…</p>}
      <p className="m-lf-hint">
        {areaHint ? `Area: ${areaHint}. ` : ""}Map data © OpenStreetMap contributors. Start typing at least 3 characters to see Nigerian address suggestions.
      </p>
    </div>
  );
}
