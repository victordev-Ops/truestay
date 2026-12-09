"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { listPublishedProperties, type PublicProperty } from "@truestay/data-access";
import { PropertyCard } from "@/components/property-card";
import { SearchIcon } from "@/components/icons";
import {
  BEDROOM_OPTIONS,
  BUDGET_OPTIONS,
  PROPERTY_TYPE_OPTIONS,
} from "@/lib/property-options";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

type FeedState = "loading" | "ready" | "empty" | "error" | "missing-config";
type PurposeFilter = "all" | "rent" | "sale";
type ViewMode = "all" | "featured";

const purposeOptions: { value: PurposeFilter; label: string }[] = [
  { value: "all", label: "All properties" },
  { value: "rent", label: "Rent" },
  { value: "sale", label: "Buy" },
];

export function PropertiesClient() {
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [feedState, setFeedState] = useState<FeedState>("loading");
  const [query, setQuery] = useState("");
  const [purpose, setPurpose] = useState<PurposeFilter>("all");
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

    if (nextPurpose === "rent" || nextPurpose === "sale") setPurpose(nextPurpose);
    if (nextQuery) setQuery(nextQuery);
    if (nextType) setPropertyType(nextType);
    if (nextBedrooms) setBedrooms(nextBedrooms);
    if (nextMaxPrice) setMaxPrice(nextMaxPrice);
    if (params.get("view") === "featured") setViewMode("featured");
  }, []);

  useEffect(() => {
    const client = getSupabaseBrowserClient();

    if (!client) {
      setFeedState("missing-config");
      return;
    }

    let active = true;

    listPublishedProperties(client, { limit: 60 })
      .then((rows) => {
        if (!active) return;
        setProperties(rows);
        setFeedState(rows.length ? "ready" : "empty");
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
      if (purpose !== "all" && property.purpose !== purpose) return false;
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
  }, [bedrooms, maxPrice, properties, propertyType, purpose, query, viewMode]);

  function syncUrl(
    overrides: {
      query?: string;
      purpose?: PurposeFilter;
      propertyType?: string;
      bedrooms?: string;
      maxPrice?: string;
      viewMode?: ViewMode;
    } = {},
  ) {
    const nextQuery = overrides.query ?? query;
    const nextPurpose = overrides.purpose ?? purpose;
    const nextType = overrides.propertyType ?? propertyType;
    const nextBedrooms = overrides.bedrooms ?? bedrooms;
    const nextMaxPrice = overrides.maxPrice ?? maxPrice;
    const nextView = overrides.viewMode ?? viewMode;
    const params = new URLSearchParams();

    if (nextQuery.trim()) params.set("q", nextQuery.trim());
    if (nextPurpose !== "all") params.set("purpose", nextPurpose);
    if (nextType !== "all") params.set("type", nextType);
    if (nextBedrooms !== "all") params.set("bedrooms", nextBedrooms);
    if (nextMaxPrice) params.set("max_price", nextMaxPrice);
    if (nextView === "featured") params.set("view", "featured");

    const next = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${next ? `?${next}` : ""}`);
  }

  function applyPurpose(next: PurposeFilter) {
    setPurpose(next);
    setViewMode("all");
    syncUrl({ purpose: next, viewMode: "all" });
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    syncUrl({ query });
  }

  function clearFilters() {
    setQuery("");
    setPurpose("all");
    setPropertyType("all");
    setBedrooms("all");
    setMaxPrice("");
    setViewMode("all");
    window.history.replaceState(null, "", window.location.pathname);
  }

  const heading =
    viewMode === "featured"
      ? "Featured properties"
      : purpose === "rent"
        ? "Properties for rent"
        : purpose === "sale"
          ? "Properties for sale"
          : "All properties";

  const hasFilters =
    Boolean(query.trim()) ||
    purpose !== "all" ||
    propertyType !== "all" ||
    bedrooms !== "all" ||
    Boolean(maxPrice) ||
    viewMode === "featured";

  return (
    <section className="properties-content section-inner" aria-live="polite">
      <div className="properties-toolbar">
        <form className="properties-search" onSubmit={handleSearch}>
          <label className="sr-only" htmlFor="properties-search">
            Search by city, area or property
          </label>
          <SearchIcon width={18} height={18} />
          <input
            id="properties-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="City, area or property"
          />
          <button type="submit">Search</button>
        </form>

        <div className="properties-filters">
          <div className="filter-chips" role="group" aria-label="Filter by purpose">
            {purposeOptions.map((option) => (
              <button
                key={option.value}
                type="button"
                className={purpose === option.value && viewMode === "all" ? "active" : ""}
                aria-pressed={purpose === option.value && viewMode === "all"}
                onClick={() => applyPurpose(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>

          <label className="properties-select">
            <span className="sr-only">Filter by property type</span>
            <select
              value={propertyType}
              onChange={(event) => {
                setPropertyType(event.target.value);
                syncUrl({ propertyType: event.target.value });
              }}
            >
              <option value="all">All types</option>
              {PROPERTY_TYPE_OPTIONS.map((type) => (
                <option value={type.value} key={type.value}>
                  {type.label}
                </option>
              ))}
            </select>
          </label>

          <label className="properties-select">
            <span className="sr-only">Filter by bedrooms</span>
            <select
              value={bedrooms}
              onChange={(event) => {
                setBedrooms(event.target.value);
                syncUrl({ bedrooms: event.target.value });
              }}
            >
              <option value="all">Any beds</option>
              {BEDROOM_OPTIONS.map((option) => (
                <option value={option.value} key={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          <label className="properties-select">
            <span className="sr-only">Filter by maximum budget</span>
            <select
              value={maxPrice}
              onChange={(event) => {
                setMaxPrice(event.target.value);
                syncUrl({ maxPrice: event.target.value });
              }}
            >
              <option value="">Any budget</option>
              {BUDGET_OPTIONS.map((option) => (
                <option value={option.value} key={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>

          {hasFilters && (
            <button type="button" className="properties-clear" onClick={clearFilters}>
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="properties-heading">
        <div>
          <p className="eyebrow">AVAILABLE ON TRUESTAY</p>
          <h2>{heading}</h2>
          <p>
            {viewMode === "featured"
              ? "Recent approved listings, with authorization-verified properties shown first."
              : "Browse published rentals and properties for sale across Nigeria."}
          </p>
        </div>
        <span className="properties-count">
          {feedState === "ready" ? `${visibleProperties.length} properties` : ""}
        </span>
      </div>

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
      {feedState === "empty" && (
        <p className="feed-message">
          No published properties are available yet. New approved listings will appear here.
        </p>
      )}
      {feedState === "ready" && visibleProperties.length === 0 && (
        <p className="feed-message">
          No properties match your filters. Try another location, purpose or property type.
        </p>
      )}

      <div className="property-grid">
        {visibleProperties.map((property) => (
          <PropertyCard property={property} key={property.id} />
        ))}
      </div>
    </section>
  );
}
