import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  publishPropertyListing,
  type SupabaseEnv,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import {
  AD_TYPE_OPTIONS,
  AMENITY_GROUPS,
  BHK_OPTIONS,
  LISTING_STEPS,
  MEDIA_SLOT_COUNT,
  NIGERIAN_CITIES,
  NIGERIAN_STATES,
  OTHER_CITY_VALUE,
  PROPERTY_CATEGORY_OPTIONS,
  ROOM_COUNT_OPTIONS,
  adTypeLabel,
  amenityLabel,
  bedroomCount,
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
  listingImageValidationError,
  listingTitle,
  normalizeListingImageFile,
  propertyTypeForDraft,
  purposeForDraft,
  resolveCityName,
  resolveStateName,
  roomCount,
  roleCanManageProperties,
  stepValidationMessage,
  type ListingAdType,
  type ListingCategory,
  type ListingDraft,
  type ListingStep,
  type UserRole,
} from "@truestay/types";
import {
  nairaToMinorUnits,
  optionalNairaToMinorUnits,
  visibleHomeTypeOptions,
} from "./listing-helpers";

type MobileMediaItem = {
  name: string;
  url: string;
  file: File;
  status: "ready" | "uploading" | "uploaded" | "error";
  progress: number;
  error?: string;
};

type SubmitResult = {
  mode: "draft" | "published";
  slug: string;
  title: string;
};

type ListingFlowProps = {
  client: TrueStaySupabaseClient;
  activeRole: UserRole;
  userName?: string | null;
  storageEnv: SupabaseEnv;
  onBack: () => void;
  onDone: (result: SubmitResult) => void;
};

const STEP_HEADINGS: Record<ListingStep, string> = {
  1: "Choose a city",
  2: "Property type",
  3: "Details",
  4: "Photos",
  5: "Review",
};

function CheckMark() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  );
}

