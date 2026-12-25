import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { PublicProperty, TrueStaySupabaseClient } from "@truestay/data-access";
import {
  recordRecentPropertySearch,
  recordRecentPropertySearchFromParams,
  type PropertySearchMode as SharedSearchMode,
} from "@truestay/types";
import { PropertySearch, type PropertySearchModeValue } from "./PropertySearch";
import { PropertyCard } from "./PropertyCards";
import { useDiscoveryFeed, type NavigationHandler } from "./discovery-feed";
import type { HomeSearchMode, PropertySearchParams } from "./navigation";

type ViewMode = "all" | "featured";

function paramsToUrlSearch(params: PropertySearchParams): URLSearchParams {
  const urlParams = new URLSearchParams();
  if (params.query?.trim()) urlParams.set("q", params.query.trim());
  if (params.mode === "commercial") {
    urlParams.set("type", "commercial");
  } else {
    if (params.mode === "rent" || params.mode === "sale") urlParams.set("purpose", params.mode);
    if (params.propertyType && params.propertyType !== "all") urlParams.set("type", params.propertyType);
  }
  if (params.bedrooms && params.bedrooms !== "all") urlParams.set("bedrooms", params.bedrooms);
  if (params.maxPrice) urlParams.set("max_price", params.maxPrice);
  if (params.featured) urlParams.set("view", "featured");
  return urlParams;
}

export function PropertiesView({
  client,
  initialParams,
  onNavigate,
}: {
  client: TrueStaySupabaseClient | null;
  initialParams?: PropertySearchParams;
  onNavigate: NavigationHandler;
}) {
  const initial = initialParams ?? {};
  const initialMode: PropertySearchModeValue =
    initial.mode ?? (initial.featured ? "all" : "rent");
  const initialType =
    initial.propertyType ?? (initialMode === "commercial" ? "commercial" : "all");

  const { properties, propertyImages, feedState, mediaError, reload } = useDiscoveryFeed(
    client,
    60,
    "Some property photos could not be loaded. Please refresh to try again.",
  );

  const [query, setQuery] = useState(initial.query ?? "");
  const [mode, setMode] = useState<PropertySearchModeValue>(initialMode);
  const [propertyType, setPropertyType] = useState(initialType);
  const [bedrooms, setBedrooms] = useState(initial.bedrooms ?? "all");
  const [maxPrice, setMaxPrice] = useState(initial.maxPrice ?? "");
  const [viewMode, setViewMode] = useState<ViewMode>(initial.featured ? "featured" : "all");

  useEffect(() => {
    if (!initialParams) return;
    recordRecentPropertySearchFromParams(paramsToUrlSearch(initialParams));
    // Only record once per navigation into the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!initialParams?.focusSearch) return;
    const timer = window.setTimeout(() => {
      document.getElementById("properties-location")?.focus({ preventScroll: true });
    }, 80);
    return () => window.clearTimeout(timer);
  }, [initialParams]);

  const visibleProperties = useMemo(() => {
    const term = query.trim().toLowerCase();
    const minimumBedrooms = bedrooms === "all" ? null : Number(bedrooms);
    const maximumPrice = maxPrice ? Number(maxPrice) : null;
    let rows: PublicProperty[] = properties;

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

      if (minimumBedrooms !== null && (property.bedrooms ?? 0) < minimumBedrooms) return false;

      if (
        maximumPrice !== null &&
        Number.isFinite(maximumPrice) &&
        Number(property.price_minor) / 100 > maximumPrice
      ) {
        return false;
      }

      if (!term) return true;

      return [property.title, property.city, property.area, property.state, property.description]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [bedrooms, maxPrice, mode, properties, propertyType, query, viewMode]);

  function applyMode(next: HomeSearchMode) {
    const nextType =
      next === "commercial" ? "commercial" : propertyType === "commercial" ? "all" : propertyType;
    setMode(next);
    setPropertyType(nextType);
    setViewMode("all");
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    recordRecentPropertySearch({
      query,
      mode: mode as SharedSearchMode,
      propertyType,
      bedrooms,
      maxPrice,
    });
  }

  function clearFilters() {
    setQuery("");
    setMode("rent");
    setPropertyType("all");
    setBedrooms("all");
    setMaxPrice("");
    setViewMode("all");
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
    <>
      <section className="properties-hero">
        <div className="section-inner properties-hero-inner">
          <div>
            <h1>Find your next property on TrueStay.</h1>
            <p>
              Search rentals and properties for sale, compare locations and keep your property
              journey in one place.
            </p>
          </div>
        </div>
      </section>

      <section className="properties-content section-inner" aria-live="polite">
        <PropertySearch
          idPrefix="properties"
          mode={mode}
          onModeChange={applyMode}
          query={query}
          onQueryChange={setQuery}
          propertyType={propertyType}
          onPropertyTypeChange={setPropertyType}
          bedrooms={bedrooms}
          onBedroomsChange={setBedrooms}
          maxPrice={maxPrice}
          onMaxPriceChange={setMaxPrice}
          onSubmit={handleSearch}
          onClear={clearFilters}
          hasActiveFilters={hasFilters}
          autoFocusQuery={Boolean(initialParams?.focusSearch)}
        />

        {feedState === "loading" && <p className="feed-message">Loading properties…</p>}
        {feedState === "missing-config" && (
          <p className="feed-message">
            Property listings will appear here once the app is connected to Supabase.
          </p>
        )}
        {feedState === "error" && (
          <>
            <p className="feed-message feed-error">
              We couldn’t load properties right now. Please refresh and try again.
            </p>
            <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
              Try again
            </button>
          </>
        )}
        {feedState === "empty" && (
          <p className="feed-message">No published properties are available right now.</p>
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
                  client={client}
                  onNavigate={onNavigate}
                  key={property.id}
                />
              ))}
            </div>
          </>
        )}
        {feedState === "ready" && visibleProperties.length === 0 && (
          <div className="feed-message">
            No published properties match these filters yet. Try clearing filters or searching
            another location.
          </div>
        )}
      </section>
    </>
  );
}
