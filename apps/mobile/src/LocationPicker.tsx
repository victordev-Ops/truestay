import { useEffect, useRef, useState } from "react";

type Coordinates = { lat: number; lng: number };
type GoogleLatLng = { lat(): number; lng(): number };
type GooglePlace = { formatted_address?: string; geometry?: { location?: GoogleLatLng } };
type GoogleMap = {
  setCenter(position: Coordinates): void;
  setZoom(zoom: number): void;
  addListener(event: string, callback: (event: { latLng?: GoogleLatLng }) => void): unknown;
};
type GoogleMarker = {
  setPosition(position: Coordinates): void;
  addListener(event: string, callback: () => void): unknown;
  getPosition(): GoogleLatLng | null;
};
type GoogleAutocomplete = { addListener(event: string, callback: () => void): unknown; getPlace(): GooglePlace };
type MapsApi = {
  maps: {
    Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMap;
    Marker: new (options: Record<string, unknown>) => GoogleMarker;
    places: { Autocomplete: new (input: HTMLInputElement, options: Record<string, unknown>) => GoogleAutocomplete };
  };
};

declare global {
  interface Window { google?: MapsApi }
}

let mapsLoader: Promise<MapsApi> | null = null;
function loadGoogleMaps(apiKey: string): Promise<MapsApi> {
  if (window.google?.maps) return Promise.resolve(window.google);
  if (mapsLoader) return mapsLoader;
  mapsLoader = new Promise<MapsApi>((resolve, reject) => {
    const existing = document.getElementById("truestay-google-maps") as HTMLScriptElement | null;
    const script = existing ?? document.createElement("script");
    const onLoad = () => window.google?.maps ? resolve(window.google) : reject(new Error("Google Maps did not finish loading."));
    const onError = () => reject(new Error("Google Maps could not load. Check the API key and enabled APIs."));
    script.addEventListener("load", onLoad, { once: true });
    script.addEventListener("error", onError, { once: true });
    if (!existing) {
      script.id = "truestay-google-maps";
      script.async = true;
      script.defer = true;
      script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&libraries=places&v=weekly`;
      document.head.appendChild(script);
    }
  }).catch((error) => {
    mapsLoader = null;
    throw error;
  });
  return mapsLoader;
}

export function LocationPicker({
  address,
  latitude,
  longitude,
  areaHint,
  onAddressChange,
  onCoordinatesChange,
}: {
  address: string;
  latitude: number | null;
  longitude: number | null;
  areaHint?: string;
  onAddressChange: (value: string) => void;
  onCoordinatesChange: (latitude: number | null, longitude: number | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapInstance = useRef<GoogleMap | null>(null);
  const markerInstance = useRef<GoogleMarker | null>(null);
  const [mapError, setMapError] = useState("");
  const [mapReady, setMapReady] = useState(false);

  const apiKey =
    typeof import.meta !== "undefined"
      ? (import.meta.env as Record<string, string | undefined>).VITE_GOOGLE_MAPS_API_KEY
      : undefined;

  useEffect(() => {
    if (!apiKey) return;
    let active = true;
    void loadGoogleMaps(apiKey)
      .then((google) => {
        if (!active || !mapRef.current || !inputRef.current) return;
        const initial = latitude !== null && longitude !== null
          ? { lat: latitude, lng: longitude }
          : { lat: 9.082, lng: 8.6753 };
        const map = new google.maps.Map(mapRef.current, {
          center: initial,
          zoom: latitude !== null && longitude !== null ? 16 : 6,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
          restriction: { latLngBounds: { north: 13.9, south: 4.2, west: 2.6, east: 14.8 }, strictBounds: false },
        });
        const marker = new google.maps.Marker({ map, position: initial, draggable: true });
        marker.addListener("dragend", () => {
          const position = marker.getPosition();
          if (position) onCoordinatesChange(position.lat(), position.lng());
        });
        mapInstance.current = map;
        markerInstance.current = marker;
        map.addListener("click", (event) => {
          if (!event.latLng) return;
          const point = { lat: event.latLng.lat(), lng: event.latLng.lng() };
          marker.setPosition(point);
          map.setCenter(point);
          map.setZoom(16);
          onCoordinatesChange(point.lat, point.lng);
        });
        const autocomplete = new google.maps.places.Autocomplete(inputRef.current, {
          componentRestrictions: { country: "ng" },
          fields: ["formatted_address", "geometry"],
          types: ["geocode"],
        });
        autocomplete.addListener("place_changed", () => {
          const place = autocomplete.getPlace();
          if (place.formatted_address) onAddressChange(place.formatted_address);
          const location = place.geometry?.location;
          if (location) {
            const point = { lat: location.lat(), lng: location.lng() };
            marker.setPosition(point);
            map.setCenter(point);
            map.setZoom(16);
            onCoordinatesChange(point.lat, point.lng);
          }
        });
        setMapReady(true);
      })
      .catch((error) => {
        if (active) setMapError(error instanceof Error ? error.message : "Google Maps could not load.");
      });
    return () => {
      active = false;
      mapInstance.current = null;
      markerInstance.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [apiKey]);

  function useMyLocation() {
    if (!navigator.geolocation) {
      setMapError("Location is not supported by this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        if (point.lat < 4.2 || point.lat > 13.9 || point.lng < 2.6 || point.lng > 14.8) {
          setMapError("Your current location appears to be outside Nigeria. Enter the property coordinates manually.");
          return;
        }
        if (mapInstance.current && markerInstance.current) {
          const markerPosition = { lat: point.lat, lng: point.lng };
          markerInstance.current.setPosition(markerPosition);
          mapInstance.current.setCenter(markerPosition);
          mapInstance.current.setZoom(16);
        }
        onCoordinatesChange(point.lat, point.lng);
        setMapError("");
      },
      () => setMapError("We couldn't access your location. Check browser location permission."),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  const embedQuery =
    latitude !== null && longitude !== null
      ? `${latitude},${longitude}`
      : address.trim() || areaHint || "Nigeria";
  const embedSrc = `https://www.google.com/maps?q=${encodeURIComponent(embedQuery)}&z=${
    latitude !== null && longitude !== null ? 16 : 11
  }&output=embed`;

  return (
    <div className="m-lf-location">
      <label className="m-lf-field">
        Exact property address <span>Private</span>
        <input
          ref={inputRef}
          type="text"
          value={address}
          maxLength={500}
          placeholder="Search or enter street, estate and neighbourhood"
          autoComplete="street-address"
          onChange={(event) => onAddressChange(event.target.value)}
        />
      </label>
      <div className="m-lf-location-head">
        <span>
          {latitude !== null && longitude !== null
            ? `Pin selected · ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
            : "No map pin selected yet"}
        </span>
        <button type="button" className="m-lf-location-btn" onClick={useMyLocation}>
          Use my location
        </button>
      </div>
      {apiKey ? (
        <div ref={mapRef} className="m-lf-location-map" role="application" aria-label="Choose the property's exact location on the map" />
      ) : (
        <iframe
          className="m-lf-location-map"
          title="Google Maps preview of the property location"
          src={embedSrc}
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
      )}
      <div className="m-lf-field-grid">
        <label className="m-lf-field">
          Latitude
          <input
            type="text"
            inputMode="decimal"
            value={latitude !== null ? String(latitude) : ""}
            placeholder="e.g. 6.447832"
            onChange={(event) => {
              const value = event.target.value.trim();
              if (!value) {
                if (longitude === null) onCoordinatesChange(null, null);
                return;
              }
              const parsed = Number(value);
              if (Number.isFinite(parsed)) onCoordinatesChange(parsed, longitude);
            }}
          />
        </label>
        <label className="m-lf-field">
          Longitude
          <input
            type="text"
            inputMode="decimal"
            value={longitude !== null ? String(longitude) : ""}
            placeholder="e.g. 3.394112"
            onChange={(event) => {
              const value = event.target.value.trim();
              if (!value) {
                if (latitude === null) onCoordinatesChange(null, null);
                return;
              }
              const parsed = Number(value);
              if (Number.isFinite(parsed)) onCoordinatesChange(latitude, parsed);
            }}
          />
        </label>
      </div>
      {(latitude !== null || longitude !== null) && (
        <button
          type="button"
          className="m-lf-location-btn"
          onClick={() => onCoordinatesChange(null, null)}
        >
          Clear pin
        </button>
      )}
      {mapError && <p className="m-lf-error" role="status">{mapError}</p>}
      {!apiKey && !mapReady && !mapError && (
        <p className="m-lf-hint">
          Map preview uses Google Maps. Set VITE_GOOGLE_MAPS_API_KEY to enable drag-and-drop pin placement and address autocomplete; manual coordinates remain available.
        </p>
      )}
    </div>
  );
}
