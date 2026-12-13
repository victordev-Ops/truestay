"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { listPublishedProperties, type PublicProperty } from "@truestay/data-access";
import { BottomNav } from "@/components/bottom-nav";
import { HomePropertyCard } from "@/components/home-property-card";
import {
  BuildingsArt,
  InteriorArt,
  ListPropertyArt,
  MovingArt,
  PaymentsArt,
  VerifiedPropertyArt,
} from "@/components/home-illustrations";
import { IntroVideo } from "@/components/intro-video";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  ArrowRightIcon,
  BoltIcon,
  CalendarIcon,
  ChevronDownIcon,
  CreditCardIcon,
  DropletIcon,
  FilterIcon,
  HammerIcon,
  MapPinIcon,
  MoreIcon,
  PaintIcon,
  SearchIcon,
  ShieldIcon,
  SnowflakeIcon,
  SofaIcon,
  SparklesIcon,
  StarIcon,
  WalletIcon,
} from "@/components/icons";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import {
  BEDROOM_OPTIONS,
  BUDGET_OPTIONS,
  PROPERTY_TYPE_OPTIONS,
} from "@/lib/property-options";

type FeedState = "loading" | "ready" | "empty" | "error" | "missing-config";
type FeedPurpose = "all" | "rent" | "sale";
type SearchMode = "rent" | "sale" | "commercial";

const SAVED_PROPERTIES_KEY = "truestay.home.saved-properties";

const serviceCategories = [
  { id: "plumbing", label: "Plumbing", icon: DropletIcon },
  { id: "electrical", label: "Electrical", icon: BoltIcon },
  { id: "cleaning", label: "Cleaning", icon: SparklesIcon },
  { id: "painting", label: "Painting", icon: PaintIcon },
  { id: "ac-repairs", label: "AC repairs", icon: SnowflakeIcon },
  { id: "carpentry", label: "Carpentry", icon: HammerIcon },
  { id: "interiors", label: "Interiors", icon: SofaIcon },
  { id: "other", label: "More services", icon: MoreIcon },
];

const protectionFeatures = [
  {
    id: "rent-protection",
    title: "Rent Protection",
    copy: "Protection for eligible tenancies is planned, pending final policy terms.",
    icon: ShieldIcon,
    meta: "Planned",
    variant: "featured",
  },
  {
    id: "secure-payments",
    title: "Secure Rent Payments",
    copy: "Rent payment records are confirmed and reconciled securely.",
    icon: CreditCardIcon,
    meta: "Wallet records",
    variant: "teal",
  },
  {
    id: "verified-inspections",
    title: "Verified Inspections",
    copy: "Inspection records and QR confirmation stay traceable.",
    icon: CalendarIcon,
    meta: "Inspections",
    variant: "amber",
  },
  {
    id: "verified-reviews",
    title: "Verified Reviews",
    copy: "Feedback is tied to eligible completed interactions.",
    icon: StarIcon,
    meta: "Reviews",
    variant: "plum",
  },
];

