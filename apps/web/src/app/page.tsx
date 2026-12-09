"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { listPublishedProperties, type PublicProperty } from "@truestay/data-access";
import { IntroVideo } from "@/components/intro-video";
import { PropertyCard } from "@/components/property-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  ArrowRightIcon,
  BoltIcon,
  BuildingIcon,
  CheckShieldIcon,
  ChevronRightIcon,
  CreditCardIcon,
  HomeIcon,
  KeyIcon,
  MapPinIcon,
  PhoneIcon,
  PlusIcon,
  ReceiptIcon,
  SearchIcon,
  ShieldIcon,
  TvIcon,
  WifiIcon,
  WrenchIcon,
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

const homeServices = [
  "Plumbing",
  "Electrical repairs",
  "Painting",
  "Cleaning",
  "Carpentry",
  "Installations",
];

const billServices = [
  { title: "Airtime", description: "Top up mobile airtime", icon: PhoneIcon, id: "airtime" },
  { title: "Mobile data", description: "Buy data bundles", icon: WifiIcon, id: "mobile-data" },
  { title: "Electricity", description: "Pay electricity bills", icon: BoltIcon, id: "electricity" },
  { title: "Cable TV", description: "Renew TV subscriptions", icon: TvIcon, id: "cable-tv" },
];

type Shortcut = {
  id: string;
  title: string;
  description: string;
  href: string;
  icon: typeof KeyIcon;
  badge?: string;
};

const shortcuts: Shortcut[] = [
  {
    id: "rent",
    title: "Rent a property",
    description: "Homes and spaces across Nigeria",
    href: "/properties?purpose=rent",
    icon: KeyIcon,
  },
  {
    id: "buy",
    title: "Buy a property",
    description: "Homes, land and commercial space",
    href: "/properties?purpose=sale",
    icon: BuildingIcon,
  },
  {
    id: "bills",
    title: "Bills & utilities",
    description: "Airtime, data, electricity and TV",
    href: "/bills",
    icon: ReceiptIcon,
    badge: "Planned",
  },
  {
    id: "home-services",
    title: "Home services",
    description: "Cleaning, repairs and maintenance",
    href: "/#home-services",
    icon: HomeIcon,
    badge: "Planned",
  },
  {
    id: "artisans",
    title: "Artisan marketplace",
    description: "Find skilled property professionals",
    href: "/services",
    icon: WrenchIcon,
    badge: "Planned",
  },
];

