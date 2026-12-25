import { useEffect, useMemo, useState, type FormEvent } from "react";
import type { TrueStaySupabaseClient } from "@truestay/data-access";
import {
  PROPERTY_TYPE_OPTIONS,
  SERVICE_CATEGORY_COPY,
  readSavedPropertyIds,
  recordRecentPropertySearch,
  writeSavedPropertyIds,
  type PropertySearchMode as SharedSearchMode,
} from "@truestay/types";
import {
  ArrowRightIcon,
  KeyIcon,
  PhoneIcon,
  TvIcon,
  WifiIcon,
} from "./icons";
import { SERVICE_CATEGORY_ICONS } from "./service-icons";
import {
  BuildingsArt,
  ListPropertyArt,
  VerifiedPropertyArt,
} from "./home-illustrations";
import { IntroVideo } from "./IntroVideo";
import { PropertySearch } from "./PropertySearch";
import { HomePropertyCard } from "./PropertyCards";
import { useDiscoveryFeed, type NavigationHandler } from "./discovery-feed";
import type { HomeSearchMode, PropertySearchParams } from "./navigation";

const HOME_BILL_SERVICES = [
  { label: "Data", detail: "Mobile data bundles", icon: WifiIcon },
  { label: "Airtime", detail: "Mobile top-ups", icon: PhoneIcon },
  { label: "DSTV subscriptions", detail: "Cable TV renewals", icon: TvIcon },
  { label: "Rent payments", detail: "Rent obligations and receipts", icon: KeyIcon },
] as const;