export default function Home() {
  const router = useRouter();
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [feedState, setFeedState] = useState<FeedState>("loading");
  const [feedPurpose, setFeedPurpose] = useState<FeedPurpose>("all");

  const [searchMode, setSearchMode] = useState<SearchMode>("rent");
  const [query, setQuery] = useState("");
  const [propertyType, setPropertyType] = useState("all");
  const [bedrooms, setBedrooms] = useState("all");
  const [maxPrice, setMaxPrice] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const purpose = params.get("purpose");
    const type = params.get("type");

    if (type === "commercial") {
      setSearchMode("commercial");
      setPropertyType("commercial");
    } else if (purpose === "rent" || purpose === "sale") {
      setSearchMode(purpose);
      setFeedPurpose(purpose);
    }

    if (type && type !== "commercial") setPropertyType(type);
    if (purpose === "rent" || purpose === "sale") setFeedPurpose(purpose);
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
        .filter((property) => feedPurpose === "all" || property.purpose === feedPurpose)
        .slice(0, 8),
    [feedPurpose, properties],
  );

  const viewAllHref =
    feedPurpose === "all" ? "/properties" : `/properties?purpose=${feedPurpose}`;

  function selectSearchMode(next: SearchMode) {
    setSearchMode(next);

    if (next === "commercial") {
      setPropertyType("commercial");
    } else if (propertyType === "commercial") {
      setPropertyType("all");
    }
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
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

    const search = params.toString();
    router.push(`/properties${search ? `?${search}` : ""}`);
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

      <section className="hp-hero" id="home" aria-labelledby="hero-title">
        <div className="hp-container hp-intro-grid">
          <div className="hp-hero-copy">
            <p className="hp-eyebrow">NIGERIA&apos;S PROPERTY &amp; HOME PLATFORM</p>
            <h1 id="hero-title">Find Your Perfect Property</h1>
            <p className="hp-hero-lede">
              Rent, buy, pay bills and find trusted help for your home — all in one place.
            </p>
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

            <Link className="hp-feature-card hp-feature-list" href="/signup">
              <div className="hp-feature-copy">
                <h2>List Your Property</h2>
                <p>Reach verified tenants and buyers.</p>
              </div>
              <ListPropertyArt className="hp-feature-art" />
            </Link>

            <Link
              className="hp-feature-card hp-feature-verified"
              href="/properties?view=featured"
            >
              <div className="hp-feature-copy">
                <h2>Verified Properties</h2>
                <p>Discover trusted property listings.</p>
              </div>
              <VerifiedPropertyArt className="hp-feature-art" />
            </Link>
          </div>
        </div>
      </section>

      <section className="hp-section hp-services-section" id="home-services" aria-labelledby="services-title">
        <div className="hp-container">
          <div className="hp-services-card">
            <div className="hp-services-head">
              <div className="hp-services-copy">
                <p className="hp-eyebrow">ARTISAN MARKETPLACE</p>
                <h2 id="services-title">Home Services</h2>
                <p className="hp-services-sub">Cleaning, repairs and more for your home.</p>
              </div>
              <div className="hp-services-media">
                <IntroVideo
                  src="/media/truestay-home-services.webm"
                  poster="/media/truestay-home-services-poster.webp"
                  className="hp-services-video"
                />
              </div>
            </div>

            <div
              className="hp-services-row"
              role="group"
              aria-label="Home service categories"
              tabIndex={0}
            >
              {serviceCategories.map((service) => {
                const ServiceIcon = service.icon;

                return (
                  <Link
                    className="hp-service-card"
                    href="/services"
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

      <section className="hp-section hp-promos-section" aria-label="More home services">
        <div className="hp-container hp-promo-grid">
          <Link className="hp-promo-card hp-promo-interior" href="/services">
            <div className="hp-promo-copy">
              <h2>Interior Design</h2>
              <p>Transform your living space</p>
            </div>
            <InteriorArt className="hp-promo-art" />
            <ArcArrow />
          </Link>

          <Link className="hp-promo-card hp-promo-moving" href="/services">
            <div className="hp-promo-copy">
              <h2>Moving Services</h2>
              <p>Find help for your relocation</p>
            </div>
            <MovingArt className="hp-promo-art" />
            <ArcArrow />
          </Link>
        </div>
      </section>

      <section className="hp-section hp-payments-section" id="bills" aria-labelledby="payments-title">
        <div className="hp-container">
          <Link className="hp-payments-card" href="/bills">
            <div className="hp-payments-copy">
              <div className="hp-payments-heading">
                <div>
                  <p className="hp-eyebrow">MORE THAN PROPERTY</p>
                  <h2 id="payments-title">Payments &amp; Utilities</h2>
                </div>
                <span className="hp-status-pill">Planned</span>
              </div>
              <p className="hp-payments-sub">
                Airtime, mobile data, electricity and wallet services in one compact hub.
              </p>
              <div className="hp-pay-chips" aria-hidden="true">
                <span>Airtime</span>
                <span>Mobile data</span>
                <span>Electricity</span>
                <span>
                  <WalletIcon width={13} height={13} />
                  Wallet
                </span>
              </div>
            </div>
            <PaymentsArt className="hp-payments-art" />
          </Link>
        </div>
      </section>

      <section
        className="hp-section hp-trust-section"
        id="payments-protection"
        aria-labelledby="trust-title"
      >
        <div className="hp-container">
          <div className="hp-section-head">
            <div>
              <p className="hp-eyebrow">RENT PROTECTION &amp; TRUST</p>
              <h2 id="trust-title">Protected at every step</h2>
              <p>The safeguards TrueStay is building into eligible property journeys.</p>
            </div>
          </div>

          <div className="hp-trust-grid">
            {protectionFeatures.map((feature) => {
              const FeatureIcon = feature.icon;

              return (
                <article
                  className={`hp-trust-card hp-trust-${feature.variant}`}
                  key={feature.id}
                >
                  <span className="hp-trust-icon" aria-hidden="true">
                    <FeatureIcon width={19} height={19} />
                  </span>
                  <div>
                    <h3>{feature.title}</h3>
                    <p>{feature.copy}</p>
                  </div>
                  <span className="hp-trust-meta">{feature.meta}</span>
                </article>
              );
            })}
          </div>

          <p className="hp-status-note">
            These protection features are still being implemented. TrueStay will enable each one
            only after provider and policy details are confirmed.
          </p>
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
              <p className="hp-eyebrow">PROPERTY DISCOVERY</p>
              <h2 id="discover-title">Discover Properties</h2>
              <p>Recent rentals, homes for sale and properties by location.</p>
            </div>
            <Link className="hp-inline-link hp-inline-link-strong" href={viewAllHref}>
              View all
              <ArrowRightIcon width={15} height={15} />
            </Link>
          </div>

          <form className="hp-search" onSubmit={handleSearchSubmit}>
            <div className="hp-search-tabs" role="group" aria-label="Choose property search type">
              {(["rent", "sale", "commercial"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  className={searchMode === mode ? "active" : ""}
                  aria-pressed={searchMode === mode}
                  onClick={() => selectSearchMode(mode)}
                >
                  {mode === "sale" ? "Buy" : mode === "rent" ? "Rent" : "Commercial"}
                </button>
              ))}
            </div>

            <div className="hp-search-bar">
              <div className="hp-search-field">
                <MapPinIcon width={18} height={18} />
                <label className="sr-only" htmlFor="home-location">
                  City, area or estate
                </label>
                <input
                  id="home-location"
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="City, area or estate"
                  autoComplete="off"
                />
              </div>
              <button className="hp-search-submit" type="submit">
                <SearchIcon width={17} height={17} />
                Search
              </button>
              <button
                className="hp-filter-toggle"
                type="button"
                aria-expanded={filtersOpen}
                aria-controls="home-search-filters"
                onClick={() => setFiltersOpen((current) => !current)}
              >
                <FilterIcon width={17} height={17} />
                Filters
                <ChevronDownIcon
                  className={filtersOpen ? "is-open" : ""}
                  width={15}
                  height={15}
                />
              </button>
            </div>

            <div
              className={`hp-search-filters ${filtersOpen ? "is-open" : ""}`}
              id="home-search-filters"
              hidden={!filtersOpen}
            >
              <div className="hp-search-select">
                <label htmlFor="home-property-type">Property type</label>
                <select
                  id="home-property-type"
                  value={searchMode === "commercial" ? "commercial" : propertyType}
                  onChange={(event) => setPropertyType(event.target.value)}
                  disabled={searchMode === "commercial"}
                >
                  <option value="all">Any type</option>
                  {PROPERTY_TYPE_OPTIONS.map((option) => (
                    <option value={option.value} key={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="hp-search-select">
                <label htmlFor="home-bedrooms">Bedrooms</label>
                <select
                  id="home-bedrooms"
                  value={bedrooms}
                  onChange={(event) => setBedrooms(event.target.value)}
                >
                  <option value="all">Any beds</option>
                  {BEDROOM_OPTIONS.map((option) => (
                    <option value={option.value} key={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="hp-search-select">
                <label htmlFor="home-budget">Maximum budget</label>
                <select
                  id="home-budget"
                  value={maxPrice}
                  onChange={(event) => setMaxPrice(event.target.value)}
                >
                  <option value="">Any budget</option>
                  {BUDGET_OPTIONS.map((option) => (
                    <option value={option.value} key={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </form>

          <div className="hp-feed-toolbar">
            <div className="hp-feed-tabs" role="group" aria-label="Filter properties by purpose">
              {(["all", "rent", "sale"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={feedPurpose === value ? "active" : ""}
                  aria-pressed={feedPurpose === value}
                  onClick={() => setFeedPurpose(value)}
                >
                  {value === "all" ? "All" : value === "rent" ? "Rent" : "Buy"}
                </button>
              ))}
            </div>
            <span className="hp-feed-caption">
              {feedPurpose === "all"
                ? "Recently added"
                : feedPurpose === "rent"
                  ? "Rentals"
                  : "For sale"}
            </span>
          </div>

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
            {feedState === "empty" && (
              <p className="hp-feed-message">
                No published properties are available yet. New approved listings will appear here.
              </p>
            )}
            {feedState === "ready" && visibleProperties.length === 0 && (
              <p className="hp-feed-message">
                No listings match this view. Try another purpose or search all properties.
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
                  saved={savedIds.includes(property.id)}
                  onToggleSave={toggleSaved}
                  key={property.id}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      <SiteFooter />
      <BottomNav />
    </main>
  );
}

function ArcArrow() {
  return (
    <span className="hp-promo-arrow" aria-hidden="true">
      <ArrowRightIcon width={14} height={14} />
    </span>
  );
}
