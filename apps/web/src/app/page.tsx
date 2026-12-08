"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { listPublishedProperties, type PublicProperty } from "@truestay/data-access";
import { PropertyCard } from "@/components/property-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  ArrowRightIcon,
  BoltIcon,
  BuildingIcon,
  CheckShieldIcon,
  CreditCardIcon,
  PhoneIcon,
  PlusIcon,
  ReceiptIcon,
  SearchIcon,
  ShieldIcon,
  TvIcon,
  WifiIcon,
} from "@/components/icons";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";

type FeedState = "loading" | "ready" | "empty" | "error" | "missing-config";
type PurposeFilter = "all" | "rent" | "sale";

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

const popularLocations = ["Lagos", "Abuja", "Port Harcourt", "Lekki", "Ikeja"];

const trustPoints = [
  { title: "Server-verified payments", copy: "A payment is never marked complete by the client.", icon: ShieldIcon },
  { title: "Traceable records", copy: "Amounts and references stay linked to each transaction.", icon: CreditCardIcon },
  { title: "Verification-first", copy: "Identity and property authorization are checked separately.", icon: CheckShieldIcon },
];

export default function Home() {
  const router = useRouter();
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [feedState, setFeedState] = useState<FeedState>("loading");
  const [search, setSearch] = useState("");
  const [purposeFilter, setPurposeFilter] = useState<PurposeFilter>("all");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const purpose = params.get("purpose");
    if (purpose === "rent" || purpose === "sale") setPurposeFilter(purpose);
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

  const visibleProperties = useMemo(() => {
    const term = search.trim().toLowerCase();

    return properties
      .filter((property) => {
        if (purposeFilter !== "all" && property.purpose !== purposeFilter) return false;
        if (!term) return true;

        return [property.title, property.city, property.area, property.state, property.description]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(term));
      })
      .slice(0, 3);
  }, [properties, purposeFilter, search]);

  const purposeTitle =
    purposeFilter === "rent"
      ? "Rentals for you"
      : purposeFilter === "sale"
        ? "Properties for sale"
        : "Latest properties";

  function applyPurpose(next: PurposeFilter) {
    setPurposeFilter(next);
    const params = new URLSearchParams(window.location.search);
    if (next === "all") {
      params.delete("purpose");
    } else {
      params.set("purpose", next);
    }
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    window.dispatchEvent(new Event("truestay:navigation"));
  }

  function handleSearchSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (search.trim()) params.set("q", search.trim());
    if (purposeFilter !== "all") params.set("purpose", purposeFilter);
    const query = params.toString();
    router.push(`/properties${query ? `?${query}` : ""}`);
  }

  const viewAllHref =
    purposeFilter === "all" ? "/properties" : `/properties?purpose=${purposeFilter}`;

  return (
    <main className="home">
      <SiteHeader />

      <section className="home-hero" id="home" aria-labelledby="hero-title">
        <div className="section-inner home-hero-grid">
          <div className="home-hero-copy">
            <p className="eyebrow">PROPERTY, SIMPLIFIED</p>
            <h1 id="hero-title">Find a home. Manage life around it.</h1>
            <p className="home-hero-lede">
              Rent or buy across Nigeria, connect with the people behind each property, and keep
              inspections, bills and payments in one place.
            </p>

            <form className="home-search" id="search-property" onSubmit={handleSearchSubmit}>
              <div className="home-search-field">
                <SearchIcon width={18} height={18} />
                <label className="sr-only" htmlFor="home-property-search">
                  Search city, area or property
                </label>
                <input
                  id="home-property-search"
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="City, area or property"
                />
              </div>

              <div className="home-search-purpose" role="group" aria-label="Choose rent or buy">
                {(["all", "rent", "sale"] as const).map((value) => (
                  <button
                    key={value}
                    type="button"
                    className={purposeFilter === value ? "active" : ""}
                    aria-pressed={purposeFilter === value}
                    onClick={() => applyPurpose(value)}
                  >
                    {value === "all" ? "All" : value === "rent" ? "Rent" : "Buy"}
                  </button>
                ))}
              </div>

              <button className="btn btn-primary home-search-submit" type="submit">
                <SearchIcon width={17} height={17} />
                Search
              </button>
            </form>

            <div className="home-hero-links">
              <Link href="/properties?purpose=rent">
                <BuildingIcon width={16} height={16} />
                Rent a home
              </Link>
              <Link href="/properties?purpose=sale">
                <BuildingIcon width={16} height={16} />
                Buy a property
              </Link>
              <Link href="/properties?view=featured">
                <CheckShieldIcon width={16} height={16} />
                Featured listings
              </Link>
            </div>
          </div>

          <aside className="home-hero-aside" aria-label="Popular property searches">
            <div className="home-hero-card">
              <p className="home-hero-card-title">Popular locations</p>
              <div className="home-location-list">
                {popularLocations.map((location) => (
                  <Link key={location} href={`/properties?q=${encodeURIComponent(location)}`}>
                    {location}
                    <ArrowRightIcon width={14} height={14} />
                  </Link>
                ))}
              </div>
            </div>

            <Link className="home-post-card" href="/signup">
              <span className="home-post-icon" aria-hidden="true">
                <PlusIcon width={20} height={20} />
              </span>
              <span>
                <strong>Post your property</strong>
                <span>List as a landlord or agent.</span>
              </span>
              <ArrowRightIcon width={18} height={18} />
            </Link>
          </aside>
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
            <Link className="btn btn-secondary" href="/bills">
              <ReceiptIcon width={17} height={17} />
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
            transaction can be completed from this page until the backend integration is live.
          </p>
        </div>
      </section>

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
                {purposeFilter === "rent"
                  ? "Homes and spaces currently listed for rent."
                  : purposeFilter === "sale"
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
                    className={purposeFilter === value ? "active" : ""}
                    aria-pressed={purposeFilter === value}
                    onClick={() => applyPurpose(value)}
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
              We couldn’t load properties right now. Please try again shortly.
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
        <div className="section-inner home-split">
          <div className="services-copy">
            <p className="eyebrow">HOME SERVICES</p>
            <h2 id="services-title">Trusted help for everyday home needs.</h2>
            <p>
              Connect with professional artisans for maintenance, repairs and improvements, then
              keep the service record in your TrueStay account.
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

          <aside className="home-trust-card" id="payments-protection" aria-labelledby="trust-title">
            <p className="eyebrow">PAYMENTS &amp; PROTECTION</p>
            <h2 id="trust-title">A safer way to handle property money.</h2>
            <div className="home-trust-list">
              {trustPoints.map((point) => {
                const PointIcon = point.icon;

                return (
                  <div className="home-trust-item" key={point.title}>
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
          </aside>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
