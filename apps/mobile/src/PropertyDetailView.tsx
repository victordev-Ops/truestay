import { useEffect, useState } from "react";
import {
  getPublishedPropertyBySlug,
  listPublishedPropertyAmenities,
  listPublishedPropertyFees,
  listPublishedPropertyMedia,
  type PublicProperty,
  type PublicPropertyAmenity,
  type PublicPropertyFee,
  type PublicPropertyMediaItem,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import {
  ArrowRightIcon,
  CheckShieldIcon,
  MapPinIcon,
  PlusIcon,
  ShieldIcon,
} from "./icons";
import { formatPropertyPrice } from "./PropertyCards";
import { InspectionWorkflowPanel } from "./InspectionWorkflowPanel";
import type { NavigationHandler } from "./discovery-feed";
import { publishedPropertyFeeBreakdown, propertyFeeFrequencyLabel, propertyFeeLabel } from "@truestay/types";

type DetailState = "loading" | "ready" | "not-found" | "error";

function money(minor: number, currency: string) {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 0 }).format(minor / 100);
}
function PropertyFeeSummary({ property, fees }: { property: PublicProperty; fees: PublicPropertyFee[] }) {
  const currency = property.currency || "NGN";
  const breakdown = publishedPropertyFeeBreakdown(Number(property.price_minor || 0), fees);
  const base = breakdown.basePriceMinor;
  return (
    <section className="detail-fee-summary" aria-label="Full property cost breakdown">
      <h2>Price &amp; additional fees</h2>
      <div className="detail-fee-row"><span>{property.purpose === "rent" ? "Advertised rent" : "Property price"}</span><strong>{money(base, currency)}</strong></div>
      {property.maintenance_fee_minor !== null && Number(property.maintenance_fee_minor) > 0 && (
        <div className="detail-fee-row"><span>Maintenance (recurring)</span><strong>{money(Number(property.maintenance_fee_minor), currency)}</strong></div>
      )}
      {breakdown.lines.map(({ fee, amountMinor }) => (
        <div className="detail-fee-row" key={fee.id}>
          <span>{propertyFeeLabel(fee)} <small>{propertyFeeFrequencyLabel(fee.frequency)}{fee.amount_basis === "percentage" ? ` · ${Number(fee.percentage_basis_points || 0) / 100}% of price` : ""}</small></span>
          <strong>{money(amountMinor, currency)}</strong>
        </div>
      ))}
      <div className="detail-fee-total"><span>Initial package total <small>Advertised price + one-time fees</small></span><strong>{breakdown.isSafe ? money(breakdown.initialPackageTotalMinor, currency) : "Total unavailable"}</strong></div>
      {breakdown.recurringLines.length > 0 && <p className="detail-fee-note">Recurring fees are shown separately and are not added to the one-time package total.</p>}
      {fees.length === 0 && <p className="detail-fee-note">No additional fees have been declared for this listing.</p>}
    </section>
  );
}

