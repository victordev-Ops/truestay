"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  listPublishedProperties,
  listPublishedPropertyImages,
  type PublicProperty,
} from "@truestay/data-access";
import { PropertyCard } from "@/components/property-card";
import {
  PropertySearch,
  type PropertySearchMode,
  type PropertySearchModeValue,
} from "@/components/property-search";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { recordRecentPropertySearch, recordRecentPropertySearchFromParams } from "@/lib/property-discovery";

type FeedState = "loading" | "ready" | "empty" | "error" | "missing-config";
type ViewMode = "all" | "featured";

export function PropertiesClient() {
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [propertyImages, setPropertyImages] = useState<Record<string, string>>({});
  const [feedState, setFeedState] = useState<FeedState>("loading");
  const [mediaError, setMediaError] = useState("");
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<PropertySearchModeValue>("rent");
  const [propertyType, setPropertyType] = useState("all");
  const [bedrooms, setBedrooms] = useState("all");
  const [maxPrice, setMaxPrice] = useState("");
  const [viewMode, setViewMode] = useState<ViewMode>("all");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextPurpose = params.get("purpose");
    const nextQuery = params.get("q");
    const nextType = params.get("type");
    const nextBedrooms = params.get("bedrooms");
    const nextMaxPrice = params.get("max_price");
    const shouldFocusSearch = params.get("search_focus") === "1";
    recordRecentPropertySearchFromParams(params);

    if (nextType === "commercial") {
      setMode("commercial");
      setPropertyType("commercial");
    } else {
      if (nextPurpose === "rent" || nextPurpose === "sale") {
        setMode(nextPurpose);
      } else if (params.get("view") === "featured") {
        setMode("all");
      }
      if (nextType) setPropertyType(nextType);
    }

    setQuery(nextQuery ?? "");
    if (nextBedrooms) setBedrooms(nextBedrooms);
    if (nextMaxPrice) setMaxPrice(nextMaxPrice);
    if (params.get("view") === "featured") setViewMode("featured");

    if (shouldFocusSearch) {
      params.delete("search_focus");
      const search = params.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${search ? `?${search}` : ""}`,
      );
      window.requestAnimationFrame(() => {
        document.getElementById("properties-location")?.focus({ preventScroll: true });
      });
    }
  }, []);

  useEffect(() => {
    const client = getSupabaseBrowserClient();

    if (!client) {
      setFeedState("missing-config");
      return;
    }

    let active = true;

    listPublishedProperties(client, { limit: 60 })
      .then(async (rows) => {
        if (!active) return;
        setProperties(rows);
        setFeedState(rows.length ? "ready" : "empty");

        if (rows.length === 0) return;

        try {
          const images = await listPublishedPropertyImages(
            client,
            rows.map((property) => property.id),
          );
          if (!active) return;
          setPropertyImages(
            images.reduce<Record<string, string>>((result, image) => {
              if (!result[image.propertyId]) result[image.propertyId] = image.url;
              return result;
            }, {}),
          );
        } catch (error: unknown) {
          console.error("Failed to load published property photos", error);
          if (active) setMediaError("Some property photos could not be loaded. Please refresh to try again.");
        }
      })
      .catch((error: unknown) => {
        console.error("Failed to load published properties", error);
        if (active) setFeedState("error");
      });

    return () => {
      active = false;
    };
  }, []);

  const visibleProperties = useMemo(() => {
    const term = query.trim().toLowerCase();
    const minimumBedrooms = bedrooms === "all" ? null : Number(bedrooms);
    const maximumPrice = maxPrice ? Number(maxPrice) : null;
    let rows = properties;

    if (viewMode === "featured") {
      const verified = rows.filter((property) => property.authorization_status === "verified");
      rows = (verified.length ? verified : rows).slice(0, 12);
    }

    return rows.filter((property) => {
      if (mode === "commercial") {
        if (property.property_type !== "commercial") return false;
      } else if (mode !== "all" && property.purpose !== mode) {
        return false;
      }

      if (propertyType !== "all" && property.property_type !== propertyType) return false;

      if (minimumBedrooms !== null && (property.bedrooms ?? 0) < minimumBedrooms) {
        return false;
      }

      if (maximumPrice !== null && Number(property.price_minor) / 100 > maximumPrice) {
        return false;
      }

      if (!term) return true;

      return [
        property.title,
        property.city,
        property.area,
        property.state,
        property.description,
      ]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [bedrooms, maxPrice, mode, properties, propertyType, query, viewMode]);

  function syncUrl(
    overrides: {
      query?: string;
      mode?: PropertySearchModeValue;
      propertyType?: string;
      bedrooms?: string;
      maxPrice?: string;
      viewMode?: ViewMode;
    } = {},
  ) {
    const nextQuery = overrides.query ?? query;
    const nextMode = overrides.mode ?? mode;
    const nextType = overrides.propertyType ?? propertyType;
    const nextBedrooms = overrides.bedrooms ?? bedrooms;
    const nextMaxPrice = overrides.maxPrice ?? maxPrice;
    const nextView = overrides.viewMode ?? viewMode;
    const params = new URLSearchParams();

    if (nextQuery.trim()) params.set("q", nextQuery.trim());

    if (nextMode === "commercial") {
      params.set("type", "commercial");
    } else {
      if (nextMode !== "all") params.set("purpose", nextMode);
      if (nextType !== "all") params.set("type", nextType);
    }

    if (nextBedrooms !== "all") params.set("bedrooms", nextBedrooms);
    if (nextMaxPrice) params.set("max_price", nextMaxPrice);
    if (nextView === "featured") params.set("view", "featured");

    const next = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${next ? `?${next}` : ""}`);
  }

  function applyMode(next: PropertySearchMode) {
    const nextType =
      next === "commercial" ? "commercial" : propertyType === "commercial" ? "all" : propertyType;

    setMode(next);
    setPropertyType(nextType);
    setViewMode("all");
    syncUrl({ mode: next, propertyType: nextType, viewMode: "all" });
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    recordRecentPropertySearch({ query, mode, propertyType, bedrooms, maxPrice });
    syncUrl({ query });
  }

  function clearFilters() {
    setQuery("");
    setMode("rent");
    setPropertyType("all");
    setBedrooms("all");
    setMaxPrice("");
    setViewMode("all");
    window.history.replaceState(null, "", window.location.pathname);
  }

  const heading =
    viewMode === "featured"
      ? "Featured properties on TrueStay"
      : mode === "rent"
        ? "Properties for rent on TrueStay"
        : mode === "sale"
          ? "Properties for sale on TrueStay"
          : mode === "commercial"
            ? "Commercial properties on TrueStay"
            : "Properties available on TrueStay";

  const hasFilters =
    Boolean(query.trim()) ||
    mode !== "rent" ||
    propertyType !== "all" ||
    bedrooms !== "all" ||
    Boolean(maxPrice) ||
    viewMode === "featured";

  return (
    <section className="properties-content section-inner" aria-live="polite">
      <PropertySearch
        idPrefix="properties"
        mode={mode}
        onModeChange={applyMode}
        query={query}
        onQueryChange={setQuery}
        propertyType={propertyType}
        onPropertyTypeChange={(value) => {
          setPropertyType(value);
          syncUrl({ propertyType: value });
        }}
        bedrooms={bedrooms}
        onBedroomsChange={(value) => {
          setBedrooms(value);
          syncUrl({ bedrooms: value });
        }}
        maxPrice={maxPrice}
        onMaxPriceChange={(value) => {
          setMaxPrice(value);
          syncUrl({ maxPrice: value });
        }}
        onSubmit={handleSearch}
        onClear={clearFilters}
        hasActiveFilters={hasFilters}
      />

      {feedState === "loading" && <p className="feed-message">Loading properties…</p>}
      {feedState === "missing-config" && (
        <p className="feed-message">
          Property listings will appear here once the app is connected to Supabase.
        </p>
      )}
      {feedState === "error" && (
        <p className="feed-message feed-error">
          We couldn’t load properties right now. Please refresh and try again.
        </p>
      )}
      {feedState === "ready" && visibleProperties.length > 0 && (
        <>
          {mediaError && (
            <p className="feed-message feed-error" role="alert">
              {mediaError}
            </p>
          )}
          <div className="properties-heading">
            <h2>{heading}</h2>
            <span className="properties-count">{visibleProperties.length} properties</span>
          </div>
          <div className="property-grid">
            {visibleProperties.map((property) => (
              <PropertyCard
                property={property}
                imageUrl={propertyImages[property.id]}
                key={property.id}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
