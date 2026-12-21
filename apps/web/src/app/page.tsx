"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  listPublishedProperties,
  listPublishedPropertyImages,
  type PublicProperty,
} from "@truestay/data-access";
import { BottomNav } from "@/components/bottom-nav";
import { HomePropertyCard } from "@/components/home-property-card";
import {
  BuildingsArt,
  ListPropertyArt,
  VerifiedPropertyArt,
} from "@/components/home-illustrations";
import { IntroVideo } from "@/components/intro-video";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  ArrowRightIcon,
  KeyIcon,
  MapPinIcon,
  PhoneIcon,
  TvIcon,
  WifiIcon,
} from "@/components/icons";
import {
  PropertySearch,
  type PropertySearchMode,
} from "@/components/property-search";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { SERVICE_CATEGORIES } from "@/lib/service-catalog";

type FeedState = "loading" | "ready" | "empty" | "error" | "missing-config";

const SAVED_PROPERTIES_KEY = "truestay.home.saved-properties";

const HOME_BILL_SERVICES = [
  {
    href: "/bills#mobile-data",
    label: "Data",
    detail: "Mobile data bundles",
    icon: WifiIcon,
  },
  {
    href: "/bills#airtime",
    label: "Airtime",
    detail: "Mobile top-ups",
    icon: PhoneIcon,
  },
  {
    href: "/bills#cable-tv",
    label: "DSTV subscriptions",
    detail: "Cable TV renewals",
    icon: TvIcon,
  },
  {
    href: "/bills#rent",
    label: "Rent payments",
    detail: "Rent obligations and receipts",
    icon: KeyIcon,
  },
] as const;

