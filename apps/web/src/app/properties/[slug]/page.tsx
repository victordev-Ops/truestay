import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRightIcon,
  MapPinIcon,
  PlusIcon,
} from "@/components/icons";
import { SiteFooter } from "@/components/site-footer";
import { InspectionWorkflowPanel } from "@/components/inspection-workflow-panel";
import { SiteHeader } from "@/components/site-header";
import {
  getPublishedPropertyBySlug,
  listPublishedPropertyAmenities,
  listPublishedPropertyFees,
  listPublishedPropertyMedia,
  type PublicProperty,
  type PublicPropertyAmenity,
  type PublicPropertyFee,
  type PublicPropertyMediaItem,
} from "@truestay/data-access";
import { getSupabasePublicServerClient } from "@/lib/supabase-public-server";
import { publishedPropertyFeeBreakdown, propertyFeeFrequencyLabel, propertyFeeLabel } from "@truestay/types";

type DetailParams = { slug: string };

type PropertyLoadResult =
  | { status: "ok"; property: PublicProperty }
  | { status: "not_found" }
  | { status: "error"; message: string };

function safeSlug(slug: string): string {
  try {
    return decodeURIComponent(slug).trim();
  } catch {
    return slug.trim();
  }
}

function describeLoadError(error: unknown): string {
  if (error && typeof error === "object") {
    const code = "code" in error && typeof error.code === "string" ? error.code : "";
    const message =
      "message" in error && typeof error.message === "string" ? error.message : "";
    if (code === "42501" || message.toLowerCase().includes("permission denied")) {
      return "Property details are temporarily unavailable because public listing access is being repaired.";
    }
  }
  return "We couldn't load this property right now. Please try again in a moment.";
}

async function loadProperty(slug: string): Promise<PropertyLoadResult> {
  const cleaned = safeSlug(slug);
  if (!cleaned) return { status: "not_found" };
  const client = getSupabasePublicServerClient();
  if (!client) {
    return {
      status: "error",
      message: "Property services are not configured. Please try again later.",
    };
  }
  try {
    const property = await getPublishedPropertyBySlug(client, cleaned);
    return property ? { status: "ok", property } : { status: "not_found" };
  } catch (error) {
    console.error("Failed to load public property", {
      slug: cleaned,
      code:
        error && typeof error === "object" && "code" in error
          ? String(error.code)
          : undefined,
      message: error instanceof Error ? error.message : String(error),
    });
    return { status: "error", message: describeLoadError(error) };
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<DetailParams>;
}): Promise<Metadata> {
  try {
    const { slug } = await params;
    const result = await loadProperty(slug);
    if (result.status === "not_found") {
      return { title: "Property not found | TrueStay" };
    }
    if (result.status === "error") {
      return {
        title: "Property details | TrueStay",
        robots: { index: false, follow: false },
      };
    }
    const { property } = result;
    return {
      title: `${property.title} | TrueStay`,
      description: (property.description || "").slice(0, 160),
    };
  } catch (error) {
    console.error("Failed to generate property metadata", error);
    return { title: "Property details | TrueStay" };
  }
}

function safeMoney(minor: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: (currency || "NGN").trim() || "NGN",
      maximumFractionDigits: 0,
    }).format(Number.isFinite(minor) ? minor / 100 : 0);
  } catch {
    return `NGN ${(Number.isFinite(minor) ? minor / 100 : 0).toLocaleString("en-NG")}`;
  }
}

function formatPropertyType(value: string | null | undefined): string {
  return (value || "property").replaceAll("_", " ");
}

function formatLastUpdated(value: string | null | undefined): string {
  if (!value) return "Date unavailable";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  try {
    return new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(date);
  } catch {
    return value;
  }
}

function PropertyFeeSummary({ property, fees }: { property: PublicProperty; fees: PublicPropertyFee[] }) {
  const currency = property.currency || "NGN";
  const breakdown = publishedPropertyFeeBreakdown(Number(property.price_minor || 0), fees);
  const base = breakdown.basePriceMinor;
  return (
    <section className="detail-fee-summary" aria-label="Full property cost breakdown">
      <h2>Price &amp; additional fees</h2>
      <div className="detail-fee-row"><span>{property.purpose === "rent" ? "Advertised rent" : "Property price"}</span><strong>{safeMoney(base, currency)}</strong></div>
      {property.maintenance_fee_minor !== null && Number(property.maintenance_fee_minor) > 0 && (
        <div className="detail-fee-row"><span>Maintenance (recurring)</span><strong>{safeMoney(Number(property.maintenance_fee_minor), currency)}</strong></div>
      )}
      {breakdown.lines.map(({ fee, amountMinor }) => (
        <div className="detail-fee-row" key={fee.id}>
          <span>{propertyFeeLabel(fee)} <small>{propertyFeeFrequencyLabel(fee.frequency)}{fee.amount_basis === "percentage" ? ` · ${Number(fee.percentage_basis_points || 0) / 100}% of price` : ""}</small></span>
          <strong>{safeMoney(amountMinor, currency)}</strong>
        </div>
      ))}
      <div className="detail-fee-total"><span>Initial package total <small>Advertised price + one-time fees</small></span><strong>{breakdown.isSafe ? safeMoney(breakdown.initialPackageTotalMinor, currency) : "Total unavailable"}</strong></div>
      {breakdown.recurringLines.length > 0 && <p className="detail-fee-note">Recurring fees are listed separately above and are not added to the one-time package total.</p>}
      {fees.length === 0 && <p className="detail-fee-note">No additional fees have been declared for this listing.</p>}
    </section>
  );
}

