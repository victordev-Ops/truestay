"use client";

import { useEffect, useMemo, useState } from "react";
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

export default function Home() {
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [feedState, setFeedState] = useState<FeedState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [search, setSearch] = useState("");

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

  return (
    <main className="home">
      <header className="header">
        <a className="logo" href="/">TrueStay</a>
        <nav aria-label="Main navigation">
          <a href="#rent">Rent</a>
          <a href="#buy">Buy</a>
          <a href="#listings">Explore</a>
        </nav>
        <div className="home-auth-links"><a href="/login">Sign in</a><a className="home-signup" href="/signup">Create account</a></div>
      </header>

      <section className="hero">
        <p className="eyebrow">YOUR NEXT HOME STARTS HERE</p>
        <h1>Find a place you can call home.</h1>
        <p className="description">
          Discover properties and connect with agents, with property information
          served from the TrueStay database.
        </p>
        <div className="search">
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search city, area or property"
            aria-label="Search properties"
          />
          <button type="button" onClick={() => document.getElementById("listings")?.scrollIntoView({ behavior: "smooth" })}>
            View listings
          </button>
        </div>
      </section>

      <section className="listing-section" id="listings" aria-live="polite">
        <div className="listing-heading">
          <div>
            <p className="eyebrow">TRUEStay DISCOVERY</p>
            <h2>Available properties</h2>
          </div>
          <span className="listing-count">{visibleProperties.length} shown</span>
        </div>

        {feedState === "loading" && <p className="feed-message">Connecting to TrueStay…</p>}
        {feedState === "missing-config" && (
          <p className="feed-message">Supabase is not configured yet. Add the web URL and publishable key to <code>apps/web/.env.local</code>.</p>
        )}
        {feedState === "error" && <p className="feed-message feed-error">Could not load properties: {errorMessage}</p>}
        {feedState === "empty" && <p className="feed-message">No published properties are available yet. New approved listings will appear here.</p>}
        {feedState === "ready" && visibleProperties.length === 0 && (
          <p className="feed-message">No listings match that search. Try another location or keyword.</p>
        )}

        <div className="property-grid">
          {visibleProperties.map((property) => (
            <article className="property-card" key={property.id}>
              <div className="property-placeholder" aria-hidden="true">TrueStay</div>
              <div className="property-card-content">
                <p className="property-location">{[property.area, property.city, property.state].filter(Boolean).join(", ")}</p>
                <h3>{property.title}</h3>
                <p className="property-description">{property.description}</p>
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
    </main>
  );
}
