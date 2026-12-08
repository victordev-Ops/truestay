"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  createWebBrowserClient,
  listPublishedProperties,
  type PublicProperty,
} from "@truestay/data-access";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  AlertIcon,
  ArrowRightIcon,
  BoltIcon,
  BuildingIcon,
  ChartIcon,
  CheckShieldIcon,
  CreditCardIcon,
  GlobeIcon,
  LockIcon,
  MapPinIcon,
  MoreIcon,
  PhoneIcon,
  PlusIcon,
  ReceiptIcon,
  ScaleIcon,
  SearchIcon,
  ShieldIcon,
  TvIcon,
  WifiIcon,
} from "@/components/icons";

type FeedState = "loading" | "ready" | "empty" | "error" | "missing-config";
type PurposeFilter = "all" | "rent" | "sale";

function formatPrice(property: PublicProperty): string {
  const currency = (property.currency || "NGN").trim();
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(property.price_minor) / 100);
}

function AmbientVideo({
  src,
  poster,
  label,
  lazy = false,
}: {
  src: string;
  poster?: string;
  label: string;
  lazy?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [shouldLoad, setShouldLoad] = useState(!lazy);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (!lazy || shouldLoad) return;
    const node = containerRef.current;
    if (!node || typeof IntersectionObserver === "undefined") {
      setShouldLoad(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShouldLoad(true);
          observer.disconnect();
        }
      },
      { rootMargin: "240px 0px" },
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [lazy, shouldLoad]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !shouldLoad) return;

    if (reducedMotion) {
      video.pause();
      return;
    }

    void video.play().catch(() => {
      // Autoplay may be blocked; the poster remains visible without breaking the page.
    });
  }, [reducedMotion, shouldLoad]);

  return (
    <div className="ambient-video" ref={containerRef}>
      <video
        ref={videoRef}
        className="ambient-video-el"
        width={960}
        height={720}
        muted
        loop
        playsInline
        preload={lazy ? "none" : "metadata"}
        poster={poster}
        aria-label={label}
      >
        {shouldLoad && <source src={src} type="video/webm" />}
        Your browser does not support the video tag.
      </video>
    </div>
  );
}

const homeServices = [
  "Plumbing",
  "Electrical repairs",
  "Painting",
  "Cleaning",
  "Carpentry",
  "Installations",
];

const protectionCards = [
  {
    title: "Server-verified payments",
    description: "Payment status is confirmed by the backend, never by a client-side success screen.",
    icon: ShieldIcon,
  },
  {
    title: "Rent payment protection",
    description:
      "Eligible rent transactions are designed for provider-supported protection and reconciliation.",
    icon: LockIcon,
  },
  {
    title: "Inspection payment handling",
    description: "Inspection payments stay linked to the booking and its verification record.",
    icon: CreditCardIcon,
  },
  {
    title: "Transparent transaction records",
    description: "Amounts, references and status changes are recorded for support and reconciliation.",
    icon: ChartIcon,
  },
  {
    title: "Fraud-resistant property checks",
    description:
      "Identity verification and property authorization are separate checks, so verified ID never implies ownership.",
    icon: AlertIcon,
  },
  {
    title: "Disputes and verification",
    description: "Disputes, refunds and verification decisions are handled through an auditable review process.",
    icon: ScaleIcon,
  },
];

const billServices = [
  {
    title: "Airtime",
    description: "Top up mobile airtime",
    icon: PhoneIcon,
    id: "airtime",
  },
  {
    title: "Mobile data",
    description: "Buy data bundles",
    icon: WifiIcon,
    id: "mobile-data",
  },
  {
    title: "Electricity",
    description: "Pay electricity bills",
    icon: BoltIcon,
    id: "electricity",
  },
  {
    title: "Cable TV",
    description: "Renew TV subscriptions",
    icon: TvIcon,
    id: "cable-tv",
  },
  {
    title: "Internet",
    description: "Pay internet subscriptions",
    icon: GlobeIcon,
    id: "internet",
  },
  {
    title: "Other utilities",
    description: "More household services",
    icon: MoreIcon,
    id: "other",
  },
];

