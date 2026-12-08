"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  createWebBrowserClient,
  listPublishedProperties,
  type PublicProperty,
} from "@truestay/data-access";

type FeedState = "loading" | "ready" | "empty" | "error" | "missing-config";

function formatPrice(property: PublicProperty): string {
  const currency = (property.currency || "NGN").trim();
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(property.price_minor) / 100);
}

function HeroAnimation() {
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      const video = videoRef.current;
      if (!video) return;
      if (media.matches) {
        video.pause();
        video.removeAttribute("autoplay");
      } else {
        void video.play().catch(() => {});
      }
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  return (
    <section className="home-intro" aria-label="TrueStay introduction">
      <div className="home-intro-media">
        <video
          ref={videoRef}
          className="home-intro-video"
          autoPlay
          muted
          loop
          playsInline
          preload="metadata"
          poster="/media/truestay-hero.avif"
          aria-label="TrueStay home animation"
        >
          <source src="/media/truestay-hero.webm" type="video/webm" />
        </video>
      </div>
    </section>
  );
}

type ServiceItem = { name: string; icon: string };

const services: ServiceItem[] = [
  { name: "Plumbing", icon: "🔧" },
  { name: "Electrical repairs", icon: "⚡" },
  { name: "Painting", icon: "🎨" },
  { name: "Cleaning", icon: "🧹" },
  { name: "Carpentry", icon: "🪚" },
];

function ServicePill({ item }: { item: ServiceItem }) {
  return (
    <div className="service-pill">
      <span className="service-pill-icon" aria-hidden="true">{item.icon}</span>
      <span className="service-pill-name">{item.name}</span>
    </div>
  );
}

