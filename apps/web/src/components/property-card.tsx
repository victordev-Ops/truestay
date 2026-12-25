import Link from "next/link";
import { CheckShieldIcon, MapPinIcon } from "@/components/icons";
import { InspectionWorkflowPanel } from "@/components/inspection-workflow-panel";
import type { PublicProperty } from "@truestay/data-access";

export function formatPropertyPrice(property: PublicProperty): string {
  const currency = (property.currency || "NGN").trim();
  return new Intl.NumberFormat("en-NG", { style: "currency", currency, maximumFractionDigits: 0 }).format(Number(property.price_minor) / 100);
}

export function PropertyCard({ property, compact = false, imageUrl }: { property: PublicProperty; compact?: boolean; imageUrl?: string }) {
  const location = [property.area, property.city, property.state].filter(Boolean).join(", ") || "Location available on request";
  const verified = property.authorization_status === "verified";
  const lastUpdated = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(property.last_updated_at || property.created_at));
  return (
    <article className={`property-card ${compact ? "property-card-compact" : ""}`}>
      <Link className="property-card-link" href={`/properties/${property.slug}`} aria-label={`View ${property.title} in ${location}`}>
        <div className={`property-placeholder ${imageUrl ? "has-image" : ""}`}>
          {imageUrl && <img className="property-card-image" src={imageUrl} alt={property.title} />}
          <span className="property-purpose">{property.purpose === "rent" ? "For rent" : "For sale"}</span>
          <span className="property-type">{property.property_type.replaceAll("_", " ")}</span>
        </div>
        <div className="property-card-content">
          <p className="property-location"><MapPinIcon width={14} height={14} />{location}</p>
          <h3>{property.title}</h3>
          {!compact && <p className="property-description">{property.description || "Property details available on TrueStay."}</p>}
          <p className="property-price">{formatPropertyPrice(property)}{property.purpose === "rent" ? `/${property.rent_period === "yearly" ? "year" : "month"}` : ""}</p>
          <p className="property-meta">{property.bedrooms ?? "—"} beds · {property.bathrooms ?? "—"} baths · {property.property_type.replaceAll("_", " ")}</p>
          <p className="hp-property-status hp-property-poster"><span>{property.poster_type === "agent" ? "Agent" : "Landlord"}</span><span className={verified ? "is-verified" : "is-unverified"}><CheckShieldIcon width={12} height={12} />{verified ? "Listing verified" : property.authorization_status === "pending" ? "Listing pending" : "Listing not verified"}</span></p>
          <p className="hp-property-updated">Last updated: {lastUpdated}</p>
        </div>
      </Link>
      <InspectionWorkflowPanel propertyId={property.id} propertyTitle={property.title} triggerOnly />
    </article>
  );
}