export function ListingFlow({
  client,
  activeRole,
  userName,
  storageEnv,
  onBack,
  onDone,
}: ListingFlowProps) {
  const [draft, setDraft] = useState<ListingDraft>(() => {
    const empty = createEmptyListingDraft();
    return activeRole === "landlord" && userName
      ? { ...empty, ownerName: userName }
      : empty;
  });
  const [step, setStep] = useState<ListingStep>(1);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<"draft" | "publish" | null>(null);
  const [submitted, setSubmitted] = useState<SubmitResult | null>(null);
  const [media, setMedia] = useState<(MobileMediaItem | null)[]>(() =>
    Array.from({ length: MEDIA_SLOT_COUNT }, () => null),
  );
  const [slotErrors, setSlotErrors] = useState<(string | null)[]>(() =>
    Array.from({ length: MEDIA_SLOT_COUNT }, () => null),
  );
  const createdUrls = useRef<Set<string>>(new Set());
  const savingRef = useRef(false);

  useEffect(() => {
    const activeUrls = new Set(
      media.flatMap((item) => (item ? [item.url] : [])),
    );
    const urls = createdUrls.current;
    urls.forEach((url) => {
      if (!activeUrls.has(url)) {
        URL.revokeObjectURL(url);
        urls.delete(url);
      }
    });
  }, [media]);

  useEffect(() => {
    const urls = createdUrls.current;
    return () => {
      urls.forEach((url) => URL.revokeObjectURL(url));
      urls.clear();
    };
  }, []);

  const homes = visibleHomeTypeOptions(draft.propertyCategory);
  const mediaCount = media.filter(Boolean).length;
  const publishing = saving !== null;
  const heading = STEP_HEADINGS[step];

  function updateDraft(patch: Partial<ListingDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    if (error) setError("");
  }

  function goNext() {
    if (!isStepValid(step, draft)) {
      setError(stepValidationMessage(step, draft));
      return;
    }
    setError("");
    setStep((current) => (current < 5 ? ((current + 1) as ListingStep) : current));
  }

  function goBack() {
    setError("");
    if (step > 1) {
      setStep((current) => (current - 1) as ListingStep);
    } else {
      onBack();
    }
  }

  async function handleFileChange(index: number, event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.item(0) ?? null;
    input.value = "";
    if (!file) return;

    const validationError = listingImageValidationError(file);
    if (validationError) {
      setSlotErrors((current) =>
        current.map((message, itemIndex) => (itemIndex === index ? validationError : message)),
      );
      return;
    }

    const normalized = normalizeListingImageFile(file);
    let url = "";
    try {
      url = URL.createObjectURL(normalized);
      createdUrls.current.add(url);
    } catch {
      try {
        url = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === "string"
              ? resolve(reader.result)
              : reject(new Error("unreadable"));
          reader.onerror = () => reject(new Error("unreadable"));
          reader.readAsDataURL(normalized);
        });
      } catch {
        setSlotErrors((current) =>
          current.map((message, itemIndex) =>
            itemIndex === index ? "Choose another image and try again." : message,
          ),
        );
        return;
      }
    }

    setMedia((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index
          ? {
              name: normalized.name,
              url,
              file: normalized,
              status: "ready",
              progress: 0,
            }
          : item,
      ),
    );
    setSlotErrors((current) =>
      current.map((message, itemIndex) => (itemIndex === index ? null : message)),
    );
    if (error) setError("");
  }

  function removeMedia(index: number) {
    setMedia((current) =>
      current.map((item, itemIndex) => (itemIndex === index ? null : item)),
    );
    setSlotErrors((current) =>
      current.map((message, itemIndex) => (itemIndex === index ? null : message)),
    );
  }

  async function saveListing(publish: boolean) {
    if (savingRef.current) return;

    if (!roleCanManageProperties(activeRole)) {
      setError("Switch to Agent or Landlord to save a property.");
      return;
    }

    for (const candidate of [1, 2, 3] as const) {
      if (!isStepValid(candidate, draft)) {
        setStep(candidate);
        setError(stepValidationMessage(candidate, draft));
        return;
      }
    }

    const photoItems = media.filter(
      (item): item is MobileMediaItem => item !== null,
    );
    if (publish && photoItems.length === 0) {
      setStep(4);
      setError("Add at least one photo to publish. Drafts can be saved without photos.");
      return;
    }
    if (slotErrors.some(Boolean)) {
      setStep(4);
      setError("Replace or remove any photo that could not be added.");
      return;
    }

    const priceMinor = nairaToMinorUnits(draft.expectedRent);
    const maintenanceMinor = optionalNairaToMinorUnits(draft.maintenance);
    if (priceMinor === null || !isPositiveNaira(draft.expectedRent)) {
      setStep(3);
      setError("Enter the price as a whole Naira amount greater than zero.");
      return;
    }
    if (maintenanceMinor === undefined) {
      setStep(3);
      setError("Maintenance should be a whole Naira amount, or left blank.");
      return;
    }

    setError("");
    savingRef.current = true;
    setSaving(publish ? "publish" : "draft");
    const photoSlotIndexes = media.flatMap((item, index) =>
      item ? [index] : [],
    );
    setMedia((current) =>
      current.map((item) =>
        item
          ? {
              ...item,
              status: "ready",
              progress: 0,
              error: undefined,
            }
          : null,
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
        latitude: draft.latitude,
        longitude: draft.longitude,
        amenitySlugs: draft.amenities,
        photos: photoItems.map((item) => item.file),
        publish,
        storageEnv,
        onPhotoUploadStateChange: (photoIndex, status, details) => {
          const slotIndex = photoSlotIndexes[photoIndex];
          if (slotIndex === undefined) return;
          setMedia((current) =>
            current.map((item, index) =>
              index === slotIndex && item
                ? {
                    ...item,
                    status: status === "failed" ? "error" : status,
                    progress:
                      details?.progress ??
                      (status === "uploaded" ? 100 : item.progress),
                    error: details?.error,
                  }
                : item,
            ),
          );
        },
      });
      setSubmitted({
        mode: publish ? "published" : "draft",
        slug: result.slug,
        title: listingTitle(draft),
      });
    } catch (publishError) {
      setStep(publish && photoItems.length === 0 ? 4 : 5);
      setError(
        publishError instanceof Error
          ? publishError.message
          : `We couldn't ${publish ? "publish" : "save"} your property. Please try again.`,
      );
    } finally {
      savingRef.current = false;
      setSaving(null);
    }
  }

  if (submitted) {
    const published = submitted.mode === "published";
    return (
      <main className="mobile-listing">
        <div className="m-lf-scroll">
          <div className="m-lf-success">
            <span className="m-lf-success-icon" aria-hidden="true">
              <CheckMark />
            </span>
            <p className="m-lf-eyebrow">{published ? "LIVE ON TRUESTAY" : "PRIVATE DRAFT"}</p>
            <h1>{published ? "Listing published" : "Draft saved"}</h1>
            <p className="m-lf-success-title">{submitted.title}</p>
            <p className="m-lf-success-note">
              {published
                ? "Your property is now visible in public search. Authorization remains unverified until reviewed."
                : "Only your account can see this draft. It is not in public search."}
            </p>
          </div>
        </div>
        <footer className="m-lf-footer m-lf-footer-single">
          <button
            type="button"
            className="m-lf-primary"
            onClick={() => onDone(submitted)}
          >
            Back to home
          </button>
        </footer>
      </main>
    );
  }

  return (
    <main className="mobile-listing">
      <div className="m-lf-scroll">
        <header className="m-lf-topbar">
          <button
            type="button"
            className="m-lf-back"
            onClick={goBack}
            disabled={publishing}
            aria-label={step > 1 ? "Previous step" : "Close listing flow"}
          >
            ←
          </button>
          <div className="m-lf-topbar-copy">
            <span>Step {step} of 5</span>
            <strong>New listing</strong>
          </div>
        </header>

        <ol className="m-lf-progress" aria-label="Listing progress">
          {LISTING_STEPS.map((item) => (
            <li
              key={item.id}
              className={`${item.id === step ? "current" : ""} ${
                item.id < step ? "complete" : ""
              }`}
              aria-current={item.id === step ? "step" : undefined}
            >
              <span className="m-lf-progress-label">{item.label}</span>
            </li>
          ))}
        </ol>

        <div className="m-lf-body">
          <h1 className="m-lf-heading">{heading}</h1>

          {step === 1 && (
            <>
              <div className="m-lf-city-grid" role="group" aria-label="Select city">
                {NIGERIAN_CITIES.map((city) => {
                  const selected = draft.city === city.value;
                  return (
                    <button
                      key={city.value}
                      type="button"
                      className={`m-lf-city ${selected ? "selected" : ""}`}
                      aria-pressed={selected}
                      onClick={() => updateDraft({ city: city.value, otherCity: "" })}
                    >
                      <span>
                        <strong>{city.label}</strong>
                        <small>{city.state}</small>
                      </span>
                      {selected && (
                        <span className="m-lf-choice-check" aria-hidden="true">
                          <CheckMark />
                        </span>
                      )}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={`m-lf-city ${draft.city === OTHER_CITY_VALUE ? "selected" : ""}`}
                  aria-pressed={draft.city === OTHER_CITY_VALUE}
                  onClick={() => updateDraft({ city: OTHER_CITY_VALUE })}
                >
                  <span>
                    <strong>Other city</strong>
                    <small>Anywhere in Nigeria</small>
                  </span>
                  {draft.city === OTHER_CITY_VALUE && (
                    <span className="m-lf-choice-check" aria-hidden="true">
                      <CheckMark />
                    </span>
                  )}
                </button>
              </div>

              {draft.city === OTHER_CITY_VALUE && (
                <div className="m-lf-field-grid">
                  <label className="m-lf-field">
                    City name
                    <input
                      type="text"
                      value={draft.otherCity}
                      maxLength={60}
                      placeholder="City"
                      onChange={(event) => updateDraft({ otherCity: event.target.value })}
                    />
                  </label>
                  <label className="m-lf-field">
                    State
                    <select
                      value={draft.otherState}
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
              <section className="m-lf-section">
                <h2>Property category</h2>
                <div className="m-lf-option-grid" role="group" aria-label="Property category">
                  {PROPERTY_CATEGORY_OPTIONS.map((option) => {
                    const selected = draft.propertyCategory === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={`m-lf-option ${selected ? "selected" : ""}`}
                        aria-pressed={selected}
                        onClick={() =>
                          updateDraft({
                            propertyCategory: option.value as ListingCategory,
                            homeType: option.value === "land" ? "land-plot" : "",
                            bhk: option.value === "land" ? "na" : "",
                            bathrooms: option.value === "land" ? "0" : "",
                            toilets: option.value === "land" ? "0" : "",
                          })
                        }
                      >
                        <strong>{option.label}</strong>
                        {selected && (
                          <span className="m-lf-choice-check" aria-hidden="true">
                            <CheckMark />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="m-lf-section">
                <h2>Offer type</h2>
                <div className="m-lf-option-grid" role="group" aria-label="Offer type">
                  {AD_TYPE_OPTIONS.map((option) => {
                    const selected = draft.adType === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        className={`m-lf-option ${selected ? "selected" : ""}`}
                        aria-pressed={selected}
                        disabled={!draft.propertyCategory}
                        onClick={() => updateDraft({ adType: option.value as ListingAdType })}
                      >
                        <strong>{option.label}</strong>
                        {selected && (
                          <span className="m-lf-choice-check" aria-hidden="true">
                            <CheckMark />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}

          {step === 3 && (
            <>
              <div className="m-lf-field-grid">
                <label className="m-lf-field">
                  Home type
                  <select
                    value={draft.homeType}
                    onChange={(event) => updateDraft({ homeType: event.target.value })}
                  >
                    <option value="">Select</option>
                    {homes.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="m-lf-field">
                  Bedrooms
                  <select
                    value={draft.bhk}
                    onChange={(event) => updateDraft({ bhk: event.target.value })}
                  >
                    <option value="">Select</option>
                    {BHK_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="m-lf-field">
                  Bathrooms
                  <select
                    value={draft.bathrooms}
                    onChange={(event) => updateDraft({ bathrooms: event.target.value })}
                  >
                    <option value="">Select</option>
                    {ROOM_COUNT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="m-lf-field">
                  Toilets
                  <select
                    value={draft.toilets}
                    onChange={(event) => updateDraft({ toilets: event.target.value })}
                  >
                    <option value="">Select</option>
                    {ROOM_COUNT_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="m-lf-field-grid">
                <label className="m-lf-field">
                  Property name <span>Optional</span>
                  <input
                    type="text"
                    value={draft.apartmentName}
                    maxLength={80}
                    placeholder="e.g. Green Park Estate"
                    onChange={(event) => updateDraft({ apartmentName: event.target.value })}
                  />
                </label>
                <label className="m-lf-field">
                  Area <span>Optional</span>
                  <input
                    type="text"
                    value={draft.area}
                    maxLength={100}
                    placeholder="e.g. Lekki Phase 1"
                    onChange={(event) => updateDraft({ area: event.target.value })}
                  />
                </label>
                <label className="m-lf-field m-lf-field-wide">
                  Exact address <span>Private</span>
                  <input
                    type="text"
                    value={draft.exactAddress}
                    maxLength={200}
                    placeholder="Street and building number"
                    autoComplete="street-address"
                    onChange={(event) => updateDraft({ exactAddress: event.target.value })}
                  />
                </label>
                <label className="m-lf-field">
                  {purposeForDraft(draft) === "rent" ? "Rent (₦)" : "Sale price (₦)"}
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={formatNairaInput(draft.expectedRent)}
                    placeholder="2,500,000"
                    onChange={(event) =>
                      updateDraft({ expectedRent: digitsOnly(event.target.value) })
                    }
                  />
                </label>
                <label className="m-lf-field">
                  Maintenance (₦) <span>Optional</span>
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
                </label>
                <label className="m-lf-field m-lf-field-wide">
                  Owner name <span>Optional</span>
                  <input
                    type="text"
                    value={draft.ownerName}
                    maxLength={200}
                    placeholder="Landlord or ownership party"
                    onChange={(event) => updateDraft({ ownerName: event.target.value })}
                  />
                </label>
              </div>

              <section className="m-lf-section">
                <h2>Amenities</h2>
                {AMENITY_GROUPS.map((group) => (
                  <div className="m-lf-amenity-group" key={group.label}>
                    <p>{group.label}</p>
                    <div className="m-lf-chips" role="group" aria-label={group.label}>
                      {group.options.map((option) => {
                        const selected = draft.amenities.includes(option.slug);
                        return (
                          <button
                            key={option.slug}
                            type="button"
                            className={`m-lf-chip ${selected ? "selected" : ""}`}
                            aria-pressed={selected}
                            onClick={() =>
                              updateDraft({
                                amenities: selected
                                  ? draft.amenities.filter((slug) => slug !== option.slug)
                                  : [...draft.amenities, option.slug],
                              })
                            }
                          >
                            {option.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </section>
            </>
          )}

          {step === 4 && (
            <>
              <p className="m-lf-hint">
                {mediaCount}/{MEDIA_SLOT_COUNT} photos · at least 1 to publish
              </p>
              <div className="m-lf-photo-grid">
                {media.map((item, index) => {
                  const label = index === 0 ? "Cover photo" : `Photo ${index + 1}`;
                  return (
                    <div
                      className={`m-lf-photo ${item ? "has-image" : ""} ${
                        slotErrors[index] || item?.status === "error" ? "has-error" : ""
                      }`}
                      key={index}
                    >
                      {item ? (
                        <>
                          <img src={item.url} alt={`${label}: ${item.name}`} />
                          {index === 0 && <span className="m-lf-cover">Cover</span>}
                          {item.status === "uploading" && (
                            <span className="m-lf-photo-progress" role="status">
                              {item.progress}%
                            </span>
                          )}
                          <label className="m-lf-photo-replace">
                            <input
                              type="file"
                              accept="image/*"
                              disabled={publishing}
                              onChange={(event) => void handleFileChange(index, event)}
                            />
                            Replace
                          </label>
                          <button
                            type="button"
                            className="m-lf-photo-remove"
                            aria-label={`Remove ${label.toLowerCase()}`}
                            disabled={publishing}
                            onClick={() => removeMedia(index)}
                          >
                            ×
                          </button>
                        </>
                      ) : (
                        <label className="m-lf-photo-empty">
                          <input
                            type="file"
                            accept="image/*"
                            disabled={publishing}
                            onChange={(event) => void handleFileChange(index, event)}
                          />
                          <span aria-hidden="true">+</span>
                          <strong>{label}</strong>
                        </label>
                      )}
                      {(slotErrors[index] || item?.error) && (
                        <p className="m-lf-photo-error" role="alert">
                          {slotErrors[index] || item?.error}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <dl className="m-lf-summary">
                <div>
                  <dt>Location</dt>
                  <dd>
                    {[resolveCityName(draft), resolveStateName(draft)].filter(Boolean).join(", ")}
                  </dd>
                </div>
                <div>
                  <dt>Type</dt>
                  <dd>
                    {categoryLabel(draft.propertyCategory)} · {adTypeLabel(draft.adType)}
                  </dd>
                </div>
                <div>
                  <dt>Home</dt>
                  <dd>
                    {homeTypeLabel(draft.homeType)} · {bhkLabel(draft.bhk)}
                  </dd>
                </div>
                <div>
                  <dt>{purposeForDraft(draft) === "rent" ? "Rent" : "Price"}</dt>
                  <dd>{formatNaira(draft.expectedRent)}</dd>
                </div>
                {draft.maintenance && (
                  <div>
                    <dt>Maintenance</dt>
                    <dd>{formatNaira(draft.maintenance)}</dd>
                  </div>
                )}
                <div>
                  <dt>Owner</dt>
                  <dd>{draft.ownerName.trim() || "Property owner"}</dd>
                </div>
                <div>
                  <dt>Photos</dt>
                  <dd>
                    {mediaCount} of {MEDIA_SLOT_COUNT}
                  </dd>
                </div>
                <div>
                  <dt>Amenities</dt>
                  <dd>
                    {draft.amenities.length
                      ? draft.amenities.map(amenityLabel).join(", ")
                      : "None selected"}
                  </dd>
                </div>
              </dl>

              {mediaCount > 0 && (
                <div className="m-lf-review-photos" aria-label="Listing photos">
                  {media.map((item, index) =>
                    item ? (
                      <img
                        key={index}
                        src={item.url}
                        alt={`Property photo ${index + 1}: ${item.name}`}
                      />
                    ) : null,
                  )}
                </div>
              )}
            </>
          )}

          {error && (
            <p className="m-lf-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>

      <footer className="m-lf-footer">
        {step < 5 ? (
          <button
            type="button"
            className="m-lf-primary"
            onClick={goNext}
            disabled={publishing}
          >
            {step === 4 ? "Review listing" : "Continue"}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="m-lf-secondary"
              onClick={() => void saveListing(false)}
              disabled={publishing}
            >
              {saving === "draft" ? "Saving…" : "Save draft"}
            </button>
            <button
              type="button"
              className="m-lf-primary"
              onClick={() => void saveListing(true)}
              disabled={publishing}
            >
              {saving === "publish" ? "Publishing…" : "Publish now"}
            </button>
          </>
        )}
      </footer>
    </main>
  );
}