export function PropertyDetailView({
  client,
  slug,
  onNavigate,
  onPostProperty,
}: {
  client: TrueStaySupabaseClient | null;
  slug: string;
  onNavigate: NavigationHandler;
  onPostProperty: () => void;
}) {
  const [state, setState] = useState<DetailState>("loading");
  const [reloadKey, setReloadKey] = useState(0);
  const [property, setProperty] = useState<PublicProperty | null>(null);
  const [media, setMedia] = useState<PublicPropertyMediaItem[]>([]);
  const [amenities, setAmenities] = useState<PublicPropertyAmenity[]>([]);
  const [fees, setFees] = useState<PublicPropertyFee[]>([]);
  const [listingMediaError, setListingMediaError] = useState("");

  useEffect(() => {
    if (!client) {
      setState("not-found");
      return;
    }

    let active = true;
    setState("loading");
    setProperty(null);
    setMedia([]);
    setAmenities([]);
    setFees([]);
    setListingMediaError("");

    getPublishedPropertyBySlug(client, slug)
      .then(async (row) => {
        if (!active) return;
        if (!row) {
          setState("not-found");
          return;
        }
        setProperty(row);
        setState("ready");

        try {
          const [mediaResult, amenitiesResult, feesResult] = await Promise.allSettled([
            listPublishedPropertyMedia(client, [row.id]),
            listPublishedPropertyAmenities(client, row.id),
            listPublishedPropertyFees(client, row.id),
          ]);
          if (!active) return;
          if (amenitiesResult.status === "fulfilled") setAmenities(amenitiesResult.value);
          if (feesResult.status === "fulfilled") setFees(feesResult.value);
          if (mediaResult.status === "fulfilled") setMedia(mediaResult.value);
          else throw mediaResult.reason;
          if (amenitiesResult.status === "rejected" || feesResult.status === "rejected") {
            setListingMediaError("Some listing features or fee details could not be loaded.");
          }
        } catch (error) {
          console.error("Failed to load published property media and amenities", error);
          if (active) {
            setListingMediaError("Some property photos or features could not be loaded.");
          }
        }
      })
      .catch((error) => {
        console.error("Failed to load published property", error);
        if (active) setState("error");
      });

    return () => {
      active = false;
    };
  }, [client, slug, reloadKey]);

  if (state === "loading") {
    return (
      <section className="property-detail-hero">
        <div className="section-inner">
          <p className="feed-message" aria-live="polite">
            Loading property…
          </p>
        </div>
      </section>
    );
  }

  if (state === "error") {
    return (
      <section className="property-detail-hero">
        <div className="section-inner">
          <p className="feed-message feed-error" role="alert">
            We couldn’t load this property right now. Please try again.
          </p>
          <div className="section-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setReloadKey((value) => value + 1)}
            >
              Try again
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate({ view: "properties" })}
            >
              Browse properties
            </button>
          </div>
        </div>
      </section>
    );
  }

  if (state === "not-found" || !property) {
    return (
      <section className="property-detail-hero">
        <div className="section-inner">
          <h1>Property not found</h1>
          <p className="feed-message" style={{ marginTop: 12 }}>
            This property is not available or may have been removed from public search.
          </p>
          <div className="section-actions">
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => onNavigate({ view: "properties" })}
            >
              Browse properties
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate({ view: "home" })}
            >
              Back to TrueStay home
            </button>
          </div>
        </div>
      </section>
    );
  }

  const location =
    [property.area, property.city, property.state].filter(Boolean).join(", ") ||
    "Location available on request";

  return (
    <section className="property-detail-hero">
      <div className="section-inner">
        <button
          type="button"
          className="detail-back"
          onClick={() => onNavigate({ view: "properties" })}
        >
          <ArrowRightIcon width={15} height={15} />
          Back to all properties
        </button>

        <div className="detail-layout">
          <article>
            <div className={`detail-media ${media.length ? "has-image" : ""}`}>
              {media[0] && (media[0].mediaType === "video" ? (
                <video className="detail-cover-image" src={media[0].url} controls playsInline preload="metadata" aria-label={`${property.title} video`} />
              ) : (
                <img className="detail-cover-image" src={media[0].url} alt={media[0].altText || property.title} />
              ))}
              <span>{property.purpose === "rent" ? "For rent" : "For sale"}</span>
              <strong>{property.property_type.replaceAll("_", " ")}</strong>
            </div>
            {media.length > 1 && (
              <div className="detail-media-gallery" aria-label="All property photos and videos">
                {media.slice(1).map((item) => item.mediaType === "video" ? (
                  <video key={item.position} src={item.url} controls playsInline preload="metadata" aria-label={`${property.title} video ${item.position + 1}`} />
                ) : (
                  <img key={item.position} src={item.url} alt={item.altText || `${property.title} photo ${item.position + 1}`} loading="lazy" />
                ))}
              </div>
            )}

            <p className="property-location">
              <MapPinIcon width={15} height={15} />
              {location}
            </p>
            <h1>{property.title}</h1>
            <p className="detail-price">
              {formatPropertyPrice(property)}
              <span>{property.purpose === "rent" ? " / rent" : " / sale"}</span>
            </p>
            <PropertyFeeSummary property={property} fees={fees} />
            <InspectionWorkflowPanel client={client} propertyId={property.id} propertyTitle={property.title} />

            <div className="detail-facts">
              <div>
                <span>Bedrooms</span>
                <strong>{property.bedrooms ?? "—"}</strong>
              </div>
              <div>
                <span>Bathrooms</span>
                <strong>{property.bathrooms ?? "—"}</strong>
              </div>
              <div>
                <span>Toilets</span>
                <strong>{property.toilets ?? "—"}</strong>
              </div>
              <div>
                <span>Type</span>
                <strong>{property.property_type.replaceAll("_", " ")}</strong>
              </div>
            </div>

            <div className="detail-description">
              <h2>About this property</h2>
              <p>{property.description}</p>
            </div>
            {amenities.length > 0 && (
              <div className="detail-amenities">
                <h2>Utilities &amp; amenities</h2>
                <ul>
                  {amenities.map((amenity) => (
                    <li key={amenity.amenity_id}>{amenity.name}</li>
                  ))}
                </ul>
              </div>
            )}
            {listingMediaError && (
              <p className="feed-message feed-error" role="status">
                {listingMediaError}
              </p>
            )}
          </article>

          <aside className="detail-side">
            <div className="detail-status">
              <span aria-hidden="true">
                <CheckShieldIcon width={20} height={20} />
              </span>
              <div>
                <strong>
                  {property.authorization_status === "verified"
                    ? "Property authorization verified"
                    : "Property authorization not verified"}
                </strong>
                <p>
                  Identity verification and property authorization are reviewed separately.
                </p>
              </div>
            </div>

            <div className="detail-private">
              <span aria-hidden="true">
                <ShieldIcon width={20} height={20} />
              </span>
              <div>
                <strong>Private details stay protected</strong>
                <p>
                  The exact address and contact details are not exposed publicly. The unlock
                  flow is not live in this environment yet.
                </p>
              </div>
            </div>

            <button type="button" className="btn btn-primary" onClick={onPostProperty}>
              <PlusIcon width={16} height={16} />
              Post a property like this
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => onNavigate({ view: "properties" })}
            >
              Browse more properties
              <ArrowRightIcon width={16} height={16} />
            </button>
          </aside>
        </div>
      </div>
    </section>
  );
}
