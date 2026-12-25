"use client";

import Link from "next/link";
import { InspectionWorkflowPanel } from "./inspection-workflow-panel";
import type { PublicProperty, PublicPropertyAmenity } from "@truestay/data-access";
import {
  BuildingIcon,
  CheckShieldIcon,
  HeartIcon,
  MapPinIcon,
} from "./icons";

export function formatHomePropertyPrice(property: PublicProperty): string {
  const currency = (property.currency || "NGN").trim();
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(property.price_minor) / 100);
}

export function HomePropertyCard({
  property,
  saved,
  onToggleSave,
  imageUrl,
  amenities = [],
}: {
  property: PublicProperty;
  saved: boolean;
  onToggleSave: (id: string) => void;
  imageUrl?: string;
  amenities?: PublicPropertyAmenity[];
}) {
  const location =
    [property.area, property.city, property.state].filter(Boolean).join(", ") ||
    "Location available on request";
  const verified = property.authorization_status === "verified";
  const title = property.title;
  const category = property.property_type.replaceAll("_", " ");
  const visibleAmenities = amenities.slice(0, 3);

  return (
    <article className="hp-property-card">
      <Link
        className="hp-property-link"
        href={`/properties/${property.slug}`}
        aria-label={`View ${title} in ${location}, ${category}${verified ? ", authorization verified" : ""}`}
      >
        <div className={`hp-property-media ${imageUrl ? "has-photo" : ""}`} aria-hidden="true">
          {imageUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="hp-property-photo" src={imageUrl} alt="" />
          )}
          <span className="hp-property-purpose">
            {property.purpose === "rent" ? "For rent" : "For sale"}
          </span>
          <span className="hp-property-type">
            <BuildingIcon width={30} height={30} />
            {property.property_type.replaceAll("_", " ")}
          </span>
          {verified && (
            <span className="hp-property-verified">
              <CheckShieldIcon width={12} height={12} />
              Verified
            </span>
          )}
        </div>

        <div className="hp-property-body">
          <p className="hp-property-location">
            <MapPinIcon width={13} height={13} />
            <span>{location}</span>
          </p>
          <h3>{title}</h3>
          <p className="hp-property-price">
            {formatHomePropertyPrice(property)}{property.purpose === "rent" ? `/${property.rent_period === "yearly" ? "year" : "month"}` : ""}
          </p>
          <p className="hp-property-meta">
            {property.bedrooms ?? "—"} beds · {property.bathrooms ?? "—"} baths ·{" "}
            {property.property_type.replaceAll("_", " ")}
          </p>
          {visibleAmenities.length > 0 && (
            <p className="hp-property-amenities">
              {visibleAmenities.map((amenity) => amenity.name).join(" · ")}
              {amenities.length > visibleAmenities.length
                ? ` +${amenities.length - visibleAmenities.length}`
                : ""}
            </p>
          )}
          <p className="hp-property-status hp-property-poster">
            <span>{property.poster_type === "agent" ? "Agent" : "Landlord"}</span>
            <span className={verified ? "is-verified" : "is-unverified"}>
              <CheckShieldIcon width={12} height={12} />
              {verified ? "Listing verified" : property.authorization_status === "pending" ? "Listing pending" : "Listing not verified"}
            </span>
          </p>
          <p className="hp-property-updated">Last updated: {new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short" }).format(new Date(property.last_updated_at || property.created_at))}</p>
        </div>
      </Link>

      <div className="hp-card-actions">
        <InspectionWorkflowPanel propertyId={property.id} propertyTitle={property.title} triggerOnly />
      </div>

      <button
        type="button"
        className={`hp-save-button ${saved ? "is-saved" : ""}`}
        aria-pressed={saved}
        aria-label={saved ? `Remove ${title} from saved properties` : `Save ${title}`}
        title={saved ? "Saved on this device" : "Save on this device"}
        onClick={() => onToggleSave(property.id)}
      >
        <HeartIcon width={17} height={17} />
      </button>
    </article>
  );
}
