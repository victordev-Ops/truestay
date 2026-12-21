"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  getOrRecoverProfileSummary,
  publishPropertyListing,
} from "@truestay/data-access";
import { roleCanManageProperties, roleDisplayName, type UserRole } from "@truestay/types";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import {
  ArrowRightIcon,
  BuildingIcon,
  CheckIcon,
  CheckShieldIcon,
  HomeIcon,
  ImageIcon,
  KeyIcon,
  MapPinIcon,
  PlusIcon,
  TagIcon,
  TrashIcon,
  UserIcon,
  UsersIcon,
} from "@/components/icons";
import {
  AD_TYPE_OPTIONS,
  ACCEPTED_IMAGE_TYPES,
  AMENITY_GROUPS,
  BHK_OPTIONS,
  HOME_TYPE_OPTIONS,
  LISTING_STEPS,
  MAX_IMAGE_SIZE_BYTES,
  MEDIA_SLOT_COUNT,
  NIGERIAN_CITIES,
  NIGERIAN_STATES,
  OTHER_CITY_VALUE,
  PROPERTY_CATEGORY_OPTIONS,
  ROOM_COUNT_OPTIONS,
  bedroomCount,
  adTypeLabel,
  amenityLabel,
  bhkLabel,
  categoryLabel,
  createEmptyListingDraft,
  digitsOnly,
  formatNaira,
  formatNairaInput,
  homeTypeLabel,
  isPositiveNaira,
  isStepValid,
  listingDescription,
  listingTitle,
  propertyTypeForDraft,
  purposeForDraft,
  resolveCityName,
  resolveStateName,
  roomCount,
  stepValidationMessage,
  type ListingAdType,
  type ListingCategory,
  type ListingDraft,
  type ListingStep,
} from "@/lib/listing-flow";

type MediaItem = {
  name: string;
  url: string;
  file: File;
  status: "ready" | "uploading" | "uploaded" | "error";
  storagePath?: string;
  error?: string;
};

type CategoryIcon = typeof HomeIcon;

const CATEGORY_ICONS: Record<ListingCategory, CategoryIcon> = {
  residential: HomeIcon,
  commercial: BuildingIcon,
  land: MapPinIcon,
};

const AD_TYPE_ICONS: Record<ListingAdType, CategoryIcon> = {
  rent: KeyIcon,
  resale: TagIcon,
  pg: UserIcon,
  flatmates: UsersIcon,
};