export default function Home() {
  const router = useRouter();
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [propertyImages, setPropertyImages] = useState<Record<string, string>>({});
  const [feedState, setFeedState] = useState<FeedState>("loading");
  const [mediaError, setMediaError] = useState("");

  const [searchMode, setSearchMode] = useState<PropertySearchMode>("rent");
  const [query, setQuery] = useState("");
  const [propertyType, setPropertyType] = useState("all");
  const [bedrooms, setBedrooms] = useState("all");
  const [maxPrice, setMaxPrice] = useState("");
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [accountDeleted, setAccountDeleted] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const purpose = params.get("purpose");
    const type = params.get("type");

    if (params.get("account") === "deleted") {
      setAccountDeleted(true);
    }

    if (type === "commercial") {
      setSearchMode("commercial");
      setPropertyType("commercial");
    } else if (purpose === "rent" || purpose === "sale") {
      setSearchMode(purpose);
    }

    if (type && type !== "commercial") setPropertyType(type);
  }, []);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SAVED_PROPERTIES_KEY);
      if (!raw) return;
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        setSavedIds(parsed.filter((value): value is string => typeof value === "string"));
      }
    } catch {
      // Saved properties are a convenience; ignore unavailable storage.
    }
  }, []);

  useEffect(() => {
    const client = getSupabaseBrowserClient();

    if (!client) {
      setFeedState("missing-config");
      return;
    }

    let active = true;

    listPublishedProperties(client, { limit: 24 })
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
          if (active) setMediaError("Property photos could not be loaded. Please refresh to try again.");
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

  const cities = useMemo(() => {
    const seen = new Set<string>();

    for (const property of properties) {
      const city = property.city?.trim();
      if (city) seen.add(city);
    }

    return Array.from(seen).slice(0, 8);
  }, [properties]);

  const visibleProperties = useMemo(
    () =>
      properties
        .filter((property) => {
          if (searchMode === "commercial") {
            return property.property_type === "commercial";
          }

          if (property.purpose !== searchMode) return false;
          if (propertyType !== "all" && property.property_type !== propertyType) {
            return false;
          }

          return true;
        })
        .slice(0, 8),
    [properties, propertyType, searchMode],
  );

  const viewAllHref =
    searchMode === "commercial"
      ? "/properties?type=commercial"
      : `/properties?purpose=${searchMode}`;

  function selectSearchMode(next: PropertySearchMode) {
    setSearchMode(next);

    if (next === "commercial") {
      setPropertyType("commercial");
    } else if (propertyType === "commercial") {
      setPropertyType("all");
    }
  }

  function getPropertiesSearchHref(focusSearch = false) {
    const params = new URLSearchParams();

    if (query.trim()) params.set("q", query.trim());

    if (searchMode === "commercial") {
      params.set("type", "commercial");
    } else {
      params.set("purpose", searchMode);
      if (propertyType !== "all") params.set("type", propertyType);
    }

    if (bedrooms !== "all") params.set("bedrooms", bedrooms);
    if (maxPrice) params.set("max_price", maxPrice);
    if (focusSearch) params.set("search_focus", "1");

    const search = params.toString();
    return `/properties${search ? `?${search}` : ""}`;
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    router.push(getPropertiesSearchHref());
  }

  function toggleSaved(id: string) {
    setSavedIds((current) => {
      const next = current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id];

      try {
        window.localStorage.setItem(SAVED_PROPERTIES_KEY, JSON.stringify(next));
      } catch {
        // The page stays usable when storage is blocked.
      }

      return next;
    });
  }

  return (
    <main className="home hp-page">
      <SiteHeader />

      {accountDeleted && (
        <div className="hp-container home-account-deleted" role="status">
          <p>Your TrueStay account has been deleted. You have been signed out.</p>
          <button
            type="button"
            onClick={() => setAccountDeleted(false)}
            aria-label="Dismiss account deletion message"
          >
            ×
          </button>
        </div>
      )}

      <section className="hp-hero" id="home" aria-labelledby="hero-title">
        <div className="hp-container hp-intro-grid">
          <div className="hp-hero-copy">
            
            <h1 id="hero-title">Find Your Perfect Home</h1>
            <div className="hp-hero-media">
              <IntroVideo
                src="/media/truestay-hero.webm"
                poster="/media/truestay-hero.avif"
                className="hp-hero-video"
              />
            </div>
          </div>

          <div className="hp-feature-grid">
            <Link className="hp-feature-card hp-feature-card-large hp-feature-find" href="/properties">
              <div className="hp-feature-copy">
                <h2>Find a Property</h2>
                <p>Discover properties for rent and sale.</p>
              </div>
              <BuildingsArt className="hp-feature-art" />
              <span className="hp-feature-arrow" aria-hidden="true">
                <ArrowRightIcon width={15} height={15} />
              </span>
            </Link>

            <Link className="hp-feature-card hp-feature-list" href="/list-property">
              <div className="hp-feature-copy">
                <h2>List Your Property</h2>
                <p>Reach verified tenants and buyers.</p>
              </div>
              <ListPropertyArt className="hp-feature-art" />
            </Link>

            <Link className="hp-feature-card hp-feature-bills" href="/bills">
              <div className="hp-feature-copy">
                <h2>Rent &amp; Bills</h2>
                <p>Rent and bill payments in one verified record.</p>
                <span className="hp-feature-tag">Planned</span>
              </div>
              <VerifiedPropertyArt className="hp-feature-art" />
            </Link>
          </div>
        </div>
      </section>

      <section
        className="hp-section hp-discover-section"
        id="available-properties"
        aria-labelledby="discover-title"
      >
        <div className="hp-container">
          <div className="hp-section-head hp-section-head-row">
            <div>
              <h2 id="discover-title">Properties available now</h2>
            </div>
            <Link className="hp-inline-link hp-inline-link-strong" href={viewAllHref}>
              View all
              <ArrowRightIcon width={15} height={15} />
            </Link>
          </div>

          <PropertySearch
            idPrefix="home"
            mode={searchMode}
            onModeChange={selectSearchMode}
            query={query}
            onQueryChange={setQuery}
            propertyType={propertyType}
            onPropertyTypeChange={setPropertyType}
            bedrooms={bedrooms}
            onBedroomsChange={setBedrooms}
            maxPrice={maxPrice}
            onMaxPriceChange={setMaxPrice}
            onSubmit={handleSearchSubmit}
            onQueryFocus={() => router.push(getPropertiesSearchHref(true), { scroll: false })}
          />

          {cities.length > 0 && (
            <div className="hp-city-row">
              <span className="hp-city-label">By location</span>
              <div className="hp-city-scroll">
                {cities.map((city) => (
                  <Link
                    className="hp-city-chip"
                    href={`/properties?q=${encodeURIComponent(city)}`}
                    key={city}
                  >
                    <MapPinIcon width={13} height={13} />
                    {city}
                  </Link>
                ))}
              </div>
            </div>
          )}

          <div className="hp-feed-status" role="status" aria-live="polite">
            {feedState === "loading" && <p className="hp-feed-message">Loading properties…</p>}
            {feedState === "missing-config" && (
              <p className="hp-feed-message">
                Property listings will appear here once the app is connected to Supabase.
              </p>
            )}
            {feedState === "error" && (
              <p className="hp-feed-message hp-feed-error">
                We couldn&apos;t load properties right now. Please try again shortly.
              </p>
            )}
            {mediaError && visibleProperties.length > 0 && (
              <p className="hp-feed-message hp-feed-error" role="alert">
                {mediaError}
              </p>
            )}
          </div>

          {visibleProperties.length > 0 && (
            <div
              className="hp-property-carousel"
              role="group"
              aria-label="Property listings"
              tabIndex={0}
            >
              {visibleProperties.map((property) => (
                <HomePropertyCard
                  property={property}
                  imageUrl={propertyImages[property.id]}
                  saved={savedIds.includes(property.id)}
                  onToggleSave={toggleSaved}
                  key={property.id}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <section className="hp-section hp-services-section" id="home-services" aria-labelledby="services-title">
        <div className="hp-container hp-services-stage">
          <div className="hp-services-media">
            <IntroVideo
              src="/media/truestay-home-services.webm"
              poster="/media/truestay-home-services-poster.webp"
              className="hp-services-video"
            />
          </div>

          <div className="hp-services-card">
            <div className="hp-services-head">
              <div className="hp-services-copy">
                <p className="hp-eyebrow">ARTISAN MARKETPLACE</p>
                <h2 id="services-title">Home Services</h2>
                <p className="hp-services-sub">Cleaning, repairs and more for your home.</p>
              </div>
            </div>

            <div
              className="hp-services-row"
              role="group"
              aria-label="Home service categories"
              tabIndex={0}
            >
              {SERVICE_CATEGORIES.map((service) => {
                const ServiceIcon = service.icon;

                return (
                  <Link
                    className="hp-service-card"
                    href={`/services/${service.id}`}
                    key={service.id}
                    aria-label={`${service.label} services`}
                  >
                    <span className="hp-service-icon" aria-hidden="true">
                      <ServiceIcon width={20} height={20} />
                    </span>
                    <span className="hp-service-label">{service.label}</span>
                  </Link>
                );
              })}
            </div>

            <div className="hp-services-foot">
              <span className="hp-services-note">Artisan marketplace is planned.</span>
              <Link className="hp-inline-link" href="/services">
                View all services
                <ArrowRightIcon width={15} height={15} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <section className="hp-section hp-bills-section" id="home-bills" aria-labelledby="home-bills-title">
        <div className="hp-container">
          <div className="hp-bills-card">
            <div className="hp-bills-head">
              <div className="hp-services-copy">
                <p className="hp-eyebrow">BILLS &amp; UTILITIES</p>
                <h2 id="home-bills-title">Bills &amp; Payments</h2>
                <p className="hp-services-sub">
                  Data, airtime, DSTV subscriptions and rent payments in one place.
                </p>
              </div>
              <Link className="hp-inline-link" href="/bills">
                View bills
                <ArrowRightIcon width={15} height={15} />
              </Link>
            </div>

            <div className="hp-bills-grid" role="list" aria-label="Bill payment categories">
              {HOME_BILL_SERVICES.map((service) => {
                const BillIcon = service.icon;

                return (
                  <Link
                    className="hp-bill-card"
                    href={service.href}
                    key={service.label}
                    role="listitem"
                  >
                    <span className="hp-bill-icon" aria-hidden="true">
                      <BillIcon width={19} height={19} />
                    </span>
                    <span className="hp-bill-copy">
                      <strong>{service.label}</strong>
                      <span>{service.detail}</span>
                      <span className="hp-bill-status">Planned</span>
                    </span>
                  </Link>
                );
              })}
            </div>

            <div className="hp-services-foot">
              <span className="hp-services-note">Bill payments are planned and not live yet.</span>
              <Link className="hp-inline-link" href="/bills">
                Explore bills
                <ArrowRightIcon width={15} height={15} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <SiteFooter />
      <BottomNav />
    </main>
  );
}
