/**
 * Location capability boundary for browser and Capacitor clients.
 *
 * Feature code must depend on LocationProvider rather than accessing
 * navigator.geolocation directly. A native Capacitor adapter can be supplied
 * later without changing consumers or introducing GPS access into UI modules.
 */
export type LocationPermission = "granted" | "prompt" | "denied" | "unsupported";

export interface Coordinates {
  latitude: number;
  longitude: number;
  accuracy: number;
}

export type LocationResult =
  | { status: "success"; coordinates: Coordinates }
  | { status: "denied" | "unavailable" | "timeout" | "unsupported"; message: string };

export interface LocationOptions {
  enableHighAccuracy?: boolean;
  timeoutMs?: number;
  maximumAgeMs?: number;
}

export interface LocationProvider {
  getCurrentLocation(options?: LocationOptions): Promise<LocationResult>;
}

/** Browser implementation kept inside this package as the only direct GPS API boundary. */
export class BrowserLocationProvider implements LocationProvider {
  async getCurrentLocation(options: LocationOptions = {}): Promise<LocationResult> {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      return {
        status: "unsupported",
        message: "Location is not available in this browser or device.",
      };
    }

    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        ({ coords }) =>
          resolve({
            status: "success",
            coordinates: {
              latitude: coords.latitude,
              longitude: coords.longitude,
              accuracy: coords.accuracy,
            },
          }),
        (error) => {
          if (error.code === error.PERMISSION_DENIED) {
            resolve({ status: "denied", message: "Location permission was not granted." });
          } else if (error.code === error.TIMEOUT) {
            resolve({ status: "timeout", message: "The location request timed out. Try again." });
          } else {
            resolve({ status: "unavailable", message: "Your current location could not be determined." });
          }
        },
        {
          enableHighAccuracy: options.enableHighAccuracy ?? false,
          timeout: options.timeoutMs ?? 10_000,
          maximumAge: options.maximumAgeMs ?? 60_000,
        },
      );
    });
  }
}

/** Inject a provider so clients can use a future native adapter without coupling to it. */
export function createLocationProvider(provider?: LocationProvider): LocationProvider {
  return provider ?? new BrowserLocationProvider();
}