export default function Home() {
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [feedState, setFeedState] = useState<FeedState>("loading");
  const [search, setSearch] = useState("");
  const [purposeFilter, setPurposeFilter] = useState<PurposeFilter>("all");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const purpose = params.get("purpose");
    if (purpose === "rent" || purpose === "sale") {
      setPurposeFilter(purpose);
    }
  }, []);

  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

    if (!url || !publishableKey) {
      setFeedState("missing-config");
      return;
    }

    let active = true;
    const client = createWebBrowserClient({ url, publishableKey });

    listPublishedProperties(client, { limit: 24 })
      .then((rows) => {
        if (!active) return;
        setProperties(rows);
        setFeedState(rows.length ? "ready" : "empty");
      })
      .catch(() => {
        if (!active) return;
        setFeedState("error");
      });

    return () => {
      active = false;
    };
  }, []);

  const visibleProperties = useMemo(() => {
    const term = search.trim().toLowerCase();

    return properties.filter((property) => {
      if (purposeFilter !== "all" && property.purpose !== purposeFilter) return false;
      if (!term) return true;

      return [property.title, property.city, property.area, property.state, property.description]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term));
    });
  }, [properties, purposeFilter, search]);

  const purposeTitle =
    purposeFilter === "rent"
      ? "Rentals for you"
      : purposeFilter === "sale"
        ? "Properties for sale"
        : "Properties for you";

  function goToResults() {
    document.getElementById("available-properties")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    goToResults();
  }

  function applyPurpose(next: PurposeFilter) {
    setPurposeFilter(next);
    const params = new URLSearchParams(window.location.search);
    if (next === "all") {
      params.delete("purpose");
    } else {
      params.set("purpose", next);
    }
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`);
    window.dispatchEvent(new Event("truestay:navigation"));
    goToResults();
  }

  return (
    <main className="home">
      <SiteHeader />

      <section className="hero-section" id="home" aria-labelledby="hero-title">
        <div className="hero-inner">
          <div className="hero-media">
            <AmbientVideo
              src="/media/truestay-hero.webm"
              poster="/media/truestay-hero.avif"
              label="Animated introduction to finding and managing a home with TrueStay"
            />
          </div>

          <p className="eyebrow">PROPERTY, SIMPLIFIED</p>
          <h1 id="hero-title">Find a home. Manage life around it.</h1>
          <p className="hero-lede">
            Discover rentals and properties for sale across Nigeria, connect with the people behind
            them, and keep the details that matter in one place.
          </p>
          <div className="hero-actions">
            <a className="btn btn-primary" href="#search-property">
              <SearchIcon width={18} height={18} />
              Search properties
            </a>
            <Link className="btn btn-secondary" href="/signup">
              List your property
              <ArrowRightIcon width={18} height={18} />
            </Link>
          </div>
        </div>
      </section>

      <section className="quick-actions" id="search-property" aria-labelledby="quick-actions-title">
        <div className="section-inner">
          <div className="section-heading section-heading-center">
            <p className="eyebrow">START HERE</p>
            <h2 id="quick-actions-title">What would you like to do?</h2>
            <p>Search for a home or put your property in front of genuine tenants and buyers.</p>
          </div>

          <div className="action-grid">
            <div className="action-card action-card-search">
              <div className="action-card-top">
                <span className="action-icon" aria-hidden="true">
                  <SearchIcon width={22} height={22} />
                </span>
                <div>
                  <h3>Search Property</h3>
                  <p>Residential &amp; commercial listings across Nigeria.</p>
                </div>
              </div>

              <form className="action-search-form" onSubmit={handleSearchSubmit}>
                <label className="sr-only" htmlFor="home-property-search">
                  Search city, area or property
                </label>
                <input
                  id="home-property-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search city, area or property"
                />
                <button type="submit">
                  <SearchIcon width={17} height={17} />
                  Search
                </button>
              </form>

              <div className="action-quick-links" aria-label="Quick property filters">
                <button
                  type="button"
                  className={purposeFilter === "rent" ? "active" : ""}
                  onClick={() => applyPurpose("rent")}
                  aria-pressed={purposeFilter === "rent"}
                >
                  Rentals
                </button>
                <button
                  type="button"
                  className={purposeFilter === "sale" ? "active" : ""}
                  onClick={() => applyPurpose("sale")}
                  aria-pressed={purposeFilter === "sale"}
                >
                  For sale
                </button>
              </div>
            </div>

            <Link className="action-card action-card-post" href="/signup">
              <div className="action-card-top">
                <span className="action-icon" aria-hidden="true">
                  <PlusIcon width={22} height={22} />
                </span>
                <div>
                  <h3>Post Your Property</h3>
                  <p>Reach genuine tenants and buyers with a verified listing.</p>
                </div>
              </div>
              <span className="action-card-footer">
                List a property
                <ArrowRightIcon width={18} height={18} />
              </span>
            </Link>
          </div>

          <a className="action-browse" href="#available-properties">
            <span>
              <BuildingIcon width={20} height={20} />
              <span>
                <strong>Explore all properties</strong>
                <span>Browse available homes, rentals and commercial spaces.</span>
              </span>
            </span>
            <ArrowRightIcon width={20} height={20} />
          </a>
        </div>
      </section>

      <section className="services-section" id="home-services" aria-labelledby="services-title">
        <div className="section-inner services-layout">
          <div className="services-media">
            <AmbientVideo
              src="/media/truestay-home-services.webm"
              poster="/media/truestay-home-services-poster.webp"
              label="Animated overview of TrueStay home services, repairs and professional artisans"
              lazy
            />
          </div>

          <div className="services-copy">
            <p className="eyebrow">HOME SERVICES</p>
            <h2 id="services-title">Trusted help for every corner of your home.</h2>
            <p className="section-lede">
              From a leaking tap to a fresh coat of paint, connect with professional artisans for
              household maintenance, repairs and improvements.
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
                <ArrowRightIcon width={18} height={18} />
              </Link>
              <Link className="btn btn-text" href="/signup">
                Join as an artisan
              </Link>
            </div>
            <p className="section-note">
              The artisan marketplace is being connected. Service requests and artisan payouts are not
              live yet.
            </p>
          </div>
        </div>
      </section>

      <section className="trust-section" id="payments-protection" aria-labelledby="trust-title">
        <div className="section-inner">
          <div className="section-heading">
            <p className="eyebrow">PAYMENTS &amp; PROTECTION</p>
            <h2 id="trust-title">A safer way to handle property money.</h2>
            <p>
              TrueStay is built around verification-first payments, clear transaction records and
              accountable property checks.
            </p>
          </div>

          <div className="trust-grid">
            {protectionCards.map((card) => {
              const CardIcon = card.icon;
              return (
                <article className="trust-card" key={card.title}>
                  <span className="trust-icon" aria-hidden="true">
                    <CardIcon width={21} height={21} />
                  </span>
                  <h3>{card.title}</h3>
                  <p>{card.description}</p>
                </article>
              );
            })}
          </div>

          <p className="section-note trust-note">
            Payment-provider integrations are not enabled in this environment yet. TrueStay does not
            treat a payment as complete until it is verified server-side.
          </p>
        </div>
      </section>

      <section className="bills-section" id="bills" aria-labelledby="bills-title">
        <div className="section-inner">
          <div className="section-heading-row">
            <div className="section-heading">
              <p className="eyebrow">BILLS &amp; UTILITY PAYMENTS</p>
              <h2 id="bills-title">Pay home bills without leaving TrueStay.</h2>
              <p>
                Airtime, data, electricity, TV and internet payments will sit alongside the rest of
                your property activity.
              </p>
            </div>
            <Link className="btn btn-primary bills-cta" href="/bills">
              <ReceiptIcon width={18} height={18} />
              Open bills hub
            </Link>
          </div>

          <div className="bills-grid">
            {billServices.map((service) => {
              const ServiceIcon = service.icon;
              return (
                <Link className="bill-card" href={`/bills#${service.id}`} key={service.id}>
                  <span className="bill-icon" aria-hidden="true">
                    <ServiceIcon width={21} height={21} />
                  </span>
                  <span className="bill-copy">
                    <strong>{service.title}</strong>
                    <span>{service.description}</span>
                  </span>
                  <ArrowRightIcon className="bill-arrow" width={17} height={17} />
                </Link>
              );
            })}
          </div>

          <p className="section-note">
            Utility payments are planned. No bills payment provider is connected yet, so no
            transaction can be completed from this page.
          </p>
        </div>
      </section>

      <section className="listing-section" id="available-properties" aria-live="polite">
        <div className="listing-heading">
          <div>
            <p className="eyebrow">AVAILABLE ON TRUESTAY</p>
            <h2>{purposeTitle}</h2>
            <p className="listing-subtitle">
              {purposeFilter === "rent"
                ? "Homes and spaces currently listed for rent."
                : purposeFilter === "sale"
                  ? "Homes and spaces currently listed for sale."
                  : "Explore published properties from across Nigeria."}
            </p>
          </div>

          <div className="listing-tools">
            <span className="listing-count">{visibleProperties.length} shown</span>
            <div className="filter-chips" role="group" aria-label="Filter properties by purpose">
              {(["all", "sale", "rent"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={purposeFilter === value ? "active" : ""}
                  aria-pressed={purposeFilter === value}
                  onClick={() => applyPurpose(value)}
                >
                  {value === "all" ? "All" : value === "sale" ? "Buy" : "Rent"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {feedState === "loading" && <p className="feed-message">Loading properties…</p>}
        {feedState === "missing-config" && (
          <p className="feed-message">Property listings will appear here once the app is connected.</p>
        )}
        {feedState === "error" && (
          <p className="feed-message feed-error">Could not load properties right now. Please try again.</p>
        )}
        {feedState === "empty" && (
          <p className="feed-message">
            No published properties are available yet. New approved listings will appear here.
          </p>
        )}
        {feedState === "ready" && visibleProperties.length === 0 && (
          <p className="feed-message">
            No listings match {search.trim() ? `“${search.trim()}”` : "this filter"}. Try another
            location, keyword or property type.
          </p>
        )}

        <div className="property-grid">
          {visibleProperties.map((property) => (
            <article className="property-card" key={property.id}>
              <div className="property-placeholder" aria-hidden="true">
                <span className="property-purpose">
                  {property.purpose === "rent" ? "For rent" : "For sale"}
                </span>
                <span className="property-type">{property.property_type.replaceAll("_", " ")}</span>
              </div>
              <div className="property-card-content">
                <p className="property-location">
                  <MapPinIcon width={14} height={14} />
                  {[property.area, property.city, property.state].filter(Boolean).join(", ") ||
                    "Location available on request"}
                </p>
                <h3>{property.title}</h3>
                <p className="property-description">
                  {property.description || "Property details available on TrueStay."}
                </p>
                <p className="property-price">
                  {formatPrice(property)}
                  <span>{property.purpose === "rent" ? " / rent" : " / sale"}</span>
                </p>
                <p className="property-meta">
                  {property.bedrooms ?? "—"} beds · {property.bathrooms ?? "—"} baths ·{" "}
                  {property.property_type.replaceAll("_", " ")}
                </p>
                <span className="verification-label">
                  <CheckShieldIcon width={14} height={14} />
                  {property.authorization_status === "verified"
                    ? "Authorization verified"
                    : "Authorization not verified"}
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
