import { useEffect, useMemo, useState } from "react";
import {
  describeWorkspaceError,
  listManagedPropertyMedia,
  updateManagedPropertyStatus,
  type ManagedPropertyItem,
  type ManagedPropertyMedia,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import { ArrowRightIcon, MapPinIcon, PlusIcon } from "./icons";
import { AgentCRM } from "./AgentCRM";
import { InspectionActivityWorkspace } from "./InspectionActivityWorkspace";
import type { NavigationHandler } from "./discovery-feed";

type ListingTab = "all" | "published" | "draft" | "inactive";

function formatMinorPrice(amountMinor: number, currency: string): string {
  const code = (currency || "NGN").trim() || "NGN";
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: code,
      maximumFractionDigits: 0,
    }).format(amountMinor / 100);
  } catch {
    return `${code} ${(amountMinor / 100).toLocaleString("en-NG")}`;
  }
}

function propertyTabForStatus(status: ManagedPropertyItem["status"]): Exclude<ListingTab, "all"> {
  if (status === "published") return "published";
  if (status === "draft" || status === "pending_review") return "draft";
  return "inactive";
}

export function AgentWorkspace({
  client,
  userId,
  properties,
  onNavigate,
  workspaceRole,
}: {
  client: TrueStaySupabaseClient;
  userId: string;
  properties: ManagedPropertyItem[];
  onNavigate: NavigationHandler;
  workspaceRole: "agent" | "landlord";
}) {
  const [listings, setListings] = useState<ManagedPropertyItem[]>(properties);
  const [mediaByProperty, setMediaByProperty] = useState<Record<string, ManagedPropertyMedia[]>>({});
  const [mediaError, setMediaError] = useState("");
  const [listingTab, setListingTab] = useState<ListingTab>("all");
  const [busyPropertyId, setBusyPropertyId] = useState<string | null>(null);
  const [listingError, setListingError] = useState("");
  const [listingNotice, setListingNotice] = useState("");

  useEffect(() => {
    setListings(properties);
  }, [properties]);

  const propertyIdsKey = useMemo(
    () => listings.map((property) => property.id).join(","),
    [listings],
  );

  useEffect(() => {
    if (!propertyIdsKey) {
      setMediaByProperty({});
      return;
    }
    let active = true;
    const ids = propertyIdsKey.split(",").filter(Boolean);
    void listManagedPropertyMedia(client, ids)
      .then((media) => {
        if (!active) return;
        const grouped: Record<string, ManagedPropertyMedia[]> = {};
        for (const item of media) {
          const current = grouped[item.property_id] ?? [];
          current.push(item);
          grouped[item.property_id] = current;
        }
        setMediaByProperty(grouped);
        setMediaError("");
      })
      .catch((error: unknown) => {
        if (active) {
          console.error("Failed to load managed property media", error);
          setMediaError("Listing media could not be loaded right now.");
        }
      });
    return () => {
      active = false;
    };
  }, [client, propertyIdsKey]);

  const listingCounts = useMemo(
    () => ({
      all: listings.length,
      published: listings.filter((item) => propertyTabForStatus(item.status) === "published").length,
      draft: listings.filter((item) => propertyTabForStatus(item.status) === "draft").length,
      inactive: listings.filter((item) => propertyTabForStatus(item.status) === "inactive").length,
    }),
    [listings],
  );

  const visibleListings = useMemo(() => {
    if (listingTab === "all") return listings;
    return listings.filter((item) => propertyTabForStatus(item.status) === listingTab);
  }, [listingTab, listings]);

  async function handleListingStatusChange(
    property: ManagedPropertyItem,
    status: "published" | "archived",
  ) {
    if (busyPropertyId) return;
    setBusyPropertyId(property.id);
    setListingError("");
    setListingNotice("");
    try {
      const updated = await updateManagedPropertyStatus(client, property.id, status);
      setListings((current) =>
        current.map((item) =>
          item.id === property.id
            ? { ...item, status: updated.status as ManagedPropertyItem["status"] }
            : item,
        ),
      );
      setListingNotice(
        status === "archived"
          ? `“${property.title}” was archived.`
          : `“${property.title}” is published.`,
      );
    } catch (error: unknown) {
      setListingError(
        describeWorkspaceError(error, "We couldn’t update this listing. Please try again."),
      );
    } finally {
      setBusyPropertyId(null);
    }
  }

  return (
    <>
      {workspaceRole === "agent" && <AgentCRM client={client} userId={userId} properties={listings} />}

      <section className="ws-section" id="agent-listings" aria-labelledby="agent-listings-title">
        <div className="ws-section-head">
          <div>
            <p className="eyebrow">ACTIVE LISTINGS</p>
            <h2 id="agent-listings-title">Your listings</h2>
            <p>Only properties you created, own or are authorized to represent appear here.</p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => onNavigate({ view: "listing" })}
          >
            <PlusIcon width={15} height={15} />
            New listing
          </button>
        </div>

        <div className="sd-tabs" role="tablist" aria-label="Listing status filter">
          {(["all", "published", "draft", "inactive"] as const).map((tab) => {
            const label =
              tab === "all"
                ? "All"
                : tab === "published"
                  ? "Published"
                  : tab === "draft"
                    ? "Draft / review"
                    : "Inactive";
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={listingTab === tab}
                className="sd-tab"
                onClick={() => setListingTab(tab)}
              >
                {label}
                <span className="sd-tab-count">{listingCounts[tab]}</span>
              </button>
            );
          })}
        </div>

        {listingError && (
          <p className="ws-banner ws-banner-error" role="alert">
            {listingError}
          </p>
        )}
        {listingNotice && (
          <p className="ws-banner ws-banner-success" role="status">
            {listingNotice}
          </p>
        )}
        {mediaError && (
          <p className="ws-banner ws-banner-info" role="status">
            {mediaError}
          </p>
        )}

        {visibleListings.length > 0 ? (
          <div className="ws-prop-grid">
            {visibleListings.map((property) => {
              const media = mediaByProperty[property.id] ?? [];
              const cover = media.find((item) => item.url) ?? null;
              const busy = busyPropertyId === property.id;
              return (
                <article className="ws-prop-card agent-listing-card" key={property.id}>
                  <div className="agent-listing-media">
                    {cover?.url ? (
                      <img src={cover.url} alt={property.title} />
                    ) : (
                      <span aria-hidden="true">{property.property_type.replaceAll("_", " ")}</span>
                    )}
                    {media.length > 0 && (
                      <span className="agent-listing-media-count">
                        {media.length} {media.length === 1 ? "media item" : "media items"}
                      </span>
                    )}
                  </div>
                  <div className="ws-prop-head">
                    <span
                      className={
                        property.status === "published"
                          ? "ws-pill ws-pill-live"
                          : property.status === "draft" || property.status === "pending_review"
                            ? "ws-pill ws-pill-muted"
                            : "ws-pill ws-pill-warn"
                      }
                    >
                      {property.status.replaceAll("_", " ")}
                    </span>
                    <span className="ws-prop-rel">{property.relationship}</span>
                  </div>
                  <p className="ws-prop-loc">
                    <MapPinIcon width={13} height={13} />
                    {[property.area, property.city, property.state].filter(Boolean).join(", ") ||
                      "Location not specified"}
                  </p>
                  <h3>{property.title}</h3>
                  <p className="ws-prop-price">
                    {formatMinorPrice(Number(property.price_minor), property.currency)}
                    <span> / {property.purpose === "rent" ? "rent" : "sale"}</span>
                  </p>
                  <p className="ws-prop-meta">
                    {property.property_type.replaceAll("_", " ")}
                    {property.bedrooms !== null ? ` · ${property.bedrooms} bed` : ""}
                    {property.bathrooms !== null ? ` · ${property.bathrooms} bath` : ""}
                  </p>
                  <div className="agent-card-actions">
                    {property.status === "published" && (
                      <>
                        <button
                          type="button"
                          className="ws-cap-link"
                          onClick={() => onNavigate({ view: "property", slug: property.slug })}
                        >
                          View live property
                          <ArrowRightIcon width={14} height={14} />
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          disabled={busy || busyPropertyId !== null}
                          onClick={() => void handleListingStatusChange(property, "archived")}
                        >
                          {busy ? "Archiving…" : "Archive"}
                        </button>
                      </>
                    )}
                    {property.status === "draft" && (
                      <span className="ws-prop-rel">Private draft · not visible to the public</span>
                    )}
                    {property.status === "archived" && (
                      <span className="ws-prop-rel">Archived listing</span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="sd-empty">
            <strong>{listingTab === "all" ? "No listings yet" : `No ${listingTab} listings`}</strong>
            <p>Start a listing for a landlord with or without a TrueStay account.</p>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => onNavigate({ view: "listing" })}
            >
              Start a listing
              <ArrowRightIcon width={15} height={15} />
            </button>
          </div>
        )}
      </section>
      {workspaceRole !== "agent" && (
        <InspectionActivityWorkspace client={client} userId={userId} />
      )}
    </>
  );
}