export default function Home() {
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [feedState, setFeedState] = useState<FeedState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [search, setSearch] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);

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
      .catch((error: unknown) => {
        if (!active) return;
        setErrorMessage(error instanceof Error ? error.message : String(error));
        setFeedState("error");
      });

    return () => {
      active = false;
    };
  }, []);

  const visibleProperties = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return properties;
    return properties.filter((property) =>
      [property.title, property.city, property.area, property.state, property.description]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term)),
    );
  }, [properties, search]);

  function goToResults() {
    document.getElementById("available-properties")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <main className="home">
      <header className="header">
        <Link className="brand-link" href="/" aria-label="TrueStay home">
          <Image
            src="/brand/truestay-logo-dark.svg"
            alt="TrueStay"
            width={132}
            height={34}
            priority
            className="brand-logo"
          />
        </Link>

        <button
          type="button"
          className="menu-toggle"
          aria-label={menuOpen ? "Close menu" : "Open menu"}
          aria-expanded={menuOpen}
          aria-controls="main-nav"
          onClick={() => setMenuOpen((v) => !v)}
        >
          <span />
          <span />
          <span />
        </button>

        <nav id="main-nav" className={`header-nav ${menuOpen ? "open" : ""}`} aria-label="Main navigation">
          <a href="#search-property" onClick={() => setMenuOpen(false)}>Search</a>
          <a href="#home-services" onClick={() => setMenuOpen(false)}>Services</a>
          <a href="#available-properties" onClick={() => setMenuOpen(false)}>Explore</a>
          <Link href="/login" onClick={() => setMenuOpen(false)}>Sign in</Link>
          <Link className="home-signup" href="/signup" onClick={() => setMenuOpen(false)}>Create account</Link>
        </nav>
      </header>

      <HeroAnimation />

      <section className="home-discovery" aria-label="TrueStay services and discovery">
        <div className="home-discovery-inner">
          <p className="eyebrow home-section-eyebrow">EVERYTHING PROPERTY, IN ONE PLACE</p>
          <h1 className="home-hero-title">Find a home. Manage life around it.</h1>

          <div className="discover-grid-a" id="search-property">
            <div className="discover-card discover-card-search">
              <div className="discover-card-copy">
                <p className="discover-card-kicker">Buy &amp; Rent Effortlessly</p>
                <h2>Search Property</h2>
                <p className="discover-card-sub">Residential &amp; Commercial</p>
                <div className="discover-search">
                  <label className="sr-only" htmlFor="home-property-search">Search city, area or property</label>
                  <input
                    id="home-property-search"
                    type="search"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    onKeyDown={(event) => { if (event.key === "Enter") goToResults(); }}
                    placeholder="Search city, area or property"
                  />
                  <button type="button" onClick={goToResults}>Search</button>
                </div>
              </div>
              <div className="discover-card-art" aria-hidden="true">
                <svg viewBox="0 0 320 260" xmlns="http://www.w3.org/2000/svg" role="presentation">
                  <defs>
                    <linearGradient id="b1" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#fff" stopOpacity="0.28"/><stop offset="100%" stopColor="#fff" stopOpacity="0.06"/></linearGradient>
                  </defs>
                  <rect x="28" y="92" width="72" height="150" rx="4" fill="url(#b1)"/>
                  <rect x="44" y="110" width="12" height="14" rx="2" fill="#fff" fillOpacity="0.35"/>
                  <rect x="72" y="110" width="12" height="14" rx="2" fill="#fff" fillOpacity="0.35"/>
                  <rect x="44" y="136" width="12" height="14" rx="2" fill="#fff" fillOpacity="0.35"/>
                  <rect x="72" y="136" width="12" height="14" rx="2" fill="#fff" fillOpacity="0.35"/>
                  <rect x="44" y="162" width="12" height="14" rx="2" fill="#fff" fillOpacity="0.35"/>
                  <rect x="72" y="162" width="12" height="14" rx="2" fill="#fff" fillOpacity="0.35"/>
                  <rect x="54" y="196" width="20" height="46" rx="2" fill="#fff" fillOpacity="0.25"/>
                  <path d="M118 242V118l62-44 62 44v124z" fill="url(#b1)"/>
                  <path d="M108 124l72-52 72 52" fill="none" stroke="#fff" strokeOpacity="0.45" strokeWidth="5" strokeLinecap="round"/>
                  <rect x="152" y="142" width="22" height="22" rx="3" fill="#fff" fillOpacity="0.35"/>
                  <rect x="186" y="142" width="22" height="22" rx="3" fill="#fff" fillOpacity="0.35"/>
                  <rect x="166" y="188" width="28" height="54" rx="3" fill="#fff" fillOpacity="0.28"/>
                  <circle cx="258" cy="88" r="34" fill="#fff" fillOpacity="0.12"/>
                  <circle cx="258" cy="88" r="24" fill="none" stroke="#fff" strokeOpacity="0.35" strokeWidth="3"/>
                  <path d="M258 74v16l10 6" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="3" strokeLinecap="round"/>
                  <rect x="0" y="238" width="320" height="8" rx="2" fill="#fff" fillOpacity="0.18"/>
                </svg>
              </div>
            </div>

            <div className="discover-stack">
              <Link className="discover-card discover-card-post" href="/signup">
                <div className="discover-card-copy">
                  <p className="discover-card-kicker">For landlords &amp; agents</p>
                  <h2>Post Your Property</h2>
                  <p className="discover-card-sub">List your property and reach genuine tenants and buyers.</p>
                </div>
                <span className="discover-card-arrow" aria-hidden="true">→</span>
              </Link>

              <a className="discover-card discover-card-explore" href="#available-properties">
                <div className="discover-card-copy">
                  <p className="discover-card-kicker">Homes across Nigeria</p>
                  <h2>Explore Properties</h2>
                  <p className="discover-card-sub">Browse available homes, rentals and spaces ready for you.</p>
                </div>
                <span className="discover-card-arrow" aria-hidden="true">→</span>
              </a>
            </div>
          </div>

          <div className="discover-card discover-card-services" id="home-services">
            <div className="discover-services-head">
              <div>
                <p className="discover-card-kicker">Trusted property help</p>
                <h2>Home Services</h2>
                <p className="discover-card-sub">Find skilled artisans for everyday home needs.</p>
              </div>
              <span className="discover-services-note">On TrueStay</span>
            </div>
            <div className="discover-services-row" aria-label="Home service categories">
              {services.map((item) => (
                <ServicePill key={item.name} item={item} />
              ))}
            </div>
          </div>

          <div className="discover-grid-c">
            <div className="discover-card discover-card-interiors">
              <p className="discover-card-kicker">Make it yours</p>
              <h2>Interiors</h2>
              <p className="discover-card-sub">Plan home improvements and interior solutions that fit your space.</p>
              <div className="discover-card-visual" aria-hidden="true">
                <svg viewBox="0 0 120 90" xmlns="http://www.w3.org/2000/svg"><path d="M10 78V38l50-28 50 28v40" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="3"/><rect x="28" y="48" width="24" height="30" rx="2" fill="#fff" fillOpacity="0.2"/><rect x="68" y="48" width="24" height="18" rx="2" fill="#fff" fillOpacity="0.2"/><rect x="52" y="58" width="16" height="20" rx="2" fill="#fff" fillOpacity="0.25"/></svg>
              </div>
            </div>

            <div className="discover-card discover-card-bills">
              <p className="discover-card-kicker">Stay on track</p>
              <h2>Bills &amp; Utilities</h2>
              <p className="discover-card-sub">Keep rent, utility and household bills organised in one place.</p>
              <div className="discover-card-visual" aria-hidden="true">
                <svg viewBox="0 0 120 90" xmlns="http://www.w3.org/2000/svg"><rect x="28" y="12" width="52" height="68" rx="5" fill="#fff" fillOpacity="0.18" stroke="#fff" strokeOpacity="0.45" strokeWidth="2"/><path d="M40 30h28M40 42h28M40 54h16" stroke="#fff" strokeOpacity="0.6" strokeWidth="2.5" strokeLinecap="round"/><circle cx="78" cy="62" r="16" fill="#fff" fillOpacity="0.18" stroke="#fff" strokeOpacity="0.5" strokeWidth="2"/><path d="M78 55v8l5 3" stroke="#fff" strokeOpacity="0.75" strokeWidth="2.2" strokeLinecap="round"/></svg>
              </div>
            </div>
          </div>

          <div className="discover-card discover-card-payments" id="payments-protection">
            <div className="discover-payments-copy">
              <p className="discover-card-kicker">Safe &amp; transparent</p>
              <h2>Payments &amp; Protection</h2>
              <p className="discover-card-sub">
                TrueStay is being built for traceable property payments and safer interactions, with clear records for unlocks, bookings, and property activity.
              </p>
              <div className="discover-payments-points">
                <span>Traceable payment records</span>
                <span>Clear activity trail</span>
                <span>Safer property interactions</span>
              </div>
            </div>
            <div className="discover-payments-art" aria-hidden="true">
              <svg viewBox="0 0 180 140" xmlns="http://www.w3.org/2000/svg">
                <path d="M90 18l44 16v34c0 28-18 46-44 58-26-12-44-30-44-58V34z" fill="#fff" fillOpacity="0.16" stroke="#fff" strokeOpacity="0.5" strokeWidth="2.5"/>
                <path d="M74 72l12 12 24-28" fill="none" stroke="#fff" strokeOpacity="0.85" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </div>
          </div>
        </div>
      </section>

      <section className="listing-section" id="available-properties" aria-live="polite">
        <div className="listing-heading">
          <div>
            <p className="eyebrow">AVAILABLE ON TRUESTAY</p>
            <h2>Properties for you</h2>
          </div>
          <span className="listing-count">{visibleProperties.length} shown</span>
        </div>

        {feedState === "loading" && <p className="feed-message">Loading properties…</p>}
        {feedState === "missing-config" && (
          <p className="feed-message">Property listings will appear here once the app is connected.</p>
        )}
        {feedState === "error" && <p className="feed-message feed-error">Could not load properties right now. Please try again.</p>}
        {feedState === "empty" && <p className="feed-message">No published properties are available yet. New approved listings will appear here.</p>}
        {feedState === "ready" && visibleProperties.length === 0 && (
          <p className="feed-message">No listings match “{search.trim()}”. Try another location or keyword.</p>
        )}

        <div className="property-grid">
          {visibleProperties.map((property) => (
            <article className="property-card" key={property.id}>
              <div className="property-placeholder" aria-hidden="true">
                <span>{property.property_type.replaceAll("_", " ")}</span>
              </div>
              <div className="property-card-content">
                <p className="property-location">{[property.area, property.city, property.state].filter(Boolean).join(", ") || "Location available on request"}</p>
                <h3>{property.title}</h3>
                <p className="property-description">{property.description || "Property details available on TrueStay."}</p>
                <p className="property-price">{formatPrice(property)}{property.purpose === "rent" ? " / rent" : " / sale"}</p>
                <p className="property-meta">
                  {property.bedrooms ?? "—"} beds · {property.bathrooms ?? "—"} baths · {property.property_type.replaceAll("_", " ")}
                </p>
                <span className="verification-label">
                  {property.authorization_status === "verified" ? "Authorization verified" : "Authorization not verified"}
                </span>
              </div>
            </article>
          ))}
        </div>
      </section>

      <footer className="home-footer">
        <div className="home-footer-inner">
          <Image src="/brand/truestay-logo-light.svg" alt="TrueStay" width={120} height={32} className="home-footer-logo" />
          <p>Find homes, manage property life, and connect with trusted people.</p>
        </div>
      </footer>
    </main>
  );
}
