import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  CheckShieldIcon,
  ArrowRightIcon,
  MapPinIcon,
  PlusIcon,
  ShieldIcon,
} from "@/components/icons";
import { formatPropertyPrice } from "@/components/property-card";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  getPublishedPropertyBySlug,
  listPublishedPropertyAmenities,
  listPublishedPropertyImages,
  type PublicProperty,
  type PublicPropertyAmenity,
} from "@truestay/data-access";
import { getSupabasePublicServerClient } from "@/lib/supabase-public-server";

type DetailParams = { slug: string };

async function loadProperty(slug: string): Promise<PublicProperty | null> {
  const client = getSupabasePublicServerClient();
  if (!client) return null;

  try {
    return await getPublishedPropertyBySlug(client, slug);
  } catch (error) {
    console.error("Failed to load published property", error);
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<DetailParams>;
}): Promise<Metadata> {
  const { slug } = await params;
  const property = await loadProperty(slug);

  if (!property) {
    return { title: "Property not found | TrueStay" };
  }

  return {
    title: `${property.title} | TrueStay`,
    description: property.description.slice(0, 160),
  };
}

export default async function PropertyDetailPage({
  params,
}: {
  params: Promise<DetailParams>;
}) {
  const { slug } = await params;
  const property = await loadProperty(slug);

  if (!property) {
    notFound();
  }

  const location =
    [property.area, property.city, property.state].filter(Boolean).join(", ") ||
    "Location available on request";
  const client = getSupabasePublicServerClient();
  let coverImageUrl: string | undefined;
  let amenities: PublicPropertyAmenity[] = [];
  let listingMediaError = "";

  if (client) {
    try {
      const [images, propertyAmenities] = await Promise.all([
        listPublishedPropertyImages(client, [property.id]),
        listPublishedPropertyAmenities(client, property.id),
      ]);
      coverImageUrl = images[0]?.url;
      amenities = propertyAmenities;
    } catch (error) {
      console.error("Failed to load published property media and amenities", error);
      listingMediaError = "Some property photos or features could not be loaded.";
    }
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
              <div className={`detail-media ${coverImageUrl ? "has-image" : ""}`}>
                {coverImageUrl && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img className="detail-cover-image" src={coverImageUrl} alt={property.title} />
                )}
                <span>{property.purpose === "rent" ? "For rent" : "For sale"}</span>
                <strong>{property.property_type.replaceAll("_", " ")}</strong>
              </div>

              <p className="property-location">
                <MapPinIcon width={15} height={15} />
                {location}
              </p>
              <h1>{property.title}</h1>
              <p className="detail-price">
                {formatPropertyPrice(property)}
                <span>{property.purpose === "rent" ? " / rent" : " / sale"}</span>
              </p>
              {property.maintenance_fee_minor !== null && (
                <p className="detail-maintenance">
                  Maintenance:{" "}
                  {new Intl.NumberFormat("en-NG", {
                    style: "currency",
                    currency: property.currency || "NGN",
                    maximumFractionDigits: 0,
                  }).format(Number(property.maintenance_fee_minor) / 100)}
                </p>
              )}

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