export function ListingFlowClient() {
  const [draft, setDraft] = useState<ListingDraft>(() => createEmptyListingDraft());
  const [step, setStep] = useState<ListingStep>(1);
  const [error, setError] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishedSlug, setPublishedSlug] = useState("");
  const [media, setMedia] = useState<(MediaItem | null)[]>(() =>
    Array.from({ length: MEDIA_SLOT_COUNT }, () => null),
  );
  const [mediaSlotErrors, setMediaSlotErrors] = useState<(string | null)[]>(() =>
    Array.from({ length: MEDIA_SLOT_COUNT }, () => null),
  );
  const [roleState, setRoleState] = useState<"checking" | "guest" | "allowed" | "wrong-role">("checking");
  const [activeRole, setActiveRole] = useState<UserRole | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const createdUrls = useRef<Set<string>>(new Set());

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  useEffect(() => {
    const client = getSupabaseBrowserClient();
    if (!client) {
      setRoleState("guest");
      return;
    }

    let active = true;
    void client.auth
      .getUser()
      .then(async ({ data }) => {
        if (!active) return;
        if (!data.user) {
          setRoleState("guest");
          return;
        }
        const profile = await getOrRecoverProfileSummary(client, data.user.id);
        if (!active) return;
        const effective = profile.active_role ?? profile.primary_role ?? null;
        setActiveRole(effective);
        if (effective === "landlord" && profile.full_name) {
          setDraft((current) => ({
            ...current,
            ownerName: current.ownerName || profile.full_name,
          }));
        }
        setRoleState(roleCanManageProperties(effective) ? "allowed" : "wrong-role");
      })
      .catch(() => {
        if (active) setRoleState("guest");
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const urls = createdUrls.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const currentStep = LISTING_STEPS[step - 1];
  const mediaCount = media.filter(Boolean).length;
  const visibleHomeTypes = HOME_TYPE_OPTIONS.filter((option) => {
    if (draft.propertyCategory === "land") return ["land-plot", "other"].includes(option.value);
    if (draft.propertyCategory === "commercial") {
      return ["office-space", "shop", "warehouse", "other"].includes(option.value);
    }
    return !["office-space", "shop", "warehouse", "land-plot"].includes(option.value);
  });

  const homeTypeInvalid = showErrors && !HOME_TYPE_OPTIONS.some((option) => option.value === draft.homeType);
  const bhkInvalid = showErrors && !BHK_OPTIONS.some((option) => option.value === draft.bhk);
  const rentInvalid = showErrors && !isPositiveNaira(draft.expectedRent);
  const addressInvalid = showErrors && draft.exactAddress.trim().length < 5;

  function updateDraft(patch: Partial<ListingDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    if (error) setError("");
  }

  function goNext() {
    if (!isStepValid(step, draft)) {
      setShowErrors(true);
      setError(stepValidationMessage(step, draft));
      return;
    }

    setError("");
    setShowErrors(false);
    setStep((current) => (current < 4 ? ((current + 1) as ListingStep) : current));
  }

  function goBack() {
    setError("");
    setShowErrors(false);
    setStep((current) => (current > 1 ? ((current - 1) as ListingStep) : current));
  }

  async function handlePublish() {
    for (const candidate of [1, 2, 3] as const) {
      if (!isStepValid(candidate, draft)) {
        setStep(candidate);
        setShowErrors(true);
        setError(stepValidationMessage(candidate, draft));
        return;
      }
    }

    if (mediaCount === 0) {
      setStep(4);
      setError("Add at least one property photo to publish your listing.");
      return;
    }

    if (roleState !== "allowed") {
      setError("Sign in as an Agent or Landlord to publish this property.");
      return;
    }

    const client = getSupabaseBrowserClient();
    if (!client) {
      setError("Property publishing is unavailable because Supabase is not configured.");
      return;
    }

    const priceMinor = Number(draft.expectedRent) * 100;
    const maintenanceMinor = draft.maintenance ? Number(draft.maintenance) * 100 : null;
    if (
      !Number.isSafeInteger(priceMinor) ||
      (maintenanceMinor !== null && !Number.isSafeInteger(maintenanceMinor))
    ) {
      setError("The amount is too large to publish. Enter a smaller whole-Naira amount.");
      return;
    }

    setError("");
    setPublishing(true);
    const photoSlotIndexes = media.flatMap((item, index) => (item ? [index] : []));
    setMedia((current) =>
      current.map((item) =>
        item ? { ...item, status: "ready", storagePath: undefined, error: undefined } : null,
      ),
    );
    try {
      const result = await publishPropertyListing(client, {
        ownerName: draft.ownerName.trim() || "Property owner",
        ownerIsCurrentUser: activeRole === "landlord",
        creatorRole:
          activeRole === "agent" || activeRole === "admin" ? activeRole : "landlord",
        purpose: purposeForDraft(draft),
        propertyType: propertyTypeForDraft(draft),
        title: listingTitle(draft),
        description: listingDescription(draft),
        priceMinor,
        maintenanceFeeMinor: maintenanceMinor,
        bedrooms: bedroomCount(draft.bhk),
        bathrooms: roomCount(draft.bathrooms),
        toilets: roomCount(draft.toilets),
        state: resolveStateName(draft),
        city: resolveCityName(draft),
        area: draft.area.trim() || null,
        exactAddress: draft.exactAddress,
        amenitySlugs: draft.amenities,
        photos: media.flatMap((item) => (item ? [item.file] : [])),
        onPhotoUploadStateChange: (photoIndex, status, details) => {
          const slotIndex = photoSlotIndexes[photoIndex];
          if (slotIndex === undefined) return;
          setMedia((current) =>
            current.map((item, index) =>
              index === slotIndex && item
                ? {
                    ...item,
                    status: status === "failed" ? "error" : status,
                    storagePath: details?.path,
                    error: details?.error,
                  }
                : item,
            ),
          );
        },
      });
      setPublishedSlug(result.slug);
      setSubmitted(true);
    } catch (publishError) {
      setMedia((current) =>
        current.map((item) =>
          item && item.status !== "error"
            ? { ...item, status: "ready", storagePath: undefined, error: undefined }
            : item,
        ),
      );
      setError(
        publishError instanceof Error
          ? publishError.message
          : "We couldn't publish your property. Please try again.",
      );
    } finally {
      setPublishing(false);
    }
  }

  function openPicker(index: number) {
    inputRefs.current[index]?.click();
  }

  function handleFileChange(index: number, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset so choosing the same file again still triggers a change event.
    event.target.value = "";
    if (!file) return;

    if (!ACCEPTED_IMAGE_TYPES.some((type) => type === file.type)) {
      setMediaSlotErrors((current) =>
        current.map((message, itemIndex) =>
          itemIndex === index ? "Choose a JPG, PNG or WebP image." : message,
        ),
      );
      return;
    }

    if (file.size <= 0 || file.size > MAX_IMAGE_SIZE_BYTES) {
      setMediaSlotErrors((current) =>
        current.map((message, itemIndex) =>
          itemIndex === index ? "Each image must be smaller than 10 MB." : message,
        ),
      );
      return;
    }

    setMediaSlotErrors((current) =>
      current.map((message, itemIndex) => (itemIndex === index ? null : message)),
    );
    const nextUrl = URL.createObjectURL(file);
    createdUrls.current.add(nextUrl);

    const previous = media[index];
    if (previous) {
      URL.revokeObjectURL(previous.url);
      createdUrls.current.delete(previous.url);
    }

    setMedia((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index
          ? { name: file.name, url: nextUrl, file, status: "ready" }
          : item,
      ),
    );
  }

  function removeMedia(index: number) {
    const target = media[index];
    if (target) {
      URL.revokeObjectURL(target.url);
      createdUrls.current.delete(target.url);
    }

    setMedia((current) => current.map((item, itemIndex) => (itemIndex === index ? null : item)));
    setMediaSlotErrors((current) =>
      current.map((message, itemIndex) => (itemIndex === index ? null : message)),
    );
  }

  if (submitted) {
    return (
      <main className="home lf-page">
        <SiteHeader />

        <section className="lf-hero">
          <div className="lf-hero-inner">
            <Link className="lf-back" href="/dashboard">
              <ArrowRightIcon width={15} height={15} />
              Back to dashboard
            </Link>
            <p className="eyebrow">LISTING PUBLISHED</p>
            <h1>Your property is live on TrueStay.</h1>
            <p>Your photos and property details are now available in property search.</p>
          </div>
        </section>

        <section className="lf-shell">
          <div className="lf-card lf-success">
            <span className="lf-success-icon" aria-hidden="true">
              <CheckShieldIcon width={30} height={30} />
            </span>
            <p className="eyebrow">PUBLISHED WITHOUT A REVIEW DELAY</p>
            <h2>{listingTitle(draft)}</h2>
            <p>
              Your listing is publicly available now. Property authorization is shown as unverified
              until it is reviewed; publishing does not verify ownership or identity.
            </p>

            <div className="lf-summary lf-summary-wide">
              <div>
                <span>City</span>
                <strong>{resolveCityName(draft)}</strong>
              </div>
              <div>
                <span>Property &amp; ad type</span>
                <strong>
                  {categoryLabel(draft.propertyCategory)} · {adTypeLabel(draft.adType)}
                </strong>
              </div>
              <div>
                <span>Home type</span>
                <strong>{homeTypeLabel(draft.homeType)}</strong>
              </div>
              <div>
                <span>Apartment name</span>
                <strong>{draft.apartmentName.trim() || "Not provided"}</strong>
              </div>
              <div>
                <span>BHK</span>
                <strong>{bhkLabel(draft.bhk)}</strong>
              </div>
              <div>
                <span>{purposeForDraft(draft) === "rent" ? "Price / rent" : "Sale price"}</span>
                <strong>{formatNaira(draft.expectedRent)}</strong>
              </div>
              {draft.maintenance && (
                <div>
                <span>Maintenance</span>
                  <strong>{formatNaira(draft.maintenance)}</strong>
                </div>
              )}
              <div>
                <span>Owner / ownership party</span>
                <strong>{draft.ownerName.trim() || "Property owner"}</strong>
              </div>
              <div>
                <span>Photos</span>
                <strong>
                  {mediaCount} of {MEDIA_SLOT_COUNT} added
                </strong>
              </div>
              <div>
                <span>Authorization</span>
                <strong>Not yet verified</strong>
              </div>
              <div>
                <span>Utilities &amp; amenities</span>
                <strong>
                  {draft.amenities.length
                    ? draft.amenities.map(amenityLabel).join(", ")
                    : "Not specified"}
                </strong>
              </div>
            </div>

            <div className="lf-success-actions">
              <Link className="btn btn-primary" href={`/properties/${publishedSlug}`}>
                View live listing
                <ArrowRightIcon width={16} height={16} />
              </Link>
              <Link className="btn btn-primary" href="/dashboard">
                Back to dashboard
                <ArrowRightIcon width={16} height={16} />
              </Link>
            </div>
          </div>

          <p className="lf-footnote">
            <CheckShieldIcon width={16} height={16} />
            Video uploads are not available yet. Identity checks and property authorization remain
            separate from publishing.
          </p>
        </section>

        <SiteFooter />
      </main>
    );
  }

  return (
    <main className="home lf-page">
      <SiteHeader />

      <section className="lf-hero">
        <div className="lf-hero-inner">
          <Link className="lf-back" href="/dashboard">
            <ArrowRightIcon width={15} height={15} />
            Back to dashboard
          </Link>
          <p className="eyebrow">POST YOUR PROPERTY · FREE</p>
          <h1>List your property in four quick steps.</h1>
          <p>Choose the details that help renters and buyers find your property.</p>
        </div>
      </section>

      <section className="lf-shell">
        {roleState === "wrong-role" && (
          <div className="ws-banner ws-banner-warn" role="status">
            <div>
              <strong>
                You are currently acting as {roleDisplayName(activeRole)}.
              </strong>{" "}
              Listing creation requires the Agent or Landlord active role (enforced by backend
              row-level security).{" "}
              <Link href="/account/roles" className="ws-inline-link">
                Switch Role
              </Link>
            </div>
          </div>
        )}
        {roleState === "guest" && (
          <div className="ws-banner ws-banner-info" role="status">
            <div>
              You can preview the listing steps now. To save or submit a listing under your
              account,{" "}
              <Link href="/login?next=/list-property" className="ws-inline-link">
                sign in
              </Link>{" "}
              as an Agent or Landlord.
            </div>
          </div>
        )}
        <div className="lf-card">
          <ol className="lf-steps" aria-label="Listing progress">
            {LISTING_STEPS.map((item) => {
              const isCurrent = item.id === step;
              const isComplete = item.id < step;
              return (
                <li
                  key={item.id}
                  className={`lf-step ${isCurrent ? "current" : ""} ${isComplete ? "complete" : ""}`}
                  aria-current={isCurrent ? "step" : undefined}
                >
                  <span className="lf-step-number" aria-hidden="true">
                    {isComplete ? <CheckIcon width={13} height={13} /> : item.id}
                  </span>
                  <span className="lf-step-label">{item.label}</span>
                </li>
              );
            })}
          </ol>

          <div className="lf-step-body">
            <div className="lf-step-head">
              <p className="eyebrow">STEP {step} OF 4</p>
              <h2 id="lf-step-title">{currentStep.title}</h2>
              <p>{currentStep.description}</p>
            </div>

            {step === 1 && (
              <>
                <div className="lf-city-grid" role="group" aria-label="Select your city">
                  {NIGERIAN_CITIES.map((city) => {
                    const selected = draft.city === city.value;
                    return (
                      <button
                        key={city.value}
                        type="button"
                        className={`lf-choice lf-city-choice ${selected ? "selected" : ""}`}
                        aria-pressed={selected}
                        onClick={() => updateDraft({ city: city.value })}
                      >
                        <span className="lf-choice-icon" aria-hidden="true">
                          <MapPinIcon width={18} height={18} />
                        </span>
                        <span className="lf-choice-copy">
                          <strong>{city.label}</strong>
                          <span>{city.state}</span>
                        </span>
                        <span className="lf-radio" aria-hidden="true">
                          {selected && <CheckIcon width={12} height={12} />}
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    className={`lf-choice lf-city-choice ${draft.city === OTHER_CITY_VALUE ? "selected" : ""}`}
                    aria-pressed={draft.city === OTHER_CITY_VALUE}
                    onClick={() => updateDraft({ city: OTHER_CITY_VALUE })}
                  >
                    <span className="lf-choice-icon" aria-hidden="true">
                      <MapPinIcon width={18} height={18} />
                    </span>
                    <span className="lf-choice-copy">
                      <strong>Other city</strong>
                      <span>Anywhere in Nigeria</span>
                    </span>
                    <span className="lf-radio" aria-hidden="true">
                      {draft.city === OTHER_CITY_VALUE && <CheckIcon width={12} height={12} />}
                    </span>
                  </button>
                </div>

                {draft.city === OTHER_CITY_VALUE && (
                  <div className="lf-form-grid lf-field-wide">
                    <label className="lf-field">
                      City name
                      <input
                        type="text"
                        value={draft.otherCity}
                        maxLength={60}
                        placeholder="Enter your city"
                        autoFocus
                        aria-invalid={showErrors && draft.otherCity.trim().length < 2 ? true : undefined}
                        onChange={(event) => updateDraft({ otherCity: event.target.value })}
                      />
                    </label>
                    <label className="lf-field">
                      State / territory
                      <select
                        value={draft.otherState}
                        aria-invalid={
                          showErrors && !NIGERIAN_STATES.includes(
                            draft.otherState as (typeof NIGERIAN_STATES)[number],
                          )
                            ? true
                            : undefined
                        }
                        onChange={(event) => updateDraft({ otherState: event.target.value })}
                      >
                        <option value="">Select state</option>
                        {NIGERIAN_STATES.map((state) => (
                          <option key={state} value={state}>
                            {state}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                )}
              </>
            )}

            {step === 2 && (
              <>
                <div className="lf-subsection">
                  <h3 className="lf-subtitle">Property type</h3>
                  <div className="lf-type-grid" role="group" aria-label="Property type">
                    {PROPERTY_CATEGORY_OPTIONS.map((option) => {
                      const selected = draft.propertyCategory === option.value;
                      const CategoryIcon = CATEGORY_ICONS[option.value];
                      return (
                        <button
                          key={option.value}
                          type="button"
                          className={`lf-choice lf-type-card ${selected ? "selected" : ""}`}
                          aria-pressed={selected}
                          onClick={() =>
                            updateDraft({
                              propertyCategory: option.value,
                              homeType: option.value === "land" ? "land-plot" : "",
                              bhk: option.value === "land" ? "na" : "",
                              bathrooms: option.value === "land" ? "0" : "",
                              toilets: option.value === "land" ? "0" : "",
                            })
                          }
                        >
                          <span className="lf-choice-icon" aria-hidden="true">
                            <CategoryIcon width={20} height={20} />
                          </span>
                          <span className="lf-choice-copy">
                            <strong>{option.label}</strong>
                            <span>{option.description}</span>
                          </span>
                          <span className="lf-radio" aria-hidden="true">
                            {selected && <CheckIcon width={12} height={12} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="lf-subsection">
                  <div className="lf-subtitle-row">
                    <h3 className="lf-subtitle">Ad type</h3>
                    <span className="lf-subhint">
                      {draft.propertyCategory
                        ? "Choose the option that fits your offer."
                        : "Select a property type first."}
                    </span>
                  </div>
                  <div className="lf-ad-grid" role="group" aria-label="Ad type">
                    {AD_TYPE_OPTIONS.map((option) => {
                      const selected = draft.adType === option.value;
                      const disabled = !draft.propertyCategory;
                      const AdIcon = AD_TYPE_ICONS[option.value];
                      return (
                        <button
                          key={option.value}
                          type="button"
                          className={`lf-choice lf-ad-card ${selected ? "selected" : ""}`}
                          aria-pressed={selected}
                          disabled={disabled}
                          onClick={() => updateDraft({ adType: option.value })}
                        >
                          <span className="lf-choice-icon" aria-hidden="true">
                            <AdIcon width={18} height={18} />
                          </span>
                          <span className="lf-choice-copy">
                            <strong>{option.label}</strong>
                            <span>{option.description}</span>
                          </span>
                          <span className="lf-radio" aria-hidden="true">
                            {selected && <CheckIcon width={12} height={12} />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {step === 3 && (
              <>
                <div className="lf-form-grid">
                  <label className="lf-field">
                    Home type
                    <select
                      value={draft.homeType}
                      aria-invalid={homeTypeInvalid ? true : undefined}
                      onChange={(event) => updateDraft({ homeType: event.target.value })}
                    >
                      <option value="">Select home type</option>
                      {visibleHomeTypes.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="lf-field">
                    <span className="lf-field-label">
                      Apartment name <span className="lf-optional">Optional</span>
                    </span>
                    <input
                      type="text"
                      value={draft.apartmentName}
                      maxLength={80}
                      placeholder="e.g. Green Park Estate"
                      onChange={(event) => updateDraft({ apartmentName: event.target.value })}
                    />
                  </label>

                  <label className="lf-field">
                    Bedrooms
                    <select
                      value={draft.bhk}
                      aria-invalid={bhkInvalid ? true : undefined}
                      onChange={(event) => updateDraft({ bhk: event.target.value })}
                    >
                      <option value="">Select bedrooms</option>
                      {BHK_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="lf-field">
                    Bathrooms
                    <select
                      value={draft.bathrooms}
                      onChange={(event) => updateDraft({ bathrooms: event.target.value })}
                    >
                      <option value="">Select bathrooms</option>
                      {ROOM_COUNT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="lf-field">
                    Toilets
                    <select
                      value={draft.toilets}
                      onChange={(event) => updateDraft({ toilets: event.target.value })}
                    >
                      <option value="">Select toilets</option>
                      {ROOM_COUNT_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="lf-field">
                    <span className="lf-field-label">
                      Owner name <span className="lf-optional">Optional</span>
                    </span>
                    <input
                      type="text"
                      value={draft.ownerName}
                      maxLength={200}
                      placeholder="Landlord or ownership party"
                      onChange={(event) => updateDraft({ ownerName: event.target.value })}
                    />
                  </label>

                  <label className="lf-field">
                    <span className="lf-field-label">
                      Area / neighbourhood <span className="lf-optional">Optional · shown publicly</span>
                    </span>
                    <input
                      type="text"
                      value={draft.area}
                      maxLength={100}
                      placeholder="e.g. Lekki Phase 1"
                      onChange={(event) => updateDraft({ area: event.target.value })}
                    />
                  </label>

                  <label className="lf-field lf-field-wide">
                    Exact property address
                    <input
                      type="text"
                      value={draft.exactAddress}
                      maxLength={500}
                      placeholder="Street address and house/building number"
                      aria-invalid={addressInvalid ? true : undefined}
                      onChange={(event) => updateDraft({ exactAddress: event.target.value })}
                    />
                    <span className="lf-optional">Kept private; it is not shown on the public listing.</span>
                  </label>

                  <label className="lf-field">
                    {purposeForDraft(draft) === "rent" ? "Expected rent in Naira" : "Sale price in Naira"}
                    <span className={`lf-currency-input ${rentInvalid ? "invalid" : ""}`}>
                      <span aria-hidden="true">₦</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={formatNairaInput(draft.expectedRent)}
                        placeholder="2,500,000"
                        aria-invalid={rentInvalid ? true : undefined}
                        onChange={(event) =>
                          updateDraft({ expectedRent: digitsOnly(event.target.value) })
                        }
                      />
                    </span>
                  </label>

                  <label className="lf-field">
                    <span className="lf-field-label">
                      Maintenance <span className="lf-optional">Optional</span>
                    </span>
                    <span className="lf-currency-input">
                      <span aria-hidden="true">₦</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={formatNairaInput(draft.maintenance)}
                        placeholder="0"
                        onChange={(event) =>
                          updateDraft({ maintenance: digitsOnly(event.target.value) })
                        }
                      />
                    </span>
                  </label>
                </div>

                <div className="lf-subsection lf-amenities">
                  <div className="lf-subtitle-row">
                    <h3 className="lf-subtitle">Utilities, reliability &amp; amenities</h3>
                    <span className="lf-subhint">Select all that apply.</span>
                  </div>
                  {AMENITY_GROUPS.map((group) => (
                    <fieldset className="lf-amenity-group" key={group.label}>
                      <legend>{group.label}</legend>
                      <div className="lf-amenity-options">
                        {group.options.map((option) => {
                          const selected = draft.amenities.includes(option.slug);
                          return (
                            <button
                              className={`lf-amenity-option ${selected ? "selected" : ""}`}
                              type="button"
                              key={option.slug}
                              aria-pressed={selected}
                              onClick={() =>
                                updateDraft({
                                  amenities: selected
                                    ? draft.amenities.filter((slug) => slug !== option.slug)
                                    : [...draft.amenities, option.slug],
                                })
                              }
                            >
                              {selected && <CheckIcon width={13} height={13} />}
                              {option.label}
                            </button>
                          );
                        })}
                      </div>
                    </fieldset>
                  ))}
                </div>
                <p className="lf-field-note">
                  Choose only the services and features available at this property. Listings go
                  live immediately and are clearly marked unverified until authorization is checked.
                </p>
              </>
            )}

            {step === 4 && (
              <>
                <div className="lf-summary">
                  <div>
                    <span>City</span>
                    <strong>{resolveCityName(draft)}</strong>
                  </div>
                  <div>
                    <span>Property</span>
                    <strong>
                      {categoryLabel(draft.propertyCategory)} · {homeTypeLabel(draft.homeType)} ·{" "}
                      {adTypeLabel(draft.adType)}
                    </strong>
                  </div>
                  <div>
                    <span>{purposeForDraft(draft) === "rent" ? "Price / rent" : "Sale price"}</span>
                    <strong>{formatNaira(draft.expectedRent)}</strong>
                  </div>
                  <div>
                    <span>Bedrooms · bathrooms · toilets</span>
                    <strong>
                      {bhkLabel(draft.bhk)} · {draft.bathrooms || "—"} · {draft.toilets || "—"}
                    </strong>
                  </div>
                  <div>
                    <span>Owner / ownership party</span>
                    <strong>{draft.ownerName.trim() || "Property owner"}</strong>
                  </div>
                  <div>
                    <span>Authorization</span>
                    <strong>Not yet verified</strong>
                  </div>
                  <div>
                    <span>Utilities &amp; amenities</span>
                    <strong>
                      {draft.amenities.length
                        ? draft.amenities.map(amenityLabel).join(", ")
                        : "Not specified"}
                    </strong>
                  </div>
                </div>

                <div className="lf-media-head">
                  <div>
                    <h3>Property photos</h3>
                    <p>
                      Add at least one photo. Click a card to upload or replace it. Videos will be
                      available when video hosting is approved.
                    </p>
                  </div>
                  <span className="lf-media-count">
                    {mediaCount}/{MEDIA_SLOT_COUNT} added
                  </span>
                </div>

                <div className="lf-media-grid">
                  {media.map((item, index) => {
                    const label = index === 0 ? "Cover photo" : `Photo ${index + 1}`;
                    return (
                      <div
                        className={`lf-media-card ${item ? "has-image" : ""} ${
                          mediaSlotErrors[index] || item?.status === "error" ? "has-error" : ""
                        }`}
                        key={index}
                      >
                        {item ? (
                          <>
                            <button
                              type="button"
                              className="lf-media-preview"
                              aria-label={`Replace ${label.toLowerCase()}: ${item.name}`}
                              onClick={() => openPicker(index)}
                              disabled={publishing}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img src={item.url} alt={`${label} preview: ${item.name}`} />
                              <span className="lf-media-replace" aria-hidden="true">
                                <ImageIcon width={14} height={14} />
                                Replace
                              </span>
                            </button>
                            {index === 0 && (
                              <span className="lf-media-cover">Cover</span>
                            )}
                            <span
                              className={`lf-media-status ${item.status}`}
                              role={item.status === "error" ? "alert" : "status"}
                            >
                              {item.status === "ready" && "Ready to upload"}
                              {item.status === "uploading" && "Uploading…"}
                              {item.status === "uploaded" && "Uploaded"}
                              {item.status === "error" && (item.error || "Upload failed")}
                            </span>
                            <button
                              type="button"
                              className="lf-media-remove"
                              aria-label={`Remove ${label.toLowerCase()}`}
                              onClick={() => removeMedia(index)}
                              disabled={publishing}
                            >
                              <TrashIcon width={15} height={15} />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            className="lf-media-empty"
                            aria-label={`Upload ${label.toLowerCase()}`}
                            onClick={() => openPicker(index)}
                            disabled={publishing}
                          >
                            <span className="lf-media-empty-icon" aria-hidden="true">
                              <PlusIcon width={20} height={20} />
                            </span>
                            <strong>{label}</strong>
                            <span>Click to upload</span>
                          </button>
                        )}

                        <input
                          ref={(element) => {
                            inputRefs.current[index] = element;
                          }}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          className="lf-file-input"
                          disabled={publishing}
                          tabIndex={-1}
                          aria-hidden="true"
                          onChange={(event) => handleFileChange(index, event)}
                        />
                        {mediaSlotErrors[index] && (
                          <p className="lf-media-slot-error" role="alert">
                            {mediaSlotErrors[index]}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              </>
            )}

            {error && (
              <p className="auth-alert auth-error lf-error" role="alert">
                {error}
              </p>
            )}

            <div className="lf-agent-marquee" role="status" aria-label="Agent listing information">
              <span className="lf-agent-marquee-icon" aria-hidden="true">
                <CheckShieldIcon width={15} height={15} />
              </span>
              <div className="lf-agent-marquee-window">
                <div className="lf-agent-marquee-track">
                  <span>
                    Agents can list for a landlord without a TrueStay account. The landlord&apos;s name is
                    optional.
                  </span>
                  <span aria-hidden="true">
                    Agents can list for a landlord without a TrueStay account. The landlord&apos;s name is
                    optional.
                  </span>
                </div>
              </div>
            </div>

            <div className="lf-actions">
              {step > 1 ? (
                <button type="button" className="btn btn-secondary" onClick={goBack}>
                  Back
                </button>
              ) : (
                <span aria-hidden="true" />
              )}

              {step < 4 ? (
                <button type="button" className="btn btn-primary" onClick={goNext} disabled={publishing}>
                  Continue
                  <ArrowRightIcon width={16} height={16} />
                </button>
              ) : (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handlePublish}
                  disabled={publishing || roleState !== "allowed"}
                >
                  {publishing ? "Publishing…" : "Publish now"}
                  {!publishing && <CheckIcon width={16} height={16} />}
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="lf-footnote">
          <CheckShieldIcon width={16} height={16} />
          Exact addresses stay private. Properties are published immediately; authorization and
          identity verification remain separate and may be completed later.
        </p>
      </section>

      <SiteFooter />
    </main>
  );
}