export default async function PropertyDetailPage({
  params,
}: {
  params: Promise<DetailParams>;
}) {
  const { slug } = await params;
  const result = await loadProperty(slug);

  if (result.status === "not_found") {
    notFound();
  }

  if (result.status === "error") {
    return (
      <main className="home property-detail-page">
        <SiteHeader />
        <section className="property-detail-hero">
          <div className="section-inner">
            <Link className="detail-back" href="/properties">
              <ArrowRightIcon width={15} height={15} />
              Back to all properties
            </Link>
            <div className="sd-empty" role="alert">
              <strong>Property details are temporarily unavailable</strong>
              <p>{result.message}</p>
              <div className="ws-actions">
                <Link className="btn btn-primary" href={`/properties/${encodeURIComponent(safeSlug(slug))}`}>
                  Try again
                </Link>
                <Link className="btn btn-secondary" href="/properties">
                  Browse properties
                </Link>
              </div>
            </div>
          </div>
        </section>
        <SiteFooter />
      </main>
    );
  }

  const { property } = result;

  const location =
    [property.area, property.city, property.state].filter(Boolean).join(", ") ||
    "Location available on request";
  const client = getSupabasePublicServerClient();
  let media: PublicPropertyMediaItem[] = [];
  let amenities: PublicPropertyAmenity[] = [];
  let fees: PublicPropertyFee[] = [];
  const listingLoadIssues: string[] = [];

  if (client) {
    const [mediaResult, amenitiesResult, feesResult] = await Promise.allSettled([
      listPublishedPropertyMedia(client, [property.id]),
      listPublishedPropertyAmenities(client, property.id),
      listPublishedPropertyFees(client, property.id),
    ]);
    if (mediaResult.status === "fulfilled") {
      media = mediaResult.value;
    } else {
      console.error("Failed to load published property media", mediaResult.reason);
      listingLoadIssues.push("property photos");
    }
    if (amenitiesResult.status === "fulfilled") {
      amenities = amenitiesResult.value;
    } else {
      console.error("Failed to load published property amenities", amenitiesResult.reason);
      listingLoadIssues.push("amenities");
    }
    if (feesResult.status === "fulfilled") {
      fees = feesResult.value;
    } else {
      console.error("Failed to load published property fees", feesResult.reason);
      listingLoadIssues.push("fee details");
    }
  } else {
    listingLoadIssues.push("property photos", "amenities", "fee details");
  }

  return (
    <main className="home property-detail-page">
      <SiteHeader />

      <section className="property-detail-hero">
        <div className="section-inner">
          <Link className="detail-back" href="/properties">
            <ArrowRightIcon width={15} height={15} />
            Back to all properties
          </Link>

          <div className="detail-layout">
            <article>
              <div className={`detail-media ${media.length ? "has-image" : ""}`}>
                {media[0] && (media[0].mediaType === "video" ? (
                  <video className="detail-cover-image" src={media[0].url} controls playsInline preload="metadata" aria-label={`${property.title} video`} />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="detail-cover-image" src={media[0].url} alt={media[0].altText || property.title} />
                ))}
                <span>{property.purpose === "rent" ? "For rent" : "For sale"}</span>
                <strong>{formatPropertyType(property.property_type)}</strong>
              </div>
              {media.length > 1 && (
                <div className="detail-media-gallery" aria-label="All property photos and videos">
                  {media.slice(1).map((item) => item.mediaType === "video" ? (
                    <video key={item.position} src={item.url} controls playsInline preload="metadata" aria-label={`${property.title} video ${item.position + 1}`} />
                  ) : (
                    // eslint-disable-next-line @next/next/no-img-element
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
                {safeMoney(Number(property.price_minor || 0), property.currency)}
                <span>{property.purpose === "rent" ? " / " + (property.rent_period ?? "monthly") : " / sale"}</span>
              </p>
              <div className="detail-listing-meta">
                <span>{property.poster_type === "agent" ? "Posted by agent" : "Posted by landlord"}</span>
                <span>{property.authorization_status === "verified" ? "Verified" : "Not verified"}</span>
                <span>Last updated {formatLastUpdated(property.last_updated_at)}</span>
              </div>
              <PropertyFeeSummary property={property} fees={fees} />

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
                  <strong>{formatPropertyType(property.property_type)}</strong>
                </div>
              </div>

              <div className="detail-description">
                <h2>About this property</h2>
                <p>{property.description}</p>
              </div>
              <InspectionWorkflowPanel propertyId={property.id} propertyTitle={property.title} />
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
              {listingLoadIssues.length > 0 && (
                <p className="feed-message feed-error" role="status">
                  Some {listingLoadIssues.join(", ")} could not be loaded right now. Refresh the page to try again.
                </p>
              )}
            </article>

            <aside className="detail-side">

              <Link className="btn btn-primary" href="/list-property">
                <PlusIcon width={16} height={16} />
                Post a property like this
              </Link>
              <Link className="btn btn-secondary" href="/properties">
                Browse more properties
                <ArrowRightIcon width={16} height={16} />
              </Link>
            </aside>
          </div>
        </div>
      </section>

      <SiteFooter />
    </main>
  );
}
