import { useCallback, useEffect, useState } from "react";
import {
  listPublishedProperties,
  listPublishedPropertyImages,
  type PublicProperty,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import type { Destination } from "./navigation";

export type FeedState = "loading" | "ready" | "empty" | "error" | "missing-config";

export function imageMapFrom(
  images: { propertyId: string; url: string }[],
): Record<string, string> {
  return images.reduce<Record<string, string>>((result, image) => {
    if (!result[image.propertyId]) result[image.propertyId] = image.url;
    return result;
  }, {});
}

/**
 * Load published properties and their first photo for discovery surfaces.
 * Mirrors the web feed states so empty/error/loading messaging stays aligned.
 */
export function useDiscoveryFeed(
  client: TrueStaySupabaseClient | null,
  limit: number,
  mediaErrorMessage: string,
) {
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [propertyImages, setPropertyImages] = useState<Record<string, string>>({});
  const [feedState, setFeedState] = useState<FeedState>(client ? "loading" : "missing-config");
  const [mediaError, setMediaError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!client) {
      setFeedState("missing-config");
      return;
    }

    let active = true;
    setFeedState("loading");
    setMediaError("");

    listPublishedProperties(client, { limit })
      .then(async (rows) => {
        if (!active) return;
        setProperties(rows);
        setFeedState(rows.length ? "ready" : "empty");
        if (rows.length === 0) {
          setPropertyImages({});
          return;
        }

        try {
          const images = await listPublishedPropertyImages(
            client,
            rows.map((property) => property.id),
          );
          if (!active) return;
          setPropertyImages(imageMapFrom(images));
        } catch (error: unknown) {
          console.error("Failed to load published property photos", error);
          if (active) setMediaError(mediaErrorMessage);
        }
      })
      .catch((error: unknown) => {
        console.error("Failed to load published properties", error);
        if (active) setFeedState("error");
      });

    return () => {
      active = false;
    };
  }, [client, limit, mediaErrorMessage, reloadKey]);

  const reload = useCallback(() => setReloadKey((value) => value + 1), []);

  return { properties, propertyImages, feedState, mediaError, reload };
}

export type NavigationHandler = (destination: Destination) => void;