const trustPoints = [
  {
    title: "Server-verified payments",
    copy: "A payment is never marked complete by the client.",
    icon: ShieldIcon,
  },
  {
    title: "Traceable records",
    copy: "Amounts and references stay linked to each transaction.",
    icon: CreditCardIcon,
  },
  {
    title: "Verification-first",
    copy: "Identity and property authorization are checked separately.",
    icon: CheckShieldIcon,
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

    return Array.from(seen).slice(0, 6);
  }, [properties]);

  const visibleProperties = useMemo(
    () =>
      properties
        .filter((property) => feedPurpose === "all" || property.purpose === feedPurpose)
        .slice(0, 3),
    [feedPurpose, properties],
  );

  const purposeTitle =
    feedPurpose === "rent"
      ? "Rentals for you"
      : feedPurpose === "sale"
        ? "Properties for sale"
        : "Latest properties";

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

  const viewAllHref =
    feedPurpose === "all" ? "/properties" : `/properties?purpose=${feedPurpose}`;

  return (
    <main className="home">
      <SiteHeader />

      <section className="home-hero" id="home" aria-labelledby="hero-title">
        <div className="section-inner">
          <div className="hero-top">
            <div className="hero-copy">
              <p className="eyebrow">NIGERIA&apos;S PROPERTY &amp; HOME PLATFORM</p>
              <h1 id="hero-title">Find a home. Manage life around it.</h1>
              <p className="hero-lede">
                Rent or buy across Nigeria, keep inspections and bills in one place, and find
                trusted people for the work home needs.
              </p>
            </div>

            <div className="hero-media">
              <IntroVideo
                src="/media/truestay-hero.webm"
                poster="/media/truestay-hero.avif"
                className="hero-video"
              />
            </div>
          </div>

          <form className="hero-search" id="search-property" onSubmit={handleSearchSubmit}>
            <div className="hero-tabs" role="group" aria-label="Choose property search type">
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

            <div className="hero-search-fields">
              <div className="hero-field hero-field-location">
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

              <div className="hero-field hero-field-select">
                <label className="sr-only" htmlFor="home-property-type">
                  Property type
                </label>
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

              <div className="hero-field hero-field-select">
                <label className="sr-only" htmlFor="home-bedrooms">
                  Bedrooms
                </label>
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

              <div className="hero-field hero-field-select">
                <label className="sr-only" htmlFor="home-budget">
                  Maximum budget
                </label>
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

              <button className="btn btn-primary hero-search-submit" type="submit">
                <SearchIcon width={17} height={17} />
                Search
              </button>
            </div>
          </form>

          <div className="hero-note">
            <Link href="/properties">
              Browse every published property
              <ArrowRightIcon width={15} height={15} />
            </Link>
            <span>Buying, renting and commercial property in one search.</span>
          </div>
        </div>
      </section>

      <section className="home-post-strip" aria-labelledby="post-property-title">
        <div className="section-inner post-strip">
          <span className="post-strip-icon" aria-hidden="true">
            <PlusIcon width={20} height={20} />
          </span>
          <div className="post-strip-copy">
            <strong id="post-property-title">Have a property to list?</strong>
            <span>Landlords and agents can post a property through the TrueStay account flow.</span>
          </div>
          <Link className="btn btn-primary btn-sm" href="/signup">
            Post a property
            <ArrowRightIcon width={16} height={16} />
          </Link>
        </div>
      </section>

      <section className="home-section home-shortcuts" aria-labelledby="shortcuts-title">
        <div className="section-inner">
          <div className="home-section-head">
            <div>
              <p className="eyebrow">EXPLORE TRUESTAY</p>
              <h2 id="shortcuts-title">Everything for your property life</h2>
              <p>Search, pay and get help without leaving the platform.</p>
            </div>
          </div>

          <div className="shortcut-grid">
            {shortcuts.map((shortcut) => {
              const ShortcutIcon = shortcut.icon;

              return (
                <Link className="shortcut-card" href={shortcut.href} key={shortcut.id}>
                  <span className="shortcut-icon" aria-hidden="true">
                    <ShortcutIcon width={20} height={20} />
                  </span>
                  <span className="shortcut-copy">
                    <strong>{shortcut.title}</strong>
                    <span>{shortcut.description}</span>
                  </span>
                  {shortcut.badge && <span className="shortcut-badge">{shortcut.badge}</span>}
                  <ChevronRightIcon className="shortcut-arrow" width={16} height={16} />
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {cities.length > 0 && (
        <section className="home-section home-locations" aria-labelledby="locations-title">
          <div className="section-inner">
            <div className="home-section-head">
              <div>
                <p className="eyebrow">EXPLORE BY CITY</p>
                <h2 id="locations-title">Find property by location</h2>
                <p>Cities with published listings in the current TrueStay feed.</p>
              </div>
              <Link className="btn btn-secondary btn-sm" href="/properties">
                All properties
                <ArrowRightIcon width={16} height={16} />
              </Link>
            </div>

            <div className="city-grid">
              {cities.map((city) => (
                <Link
                  className="city-card"
                  href={`/properties?q=${encodeURIComponent(city)}`}
                  key={city}
                >
                  <span className="city-icon" aria-hidden="true">
                    <MapPinIcon width={18} height={18} />
                  </span>
                  <strong>{city}</strong>
                  <ChevronRightIcon width={16} height={16} />
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <section
        className="home-section featured-home"
        id="available-properties"
        aria-labelledby="featured-title"
        aria-live="polite"
      >
        <div className="section-inner">
          <div className="home-section-head">
            <div>
              <p className="eyebrow">AVAILABLE ON TRUESTAY</p>
              <h2 id="featured-title">{purposeTitle}</h2>
              <p>
                {feedPurpose === "rent"
                  ? "Homes and spaces currently listed for rent."
                  : feedPurpose === "sale"
                    ? "Homes and spaces currently listed for sale."
                    : "A compact view of recent approved listings."}
              </p>
            </div>
            <div className="home-section-actions">
              <div className="filter-chips" role="group" aria-label="Filter properties by purpose">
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
              <Link className="btn btn-secondary btn-sm" href={viewAllHref}>
                View all
                <ArrowRightIcon width={16} height={16} />
              </Link>
            </div>
          </div>

          {feedState === "loading" && <p className="feed-message">Loading properties…</p>}
          {feedState === "missing-config" && (
            <p className="feed-message">
              Property listings will appear here once the app is connected to Supabase.
            </p>
          )}
          {feedState === "error" && (
            <p className="feed-message feed-error">
              We couldn&apos;t load properties right now. Please try again shortly.
            </p>
          )}
          {feedState === "empty" && (
            <p className="feed-message">
              No published properties are available yet. New approved listings will appear here.
            </p>
          )}
          {feedState === "ready" && visibleProperties.length === 0 && (
            <p className="feed-message">
              No listings match this view. Try another purpose or search all properties.
            </p>
          )}

          <div className="property-grid home-property-grid">
            {visibleProperties.map((property) => (
              <PropertyCard property={property} key={property.id} compact />
            ))}
          </div>
        </div>
      </section>

      <section className="home-section services-home" id="home-services" aria-labelledby="services-title">
        <div className="section-inner services-grid">
          <div className="services-copy">
            <p className="eyebrow">HOME SERVICES</p>
            <h2 id="services-title">Trusted help for everyday home needs.</h2>
            <p>
              Find professional artisans for maintenance, repairs and improvements, then keep the
              service record in your TrueStay account.
            </p>
            <div className="service-chips" aria-label="Home service categories">
              {homeServices.map((service) => (
                <span className="service-chip" key={service}>
                  <span className="service-dot" aria-hidden="true" />
                  {service}
                </span>
              ))}
            </div>
            <div className="section-actions">
              <Link className="btn btn-primary" href="/services">
                Explore home services
                <ArrowRightIcon width={17} height={17} />
              </Link>
              <Link className="btn btn-text" href="/signup">
                Join as an artisan
              </Link>
            </div>
          </div>

          <div className="services-media">
            <IntroVideo
              src="/media/truestay-home-services.webm"
              poster="/media/truestay-home-services-poster.webp"
              className="services-video"
            />
          </div>
        </div>
      </section>

      <section className="home-section bills-home" id="bills" aria-labelledby="bills-title">
        <div className="section-inner">
          <div className="home-section-head">
            <div>
              <p className="eyebrow">BILLS &amp; UTILITIES</p>
              <h2 id="bills-title">Pay home bills without leaving TrueStay.</h2>
              <p>Airtime, mobile data, electricity and TV in one compact hub.</p>
            </div>
            <Link className="btn btn-secondary btn-sm" href="/bills">
              <ReceiptIcon width={16} height={16} />
              Open bills hub
            </Link>
          </div>

          <div className="bill-shortcuts">
            {billServices.map((service) => {
              const ServiceIcon = service.icon;

              return (
                <Link className="bill-card home-bill-card" href={`/bills#${service.id}`} key={service.id}>
                  <span className="bill-icon" aria-hidden="true">
                    <ServiceIcon width={20} height={20} />
                  </span>
                  <span className="bill-copy">
                    <strong>{service.title}</strong>
                    <span>{service.description}</span>
                  </span>
                  <span className="bill-status">Planned</span>
                </Link>
              );
            })}
          </div>

          <p className="section-note">
            No utility payment provider is connected yet. Services are marked Planned and no
            transaction can be completed until the backend integration is live.
          </p>
        </div>
      </section>

      <section
        className="home-section home-trust"
        id="payments-protection"
        aria-labelledby="trust-title"
      >
        <div className="section-inner trust-panel">
          <div className="trust-head">
            <p className="eyebrow">PAYMENTS &amp; PROTECTION</p>
            <h2 id="trust-title">Built for safer property decisions.</h2>
            <p>
              TrueStay keeps payment status and verification records tied to the platform. Identity
              checks and property authorization checks stay separate.
            </p>
          </div>

          <div className="trust-grid">
            {trustPoints.map((point) => {
              const PointIcon = point.icon;

              return (
                <div className="trust-point" key={point.title}>
                  <span aria-hidden="true">
                    <PointIcon width={18} height={18} />
                  </span>
                  <div>
                    <strong>{point.title}</strong>
                    <p>{point.copy}</p>
                  </div>
                </div>
              );
            })}
          </div>

          <Link className="btn btn-secondary btn-sm" href="/bills">
            View payment services
            <ArrowRightIcon width={16} height={16} />
          </Link>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
