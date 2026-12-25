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
type LeafletApi = {
  map(element: HTMLElement, options?: Record<string, unknown>): LeafletMap;
  tileLayer(url: string, options: Record<string, unknown>): { addTo(map: LeafletMap): unknown };
  marker(point: Coordinates, options?: Record<string, unknown>): LeafletMarker;
};
declare global { interface Window { L?: LeafletApi } }

const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const OSM_TILES = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
let leafletLoader: Promise<LeafletApi> | null = null;

function loadLeaflet(): Promise<LeafletApi> {
  if (typeof window === "undefined") return Promise.reject(new Error("Map can only load in a browser."));
  if (window.L) return Promise.resolve(window.L);
  if (leafletLoader) return leafletLoader;
  leafletLoader = new Promise<LeafletApi>((resolve, reject) => {
    if (!document.querySelector('link[data-truestay-leaflet="css"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = LEAFLET_CSS;
      link.dataset.truestayLeaflet = "css";
      document.head.appendChild(link);
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-truestay-leaflet="js"]');
    const script = existing ?? document.createElement("script");
    const onLoad = () => window.L ? resolve(window.L) : reject(new Error("Leaflet map API was not found."));
    const onError = () => reject(new Error("Could not load the map library. Check your internet connection."));
    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });
    if (!existing) {
      script.src = LEAFLET_JS;
      script.async = true;
      script.dataset.truestayLeaflet = "js";
      document.head.appendChild(script);
    }
  }).catch((error: unknown) => { leafletLoader = null; throw error; });
  return leafletLoader;
}

function isInNigeria(point: Coordinates) {
  return point.lat >= 4.2 && point.lat <= 13.9 && point.lng >= 2.6 && point.lng <= 14.8;
}

async function searchNigeriaAddress(query: string): Promise<Array<{ address: string; point: Coordinates }>> {
  const params = new URLSearchParams({ q: query, format: "jsonv2", limit: "6", countrycodes: "ng", addressdetails: "1" });
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
    headers: { Accept: "application/json" },
  });
  if (!response.ok) throw new Error(`Address search failed (${response.status}). Please try again.`);
  const results = await response.json() as Array<{ display_name: string; lat: string; lon: string }>;
  return results.filter((item) => isInNigeria({ lat: Number(item.lat), lng: Number(item.lon) }))
    .map((item) => ({ address: item.display_name, point: { lat: Number(item.lat), lng: Number(item.lon) } }));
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
    let active = true;
    let createdMap: LeafletMap | null = null;
    void loadLeaflet().then((L) => {
      if (!active || !mapRef.current) return;
      const initial = latitude !== null && longitude !== null ? { lat: latitude, lng: longitude } : { lat: 9.082, lng: 8.6753 };
      const map = L.map(mapRef.current, { scrollWheelZoom: true }).setView(initial, latitude !== null ? 16 : 6);
      createdMap = map;
      L.tileLayer(OSM_TILES, {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>',
      }).addTo(map);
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
          onChange={(event) => { onAddressChange(event.target.value); setSuggestions([]); }}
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
        {areaHint ? `Area: ${areaHint}. ` : ""}Map data © OpenStreetMap contributors. Address lookup is performed only when you press Search.
      </p>
    </div>
  );
}