export function HomeView({
  client,
  onNavigate,
}: {
  client: TrueStaySupabaseClient | null;
  onNavigate: NavigationHandler;
}) {
  const { properties, propertyImages, propertyAmenities, feedState, mediaError, reload } = useDiscoveryFeed(
    client,
    24,
    "Property photos could not be loaded. Please refresh to try again.",
  );

  const [searchMode, setSearchMode] = useState<HomeSearchMode>("rent");
  const [query, setQuery] = useState("");
  const [propertyType, setPropertyType] = useState("all");
  const [bedrooms, setBedrooms] = useState("all");
  const [maxPrice, setMaxPrice] = useState("");
  const [savedIds, setSavedIds] = useState<string[]>([]);

  useEffect(() => {
    setSavedIds(readSavedPropertyIds());
  }, []);

  const visibleProperties = useMemo(
    () =>
      properties
        .filter((property) => {
          if (searchMode === "commercial") {
            return property.property_type === "commercial";
          }
          if (property.purpose !== searchMode) return false;
          if (propertyType !== "all" && property.property_type !== propertyType) return false;
          return true;
        })
        .slice(0, 8),
    [properties, propertyType, searchMode],
  );

  function selectSearchMode(next: HomeSearchMode) {
    setSearchMode(next);
    if (next === "commercial") setPropertyType("commercial");
    else if (propertyType === "commercial") setPropertyType("all");
  }

  function searchParams(focusSearch = false): PropertySearchParams {
    return {
      query: query.trim() || undefined,
      mode: searchMode,
      propertyType:
        searchMode === "commercial" ? "commercial" : propertyType === "all" ? undefined : propertyType,
      bedrooms: bedrooms === "all" ? undefined : bedrooms,
      maxPrice: maxPrice || undefined,
      focusSearch: focusSearch || undefined,
    };
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    recordRecentPropertySearch({
      query,
      mode: searchMode as SharedSearchMode,
      propertyType,
      bedrooms,
      maxPrice,
    });
    onNavigate({ view: "properties", params: searchParams() });
  }

  function toggleSaved(id: string) {
    setSavedIds((current) => {
      const next = current.includes(id)
        ? current.filter((value) => value !== id)
        : [...current, id];
      writeSavedPropertyIds(next);
      return next;
    });
  }

  const viewAllHref = searchMode === "commercial" ? "/properties?type=commercial" : "properties";
  const viewAllParams: PropertySearchParams =
    searchMode === "commercial" ? { mode: "commercial", propertyType: "commercial" } : { mode: searchMode };

  return (
    <>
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
            <a
              className="hp-feature-card hp-feature-card-large hp-feature-find"
              href="/properties"
              onClick={(event) => {
                event.preventDefault();
                onNavigate({ view: "properties" });
              }}
            >
              <div className="hp-feature-copy">
                <h2>Find a Property</h2>
                <p>Discover properties for rent and sale.</p>
              </div>
              <BuildingsArt className="hp-feature-art" />
              <span className="hp-feature-arrow" aria-hidden="true">
                <ArrowRightIcon width={15} height={15} />
              </span>
            </a>

            <a
              className="hp-feature-card hp-feature-list"
              href="/list-property"
              onClick={(event) => {
                event.preventDefault();
                onNavigate({ view: "listing" });
              }}
            >
              <div className="hp-feature-copy">
                <h2>List Your Property</h2>
                <p>Reach verified tenants and buyers.</p>
              </div>
              <ListPropertyArt className="hp-feature-art" />
            </a>

            <a
              className="hp-feature-card hp-feature-bills"
              href="/bills"
              onClick={(event) => {
                event.preventDefault();
                onNavigate({ view: "bills" });
              }}
            >
              <div className="hp-feature-copy">
                <h2>Rent &amp; Bills</h2>
                <p>Rent and bill payments in one verified record.</p>
                <span className="hp-feature-tag">Planned</span>
              </div>
              <VerifiedPropertyArt className="hp-feature-art" />
            </a>
          </div>
        </div>
      </section>

      <section className="hp-section hp-search-section" aria-label="Search properties">
        <div className="hp-container">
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
            onQueryFocus={() =>
              onNavigate({ view: "properties", params: searchParams(true) })
            }
          />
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
            <a
              className="hp-inline-link hp-inline-link-strong"
              href={viewAllHref}
              onClick={(event) => {
                event.preventDefault();
                onNavigate({ view: "properties", params: viewAllParams });
              }}
            >
              View all
              <ArrowRightIcon width={15} height={15} />
            </a>
          </div>



          <div className="hp-feed-status" role="status" aria-live="polite">
            {feedState === "loading" && <p className="hp-feed-message">Loading properties…</p>}
            {feedState === "missing-config" && (
              <p className="hp-feed-message">
                Property listings will appear here once the app is connected to Supabase.
              </p>
            )}
            {feedState === "error" && (
              <>
                <p className="hp-feed-message hp-feed-error">
                  We couldn&apos;t load properties right now. Please try again shortly.
                </p>
                <button type="button" className="btn btn-secondary btn-sm" onClick={reload}>
                  Try again
                </button>
              </>
            )}
            {feedState === "empty" && (
              <p className="hp-feed-message">
                No published properties are available right now. Check back soon.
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
                  amenities={propertyAmenities[property.id] ?? []}
                  saved={savedIds.includes(property.id)}
                  onToggleSave={toggleSaved}
                  client={client}
                  onNavigate={onNavigate}
                  key={property.id}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <section
        className="hp-section hp-services-section"
        id="home-services"
        aria-labelledby="services-title"
      >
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
              {SERVICE_CATEGORY_COPY.map((service) => {
                const ServiceIcon = SERVICE_CATEGORY_ICONS[service.id];
                return (
                  <a
                    className="hp-service-card"
                    href={`/services/${service.id}`}
                    key={service.id}
                    aria-label={`${service.label} services`}
                    onClick={(event) => {
                      event.preventDefault();
                      onNavigate({ view: "service", id: service.id });
                    }}
                  >
                    <span className="hp-service-icon" aria-hidden="true">
                      <ServiceIcon width={20} height={20} />
                    </span>
                    <span className="hp-service-label">{service.label}</span>
                  </a>
                );
              })}
            </div>

            <div className="hp-services-foot">
              <span className="hp-services-note">Artisan marketplace is planned.</span>
              <a
                className="hp-inline-link"
                href="/services"
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate({ view: "services" });
                }}
              >
                View all services
                <ArrowRightIcon width={15} height={15} />
              </a>
            </div>
          </div>
        </div>
      </section>

      <section
        className="hp-section hp-bills-section"
        id="home-bills"
        aria-labelledby="home-bills-title"
      >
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
              <a
                className="hp-inline-link"
                href="/bills"
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate({ view: "bills" });
                }}
              >
                View bills
                <ArrowRightIcon width={15} height={15} />
              </a>
            </div>

            <div className="hp-bills-grid" role="list" aria-label="Bill payment categories">
              {HOME_BILL_SERVICES.map((service) => {
                const BillIcon = service.icon;
                return (
                  <a
                    className="hp-bill-card"
                    href={`/bills#${service.label.toLowerCase().replaceAll(" ", "-")}`}
                    key={service.label}
                    role="listitem"
                    onClick={(event) => {
                      event.preventDefault();
                      onNavigate({ view: "bills" });
                    }}
                  >
                    <span className="hp-bill-icon" aria-hidden="true">
                      <BillIcon width={19} height={19} />
                    </span>
                    <span className="hp-bill-copy">
                      <strong>{service.label}</strong>
                      <span>{service.detail}</span>
                      <span className="hp-bill-status">Planned</span>
                    </span>
                  </a>
                );
              })}
            </div>

            <div className="hp-services-foot">
              <span className="hp-services-note">
                Bill payments are planned and not live yet.
              </span>
              <a
                className="hp-inline-link"
                href="/bills"
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate({ view: "bills" });
                }}
              >
                Explore bills
                <ArrowRightIcon width={15} height={15} />
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}

export function propertyTypeLabelFor(value: string): string {
  return PROPERTY_TYPE_OPTIONS.find((item) => item.value === value)?.label ?? value;
}
