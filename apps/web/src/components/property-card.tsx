import Link from "next/link";
import {
  CheckShieldIcon,
  MapPinIcon,
} from "@/components/icons";
import type { PublicProperty } from "@truestay/data-access";

export function formatPropertyPrice(property: PublicProperty): string {
  const currency = (property.currency || "NGN").trim();
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(property.price_minor) / 100);
}

export function PropertyCard({
  property,
  compact = false,
  imageUrl,
}: {
  property: PublicProperty;
  compact?: boolean;
  imageUrl?: string;
}) {
  const location =
    [property.area, property.city, property.state].filter(Boolean).join(", ") ||
    "Location available on request";

  return (
    <article className={`property-card ${compact ? "property-card-compact" : ""}`}>
      <Link
        className="property-card-link"
        href={`/properties/${property.slug}`}
        aria-label={`View ${property.title} in ${location}`}
      >
        <div className={`property-placeholder ${imageUrl ? "has-image" : ""}`}>
          {imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="property-card-image" src={imageUrl} alt={property.title} />
          )}
          <span className="property-purpose">
            {property.purpose === "rent" ? "For rent" : "For sale"}
          </span>
          <span className="property-type">{property.property_type.replaceAll("_", " ")}</span>
        </div>
        <div className="property-card-content">
          <p className="property-location">
            <MapPinIcon width={14} height={14} />
            {location}
          </p>
          <h3>{property.title}</h3>
          {!compact && (
            <p className="property-description">
              {property.description || "Property details available on TrueStay."}
            </p>
          )}
          <p className="property-price">
            {formatPropertyPrice(property)}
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
      </Link>
    </article>
  );
}
