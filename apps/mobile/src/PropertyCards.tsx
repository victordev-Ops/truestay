import { useEffect, useState } from "react";
import type { PublicProperty, PublicPropertyAmenity } from "@truestay/data-access";
import {
  BuildingIcon,
  CheckShieldIcon,
  CloseIcon,
  HeartIcon,
  MapPinIcon,
} from "./icons";
import type { NavigationHandler } from "./discovery-feed";

export function formatPropertyPrice(property: PublicProperty): string {
  const currency = (property.currency || "NGN").trim();
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(Number(property.price_minor) / 100);
}

function PublicLocationDialog({
  property,
  onClose,
}: {
  property: PublicProperty;
  onClose: () => void;
}) {
  const publicMapQuery =
    [property.area, property.city, property.state, "Nigeria"].filter(Boolean).join(", ") ||
    "Nigeria";
  const publicMapSrc = `https://www.google.com/maps?q=${encodeURIComponent(publicMapQuery)}&z=12&output=embed`;

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  return (
    <div
      className="hp-location-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Actual location for ${property.title}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="hp-location-modal-card">
        <div className="hp-location-modal-head">
          <div>
            <p className="hp-eyebrow">GENERAL LOCATION</p>
            <h4>{property.title}</h4>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close location preview"
            onClick={onClose}
          >
            <CloseIcon width={18} height={18} />
          </button>
        </div>
        <div className="hp-location-modal-map">
          <iframe
            title={`Map of the general area for ${property.title}`}
            src={publicMapSrc}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
        </div>
        <dl className="hp-location-facts">
          <div>
            <dt>General location</dt>
            <dd>{property.area || property.city || property.state || "Location available on request"}</dd>
          </div>
          <div>
            <dt>Area</dt>
            <dd>{property.area || "Not specified"}</dd>
          </div>
          <div>
            <dt>City</dt>
            <dd>{property.city || "Not specified"}</dd>
          </div>
          <div>
            <dt>State</dt>
            <dd>{property.state || "Not specified"}</dd>
          </div>
        </dl>
        <p className="hp-location-note">
          This preview shows only the public area, city and state. The exact property address,
          coordinates and contact details stay private.
        </p>
      </div>
    </div>
  );
}

export function HomePropertyCard({
  property,
  saved,
  onToggleSave,
  imageUrl,
  amenities = [],
  onNavigate,
}: {
  property: PublicProperty;
  saved: boolean;
  onToggleSave: (id: string) => void;
  imageUrl?: string;
  amenities?: PublicPropertyAmenity[];
  onNavigate: NavigationHandler;
}) {
  const [locationOpen, setLocationOpen] = useState(false);
  const location =
    [property.area, property.city, property.state].filter(Boolean).join(", ") ||
    "Location available on request";
  const verified = property.authorization_status === "verified";
  const title = property.title;
  const category = property.property_type.replaceAll("_", " ");
  const visibleAmenities = amenities.slice(0, 3);

  return (
    <article className="hp-property-card">
      <button
        type="button"
        className="hp-property-link"
        onClick={() => onNavigate({ view: "property", slug: property.slug })}
        aria-label={`View ${title} in ${location}, ${category}${verified ? ", authorization verified" : ""}`}
      >
        <div className={`hp-property-media ${imageUrl ? "has-photo" : ""}`} aria-hidden="true">
          {imageUrl && <img className="hp-property-photo" src={imageUrl} alt="" />}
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
            {formatPropertyPrice(property)}
            <span>{property.purpose === "rent" ? " / rent" : " / sale"}</span>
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
          <p className="hp-property-status">
            <CheckShieldIcon width={12} height={12} />
            {verified ? "Authorization verified" : "Authorization not verified"}
          </p>
        </div>
      </button>

      <button
        type="button"
        className="hp-location-action"
        aria-haspopup="dialog"
        onClick={() => setLocationOpen(true)}
      >
        <MapPinIcon width={13} height={13} />
        Review actual location
      </button>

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

      {locationOpen && (
        <PublicLocationDialog property={property} onClose={() => setLocationOpen(false)} />
      )}
    </article>
  );
}

export function PropertyCard({
  property,
  compact = false,
  imageUrl,
  amenities = [],
  onNavigate,
}: {
  property: PublicProperty;
  compact?: boolean;
  imageUrl?: string;
  amenities?: PublicPropertyAmenity[];
  onNavigate: NavigationHandler;
}) {
  const [locationOpen, setLocationOpen] = useState(false);
  const location =
    [property.area, property.city, property.state].filter(Boolean).join(", ") ||
    "Location available on request";
  const verified = property.authorization_status === "verified";
  const visibleAmenities = amenities.slice(0, 3);

  return (
    <article className={`property-card ${compact ? "property-card-compact" : ""}`}>
      <button
        type="button"
        className="property-card-link"
        onClick={() => onNavigate({ view: "property", slug: property.slug })}
        aria-label={`View ${property.title} in ${location}`}
      >
        <div className={`property-placeholder ${imageUrl ? "has-image" : ""}`}>
          {imageUrl && (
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
          {visibleAmenities.length > 0 && (
            <p className="hp-property-amenities">
              {visibleAmenities.map((amenity) => amenity.name).join(" · ")}
              {amenities.length > visibleAmenities.length
                ? ` +${amenities.length - visibleAmenities.length}`
                : ""}
            </p>
          )}
          <span className="verification-label">
            <CheckShieldIcon width={14} height={14} />
            {verified ? "Authorization verified" : "Authorization not verified"}
          </span>
        </div>
      </button>
      <button
        type="button"
        className="hp-location-action property-location-action"
        aria-haspopup="dialog"
        onClick={() => setLocationOpen(true)}
      >
        <MapPinIcon width={13} height={13} />
        Review actual location
      </button>
      {locationOpen && (
        <PublicLocationDialog property={property} onClose={() => setLocationOpen(false)} />
      )}
    </article>
  );
}
