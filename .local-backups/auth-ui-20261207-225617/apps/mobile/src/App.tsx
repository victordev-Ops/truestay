/// <reference types="vite/client" />

import { useEffect, useMemo, useState } from "react";
import {
  createMobileClient,
  listPublishedProperties,
  type PublicProperty,
} from "@truestay/data-access";

type FeedState = "loading" | "ready" | "empty" | "error" | "missing-config";

function formatPrice(property: PublicProperty): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: (property.currency || "NGN").trim(),
    maximumFractionDigits: 0,
  }).format(Number(property.price_minor) / 100);
}

export default function App() {
  const [properties, setProperties] = useState<PublicProperty[]>([]);
  const [feedState, setFeedState] = useState<FeedState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const url = import.meta.env.VITE_SUPABASE_URL;
    const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

    if (!url || !publishableKey) {
      setFeedState("missing-config");
      return;
    }

    let active = true;
    const client = createMobileClient({ url, publishableKey });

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
    <main className="mobile-home">
      <header>
        <a className="mobile-logo" href="/">TrueStay</a>
        <span className="mobile-status">Property marketplace</span>
      </header>

      <section className="mobile-hero">
        <p className="eyebrow">FIND YOUR NEXT HOME</p>
        <h1>A better way to find where you belong.</h1>
        <p>Discover available properties across TrueStay.</p>
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search city or neighbourhood"
          aria-label="Search location"
        />
      </section>

      <section className="mobile-listings" aria-live="polite">
        <h2>Available properties</h2>
        {feedState === "loading" && <p className="mobile-feed-message">Connecting to TrueStay…</p>}
        {feedState === "missing-config" && <p className="mobile-feed-message">Add the Supabase URL and publishable key to <code>apps/mobile/.env.local</code>.</p>}
        {feedState === "error" && <p className="mobile-feed-message mobile-feed-error">Could not load properties: {errorMessage}</p>}
        {feedState === "empty" && <p className="mobile-feed-message">No published properties are available yet.</p>}
        {feedState === "ready" && visibleProperties.length === 0 && <p className="mobile-feed-message">No listings match your search.</p>}

        <div className="mobile-property-list">
          {visibleProperties.map((property) => (
            <article className="mobile-property-card" key={property.id}>
              <div className="mobile-property-placeholder">TrueStay</div>
              <div className="mobile-property-content">
                <p className="mobile-property-location">{[property.area, property.city, property.state].filter(Boolean).join(", ")}</p>
                <h3>{property.title}</h3>
                <p className="mobile-property-description">{property.description}</p>
                <strong>{formatPrice(property)}{property.purpose === "rent" ? " / rent" : " / sale"}</strong>
                <p className="mobile-property-meta">{property.bedrooms ?? "—"} beds · {property.bathrooms ?? "—"} baths · {property.property_type.replaceAll("_", " ")}</p>
                <span>{property.authorization_status === "verified" ? "Authorization verified" : "Authorization not verified"}</span>
              </div>
            </article>
          ))}
        </div>
      </section>
    </main>
  );
}
