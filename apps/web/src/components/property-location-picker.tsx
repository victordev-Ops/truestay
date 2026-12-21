"use client";

import { useEffect, useRef, useState } from "react";

type Coordinates = { lat: number; lng: number };
type GoogleLatLng = { lat(): number; lng(): number };
type GooglePlace = {
  formatted_address?: string;
  geometry?: { location?: GoogleLatLng };
};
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
type GoogleAutocomplete = {
  addListener(event: string, callback: () => void): unknown;
  getPlace(): GooglePlace;
};
type MapsApi = {
  maps: {
    Map: new (element: HTMLElement, options: Record<string, unknown>) => GoogleMap;
    Marker: new (options: Record<string, unknown>) => GoogleMarker;
    places: {
      Autocomplete: new (
        input: HTMLInputElement,
        options: Record<string, unknown>,
      ) => GoogleAutocomplete;
    };
  };
};

declare global {
  interface Window {
    google?: MapsApi;
  }
}

let mapsLoader: Promise<MapsApi> | null = null;

function loadGoogleMaps(apiKey: string): Promise<MapsApi> {
  if (window.google?.maps) return Promise.resolve(window.google);
  if (mapsLoader) return mapsLoader;

  mapsLoader = new Promise<MapsApi>((resolve, reject) => {
    const existing = document.getElementById("truestay-google-maps") as HTMLScriptElement | null;
    const script = existing ?? document.createElement("script");
    const onLoad = () => {
      if (window.google?.maps) resolve(window.google);
      else reject(new Error("Google Maps did not finish loading."));
    };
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
  }).catch((error: unknown) => {
    mapsLoader = null;
    throw error;
  });

  return mapsLoader!;
}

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
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapInstance = useRef<GoogleMap | null>(null);
  const markerInstance = useRef<GoogleMarker | null>(null);
  const addressChangeRef = useRef(onAddressChange);
  const coordinatesChangeRef = useRef(onCoordinatesChange);
  const [mapStatus, setMapStatus] = useState("Loading map…");
  const [mapError, setMapError] = useState("");

  useEffect(() => {
    addressChangeRef.current = onAddressChange;
    coordinatesChangeRef.current = onCoordinatesChange;
  }, [onAddressChange, onCoordinatesChange]);

  useEffect(() => {
    const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY;
    if (!apiKey) {
      setMapStatus("Map unavailable");
      setMapError("Add NEXT_PUBLIC_GOOGLE_MAPS_API_KEY to your web environment to enable the interactive map. You can still enter the address manually.");
      return;
    }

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
          fullscreenControl: true,
          restriction: { latLngBounds: { north: 13.9, south: 4.2, west: 2.6, east: 14.8 }, strictBounds: false },
        });
        const marker = new google.maps.Marker({ map, position: initial, draggable: true });
        marker.addListener("dragend", () => {
          // The map pin remains the source of truth for the stored coordinates.
          const position = marker.getPosition();
          if (position) {
            coordinatesChangeRef.current(position.lat(), position.lng());
          }
        });
        mapInstance.current = map;
        markerInstance.current = marker;

        const applyPoint = (point: Coordinates) => {
          marker.setPosition(point);
          map.setCenter(point);
          map.setZoom(16);
          coordinatesChangeRef.current(point.lat, point.lng);
        };
        map.addListener("click", (event) => {
          if (!event.latLng) return;
          applyPoint({ lat: event.latLng.lat(), lng: event.latLng.lng() });
        });

        const autocomplete = new google.maps.places.Autocomplete(inputRef.current, {
          componentRestrictions: { country: "ng" },
          fields: ["formatted_address", "geometry"],
          types: ["geocode"],
        });
        autocomplete.addListener("place_changed", () => {
          const place = autocomplete.getPlace();
          const location = place.geometry?.location;
          if (place.formatted_address) addressChangeRef.current(place.formatted_address);
          if (location) applyPoint({ lat: location.lat(), lng: location.lng() });
        });

        setMapStatus("Tap the map to place the property pin, or search for a Nigerian address above.");
        setMapError("");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setMapStatus("Map unavailable");
        setMapError(error instanceof Error ? error.message : "Google Maps could not load.");
      });

    return () => {
      active = false;
      mapInstance.current = null;
      markerInstance.current = null;
    };
    // The map is initialized once; the initial pin is read at mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function useMyLocation() {
    if (!navigator.geolocation) {
      setMapError("Location is not supported by this browser.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        if (point.lat < 4.2 || point.lat > 13.9 || point.lng < 2.6 || point.lng > 14.8) {
          setMapError("Your current location appears to be outside Nigeria. Search for the property address or move the map pin.");
          return;
        }
        if (mapInstance.current && markerInstance.current) {
          markerInstance.current.setPosition(point);
          mapInstance.current.setCenter(point);
          mapInstance.current.setZoom(16);
        }
        coordinatesChangeRef.current(point.lat, point.lng);
        setMapError("");
      },
      () => setMapError("We couldn't access your location. Check browser location permission."),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  return (
    <div className="lf-location-picker">
      <label className="lf-field lf-location-address">
        Exact property address
        <input
          ref={inputRef}
          type="text"
          value={address}
          maxLength={500}
          placeholder="Search street, estate, neighbourhood, LGA or village in Nigeria"
          onChange={(event) => onAddressChange(event.target.value)}
        />
        <span className="lf-optional">Private address. Google autocomplete is restricted to Nigeria; manual entry remains available.</span>
      </label>
      <div className="lf-location-map-head">
        <span>{mapStatus}</span>
        <button type="button" className="lf-location-current" onClick={useMyLocation}>
          Use my location
        </button>
      </div>
      <div ref={mapRef} className="lf-location-map" role="application" aria-label="Choose the property's exact location on the map" />
      {mapError && <p className="lf-location-error" role="status">{mapError}</p>}
      {latitude !== null && longitude !== null ? (
        <p className="lf-location-coordinates">
          Pin selected · Latitude {latitude.toFixed(6)} · Longitude {longitude.toFixed(6)}
        </p>
      ) : (
        <p className="lf-location-coordinates">No map pin selected yet. You can still save the address manually.</p>
      )}
    </div>
  );
}
