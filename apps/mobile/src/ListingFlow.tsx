import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  getManagedPropertySummary,
  publishPropertyListing,
  type ManagedPropertySummary,
  type SupabaseEnv,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import {
  ADDITIONAL_FEE_BASES,
  ADDITIONAL_FEE_FREQUENCIES,
  ADDITIONAL_FEE_TYPES,
  AD_TYPE_OPTIONS,
  AMENITY_GROUPS,
  BHK_OPTIONS,
  HOME_TYPE_OPTIONS,
  LISTING_STEPS,
  MAX_ADDITIONAL_FEES,
  MEDIA_SLOT_COUNT,
  NIGERIAN_CITIES,
  NIGERIAN_STATES,
  OTHER_CITY_VALUE,
  PROPERTY_CATEGORY_OPTIONS,
  ROOM_COUNT_OPTIONS,
  additionalFeeDisplay,
  additionalFeeValidationError,
  amenityLabel,
  bhkLabel,
  categoryLabel,
  createAdditionalFeeDraft,
  createEmptyListingDraft,
  digitsOnly,
  formatMinorUnits,
  formatNaira,
  formatNairaInput,
  isPositiveNaira,
  isStepValid,
  listingFinancialBreakdown,
  listingImageValidationError,
  listingTitle,
  normalizeListingImageFile,
  propertyTypeForDraft,
  purposeForDraft,
  resolveCityName,
  resolveStateName,
  roleCanManageProperties,
  stepValidationMessage,
  type AdditionalFeeDraft,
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
import { CustomSelect } from "./CustomSelect";
import { LocationPicker } from "./LocationPicker";
import { TermsView } from "./TermsView";

type MobileMediaItem = {
  name: string;
  url: string;
  file: File;
  status: "ready" | "uploading" | "uploaded" | "error";
  progress: number;
  error?: string;
};

export type SubmitResult = {
  propertyId: string;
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
  onViewProperty?: (slug: string) => void;
  onGoWorkspace?: () => void;
};

function CheckMark() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m5 12.5 4.5 4.5L19 7" />
    </svg>
  );
}

function Spinner() {
  return <span className="m-lf-spinner" aria-hidden="true" />;
}

export function ListingFlow({
  client,
  activeRole,
  userName,
  storageEnv,
  onBack,
  onDone,
  onViewProperty,
  onGoWorkspace,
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
  const [lastSaveAction, setLastSaveAction] = useState<"draft" | "publish" | null>(null);
  const [submitted, setSubmitted] = useState<SubmitResult | null>(null);
  const [termsOpen, setTermsOpen] = useState(false);
  const [summary, setSummary] = useState<ManagedPropertySummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const [media, setMedia] = useState<(MobileMediaItem | null)[]>(() =>
    Array.from({ length: MEDIA_SLOT_COUNT }, () => null),
  );
  const [slotErrors, setSlotErrors] = useState<(string | null)[]>(() =>
    Array.from({ length: MEDIA_SLOT_COUNT }, () => null),
  );
  const createdUrls = useRef<Set<string>>(new Set());
  const savingRef = useRef(false);

  useEffect(() => {
    const activeUrls = new Set(media.flatMap((item) => (item ? [item.url] : [])));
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
  const currentStep = LISTING_STEPS[step - 1];
  const breakdown = listingFinancialBreakdown(draft);

  function updateDraft(patch: Partial<ListingDraft>) {
    setDraft((current) => ({ ...current, ...patch }));
    if (error) setError("");
  }

  function updateFee(feeId: string, patch: Partial<AdditionalFeeDraft>) {
    updateDraft({
      additionalFees: draft.additionalFees.map((fee) =>
        fee.id === feeId ? { ...fee, ...patch } : fee,
      ),
    });
  }

  function addFee() {
    if (draft.additionalFees.length >= MAX_ADDITIONAL_FEES) {
      setError(`You can add up to ${MAX_ADDITIONAL_FEES} additional property fees.`);
      return;
    }
    updateDraft({ additionalFees: [...draft.additionalFees, createAdditionalFeeDraft()] });
  }

  function removeFee(feeId: string) {
    updateDraft({ additionalFees: draft.additionalFees.filter((fee) => fee.id !== feeId) });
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

  async function loadSummary(propertyId: string) {
    setSummaryLoading(true);
    setSummaryError("");
    try {
      setSummary(await getManagedPropertySummary(client, propertyId));
    } catch (loadError) {
      setSummaryError(
        loadError instanceof Error
          ? `Saved, but the full summary could not be refreshed: ${loadError.message}`
          : "Saved, but the full summary could not be refreshed.",
      );
    } finally {
      setSummaryLoading(false);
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
            typeof reader.result === "string" ? resolve(reader.result) : reject(new Error("unreadable"));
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
          ? { name: normalized.name, url, file: normalized, status: "ready", progress: 0 }
          : item,
      ),
    );
    setSlotErrors((current) =>
      current.map((message, itemIndex) => (itemIndex === index ? null : message)),
    );
    if (error) setError("");
  }

  function removeMedia(index: number) {
    setMedia((current) => current.map((item, itemIndex) => (itemIndex === index ? null : item)));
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

    const photoItems = media.filter((item): item is MobileMediaItem => item !== null);
    if (publish && photoItems.length === 0) {
      setStep(5);
      setError("Add at least one photo to publish. Drafts can be saved without photos.");
      return;
    }
    if (slotErrors.some(Boolean)) {
      setStep(5);
      setError("Replace or remove any photo that could not be added.");
      return;
    }
    if (publish && !draft.declarationAccepted) {
      setStep(5);
      setError("Confirm the publication declaration before publishing your property.");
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
    if (draft.inspectionFeeAvailable && !draft.inspectionFee.trim()) {
      setStep(3);
      setError("Enter the inspection fee or turn off inspection-fee availability.");
      return;
    }
    for (const fee of draft.additionalFees) {
      const feeError = additionalFeeValidationError(fee);
      if (feeError) {
        setStep(3);
        setError(feeError);
        return;
      }
    }

    setError("");
    setLastSaveAction(publish ? "publish" : "draft");
    savingRef.current = true;
    setSaving(publish ? "publish" : "draft");
    const photoSlotIndexes = media.flatMap((item, index) => (item ? [index] : []));
    setMedia((current) =>
      current.map((item) =>
        item ? { ...item, status: "ready", progress: 0, error: undefined } : null,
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
        description: `${listingTitle(draft)}. Located in ${
          draft.area.trim() ? `${draft.area.trim()}, ` : ""
        }${resolveCityName(draft)}, ${resolveStateName(draft)}.${
          draft.amenities.length
            ? ` Features include ${draft.amenities.map(amenityLabel).join(", ")}.`
            : ""
        }`,
        priceMinor,
        maintenanceFeeMinor: maintenanceMinor,
        inspectionFeeAvailable: draft.inspectionFeeAvailable,
        inspectionFeeMinor: draft.inspectionFeeAvailable ? Number(BigInt(draft.inspectionFee) * 100n) : 0,
        bedrooms: draft.bhk === "na" ? null : Number(draft.bhk.replace("+", "")) || null,
        bathrooms: draft.bathrooms === "0" ? 0 : Number(draft.bathrooms) || null,
        toilets: draft.toilets === "0" ? 0 : Number(draft.toilets) || null,
        state: resolveStateName(draft),
        city: resolveCityName(draft),
        area: draft.area.trim() || null,
        exactAddress: draft.exactAddress,
        latitude: draft.latitude,
        longitude: draft.longitude,
        amenitySlugs: draft.amenities,
        additionalFees: draft.additionalFees,
        declarationAccepted: publish ? draft.declarationAccepted : false,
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
                    progress: details?.progress ?? (status === "uploaded" ? 100 : item.progress),
                    error: details?.error,
                  }
                : item,
            ),
          );
        },
      });
      const resultValue: SubmitResult = {
        propertyId: result.id,
        mode: publish ? "published" : "draft",
        slug: result.slug,
        title: listingTitle(draft),
      };
      setSubmitted(resultValue);
      setSummary(null);
      await loadSummary(result.id);
    } catch (publishError) {
      setStep(5);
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
    const property = summary?.property;
    return (
      <main className="mobile-listing">
        <div className="m-lf-scroll">
          <div className="m-lf-success">
            <span className="m-lf-success-icon" aria-hidden="true">
              <CheckMark />
            </span>
            <p className="m-lf-eyebrow">{published ? "LIVE ON TRUESTAY" : "PRIVATE DRAFT"}</p>
            <h1>{published ? "Your property is now live on TrueStay." : "Your property draft is saved."}</h1>
            <p className="m-lf-success-title">{property?.title ?? submitted.title}</p>
            <p className="m-lf-success-note">
              {published
                ? "Your listing is publicly available in property search. Publishing does not verify your identity or property authorization."
                : "Only your account can see this draft. It is not in public search."}
            </p>

            {summaryLoading && <p className="m-lf-hint" role="status">Refreshing saved listing…</p>}
            {summaryError && (
              <div className="m-lf-error" role="alert">
                <span>{summaryError}</span>
                <button
                  type="button"
                  className="m-lf-secondary"
                  onClick={() => void loadSummary(submitted.propertyId)}
                >
                  Retry
                </button>
              </div>
            )}

            {summary ? (
              <dl className="m-lf-summary">
                <div><dt>Status</dt><dd>{summary.property.status.replaceAll("_", " ")}</dd></div>
                <div>
                  <dt>Location</dt>
                  <dd>{[summary.property.area, summary.property.city, summary.property.state].filter(Boolean).join(", ")}</dd>
                </div>
                <div>
                  <dt>Property</dt>
                  <dd>{summary.property.property_type.replaceAll("_", " ")} · {summary.property.purpose === "rent" ? "Rent" : "Sale"}</dd>
                </div>
                <div><dt>Price</dt><dd>{formatMinorUnits(summary.property.price_minor)}</dd></div>
                {summary.property.maintenance_fee_minor !== null && (
                  <div><dt>Maintenance</dt><dd>{formatMinorUnits(summary.property.maintenance_fee_minor)}</dd></div>
                )}
                <div>
                  <dt>Beds · baths · toilets</dt>
                  <dd>{summary.property.bedrooms ?? "—"} · {summary.property.bathrooms ?? "—"} · {summary.property.toilets ?? "—"}</dd>
                </div>
                <div>
                  <dt>Exact address (private)</dt>
                  <dd>{summary.privateDetails?.exact_address ?? "Not saved"}</dd>
                </div>
                <div>
                  <dt>Coordinates</dt>
                  <dd>
                    {summary.privateDetails?.latitude != null && summary.privateDetails?.longitude != null
                      ? `${summary.privateDetails.latitude.toFixed(6)}, ${summary.privateDetails.longitude.toFixed(6)}`
                      : "No pin selected"}
                  </dd>
                </div>
                <div><dt>Photos</dt><dd>{summary.media.length} saved</dd></div>
                <div>
                  <dt>Amenities</dt>
                  <dd>{summary.amenities.length ? summary.amenities.map((item) => item.name).join(", ") : "Not specified"}</dd>
                </div>
                {breakdown.maintenanceFeeMinor !== null && (
                  <div><dt>Maintenance (recurring)</dt><dd>{formatMinorUnits(breakdown.maintenanceFeeMinor)}</dd></div>
                )}
                <div>
                  <dt>Additional property fees</dt>
                  <dd>
                    {summary.fees.length
                      ? summary.fees
                          .map((fee) =>
                            fee.amount_basis === "percentage"
                              ? `${fee.custom_label ?? fee.fee_type} (${(fee.percentage_basis_points ?? 0) / 100}% · ${fee.frequency.replaceAll("_", " ")})`
                              : `${fee.custom_label ?? fee.fee_type} (${formatMinorUnits(fee.amount_minor ?? 0)} · ${fee.frequency.replaceAll("_", " ")})`,
                          )
                          .join("; ")
                      : "None added"}
                  </dd>
                </div>
                <div>
                  <dt>Declaration</dt>
                  <dd>
                    {summary.declaration
                      ? `Accepted · ${summary.declaration.declaration_version}`
                      : published
                        ? "Recorded"
                        : "Not required for draft"}
                  </dd>
                </div>
              </dl>
            ) : (
              !summaryLoading && (
                <dl className="m-lf-summary">
                  <div><dt>Title</dt><dd>{submitted.title}</dd></div>
                  <div><dt>Status</dt><dd>{published ? "Published" : "Draft (private)"}</dd></div>
                  <div><dt>Price</dt><dd>{formatNaira(draft.expectedRent)}</dd></div>
                </dl>
              )
            )}

            {summary && summary.media.some((item) => item.url) && (
              <div className="m-lf-review-photos" aria-label="Saved listing photos">
                {summary.media.map((item) => item.url ? (
                  item.media_type === "video" ? (
                    <video key={item.id} src={item.url} controls playsInline preload="metadata" aria-label="Saved property video" />
                  ) : <img key={item.id} src={item.url} alt="Saved property photo" />
                ) : null)}
              </div>
            )}

            <div className="m-lf-success-actions">
              {published && onViewProperty && (
                <button type="button" className="m-lf-secondary" onClick={() => onViewProperty(submitted.slug)}>
                  View live property
                </button>
              )}
              <button
                type="button"
                className="m-lf-primary"
                onClick={() => (onGoWorkspace ? onGoWorkspace() : onDone(submitted))}
              >
                Go to workspace
              </button>
              <button type="button" className="m-lf-secondary" onClick={() => onDone(submitted)}>
                Back to home
              </button>
            </div>
          </div>
        </div>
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
              className={`${item.id === step ? "current" : ""} ${item.id < step ? "complete" : ""}`}
              aria-current={item.id === step ? "step" : undefined}
            >
              <span className="m-lf-progress-label">{item.label}</span>
            </li>
          ))}
        </ol>

        <div className="m-lf-body">
          <h1 className="m-lf-heading">{currentStep.title}</h1>
          <p className="m-lf-hint">{currentStep.description}</p>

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
                      <span><strong>{city.label}</strong><small>{city.state}</small></span>
                      {selected && <span className="m-lf-choice-check" aria-hidden="true"><CheckMark /></span>}
                    </button>
                  );
                })}
                <button
                  type="button"
                  className={`m-lf-city ${draft.city === OTHER_CITY_VALUE ? "selected" : ""}`}
                  aria-pressed={draft.city === OTHER_CITY_VALUE}
                  onClick={() => updateDraft({ city: OTHER_CITY_VALUE })}
                >
                  <span><strong>Other city</strong><small>Anywhere in Nigeria</small></span>
                  {draft.city === OTHER_CITY_VALUE && (
                    <span className="m-lf-choice-check" aria-hidden="true"><CheckMark /></span>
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
                  <div className="m-lf-field">
                    <label htmlFor="m-lf-other-state">State</label>
                    <CustomSelect
                      id="m-lf-other-state"
                      ariaLabel="State"
                      value={draft.otherState}
                      onChange={(otherState) => updateDraft({ otherState })}
                      placeholder="Select state"
                      options={NIGERIAN_STATES.map((state) => ({ value: state, label: state }))}
                    />
                  </div>
                </div>
              )}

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
                        <small>{option.description}</small>
                        {selected && <span className="m-lf-choice-check" aria-hidden="true"><CheckMark /></span>}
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
                        {selected && <span className="m-lf-choice-check" aria-hidden="true"><CheckMark /></span>}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="m-lf-section">
                <h2>Location &amp; map pin</h2>
                <LocationPicker
                  address={draft.exactAddress}
                  latitude={draft.latitude}
                  longitude={draft.longitude}
                  areaHint={[draft.area, resolveCityName(draft), resolveStateName(draft)].filter(Boolean).join(", ")}
                  onAddressChange={(exactAddress) => updateDraft({ exactAddress })}
                  onCoordinatesChange={(latitude, longitude) => updateDraft({ latitude, longitude })}
                />
              </section>
            </>
          )}

          {step === 2 && (
            <>
              <div className="m-lf-field-grid">
                <div className="m-lf-field">
                  <label htmlFor="m-lf-home-type">Home type</label>
                  <CustomSelect
                    id="m-lf-home-type"
                    ariaLabel="Home type"
                    value={draft.homeType}
                    onChange={(homeType) => updateDraft({ homeType })}
                    placeholder="Select home type"
                    options={homes.map((option) => ({ value: option.value, label: option.label }))}
                  />
                </div>
                <div className="m-lf-field">
                  <label htmlFor="m-lf-bhk">Bedrooms</label>
                  <CustomSelect
                    id="m-lf-bhk"
                    ariaLabel="Bedrooms"
                    value={draft.bhk}
                    onChange={(bhk) => updateDraft({ bhk })}
                    placeholder="Select bedrooms"
                    options={BHK_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
                  />
                </div>
                <div className="m-lf-field">
                  <label htmlFor="m-lf-bathrooms">Bathrooms</label>
                  <CustomSelect
                    id="m-lf-bathrooms"
                    ariaLabel="Bathrooms"
                    value={draft.bathrooms}
                    onChange={(bathrooms) => updateDraft({ bathrooms })}
                    placeholder="Select bathrooms"
                    options={ROOM_COUNT_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
                  />
                </div>
                <div className="m-lf-field">
                  <label htmlFor="m-lf-toilets">Toilets</label>
                  <CustomSelect
                    id="m-lf-toilets"
                    ariaLabel="Toilets"
                    value={draft.toilets}
                    onChange={(toilets) => updateDraft({ toilets })}
                    placeholder="Select toilets"
                    options={ROOM_COUNT_OPTIONS.map((option) => ({ value: option.value, label: option.label }))}
                  />
                </div>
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
                  Area / neighbourhood <span>Public</span>
                  <input
                    type="text"
                    value={draft.area}
                    maxLength={100}
                    placeholder="e.g. Lekki Phase 1"
                    onChange={(event) => updateDraft({ area: event.target.value })}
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
              <p className="m-lf-hint">Exact address and map pin stay private. Identity verification and property authorization are reviewed separately.</p>
            </>
          )}

          {step === 3 && (
            <>
              <div className="m-lf-field-grid">
                <label className="m-lf-field">
                  {purposeForDraft(draft) === "rent" ? "Expected rent (₦)" : "Sale price (₦)"}
                  <input
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    value={formatNairaInput(draft.expectedRent)}
                    placeholder="2,500,000"
                    onChange={(event) => updateDraft({ expectedRent: digitsOnly(event.target.value) })}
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
                    onChange={(event) => updateDraft({ maintenance: digitsOnly(event.target.value) })}
                  />
                </label>
              </div>

              <section className="m-lf-section m-lf-fees">
                <h2>Inspection booking fee</h2>
                <p className="m-lf-hint">Choose whether tenants pay an inspection fee to the listing manager. TrueStay's separate fixed ₦1,000 commission is added after the appointment is accepted.</p>
                <label className="m-lf-check-row">
                  <input type="checkbox" checked={draft.inspectionFeeAvailable} disabled={publishing} onChange={(event) => updateDraft({ inspectionFeeAvailable: event.target.checked, inspectionFee: event.target.checked ? draft.inspectionFee : "" })} />
                  Inspection fee is available for this property
                </label>
                {draft.inspectionFeeAvailable ? (
                  <label className="m-lf-field">
                    Inspection fee (₦)
                    <input type="text" inputMode="numeric" autoComplete="off" value={formatNairaInput(draft.inspectionFee)} placeholder="5,000" disabled={publishing} onChange={(event) => updateDraft({ inspectionFee: digitsOnly(event.target.value) })} />
                  </label>
                ) : <p className="m-lf-hint">No property inspection fee will be charged. The tenant will only pay the TrueStay commission of ₦1,000.</p>}
                <div className="m-lf-section-head">
                  <div>
                    <h2>Additional Property Fees</h2>
                    <p className="m-lf-hint">Property fees such as agency, legal, caution or estate fees. These are not TrueStay platform fees.</p>
                  </div>
                  <button
                    type="button"
                    className="m-lf-secondary"
                    onClick={addFee}
                    disabled={publishing || draft.additionalFees.length >= MAX_ADDITIONAL_FEES}
                  >
                    + Add fee
                  </button>
                </div>
                {draft.additionalFees.length === 0 && (
                  <p className="m-lf-hint">No additional property fees added.</p>
                )}
                {draft.additionalFees.map((fee, index) => (
                  <div className="m-lf-fee-card" key={fee.id}>
                    <div className="m-lf-fee-head">
                      <strong>Fee {index + 1}</strong>
                      <button
                        type="button"
                        className="m-lf-photo-remove"
                        aria-label={`Remove fee ${index + 1}`}
                        onClick={() => removeFee(fee.id)}
                        disabled={publishing}
                      >
                        ×
                      </button>
                    </div>
                    <div className="m-lf-field-grid">
                      <div className="m-lf-field">
                        <label htmlFor={`m-lf-fee-type-${fee.id}`}>Fee type</label>
                        <CustomSelect
                          id={`m-lf-fee-type-${fee.id}`}
                          ariaLabel={`Fee ${index + 1} type`}
                          value={fee.type}
                          onChange={(value) => updateFee(fee.id, { type: value as AdditionalFeeDraft["type"] })}
                          options={ADDITIONAL_FEE_TYPES.map((option) => ({ value: option.value, label: option.label }))}
                        />
                      </div>
                      {fee.type === "other" && (
                        <label className="m-lf-field">
                          Custom fee name
                          <input
                            type="text"
                            value={fee.customLabel}
                            maxLength={80}
                            placeholder="e.g. Refuse levy"
                            onChange={(event) => updateFee(fee.id, { customLabel: event.target.value })}
                          />
                        </label>
                      )}
                      <div className="m-lf-field">
                        <label htmlFor={`m-lf-fee-basis-${fee.id}`}>Amount or percentage</label>
                        <CustomSelect
                          id={`m-lf-fee-basis-${fee.id}`}
                          ariaLabel={`Fee ${index + 1} basis`}
                          value={fee.basis}
                          onChange={(value) => updateFee(fee.id, { basis: value as AdditionalFeeDraft["basis"], amount: "" })}
                          options={ADDITIONAL_FEE_BASES.map((option) => ({ value: option.value, label: option.label }))}
                        />
                      </div>
                      <label className="m-lf-field">
                        {fee.basis === "percentage" ? "Percentage (%)" : "Amount (₦)"}
                        <input
                          type="text"
                          inputMode={fee.basis === "percentage" ? "decimal" : "numeric"}
                          value={fee.basis === "fixed" ? formatNairaInput(fee.amount) : fee.amount}
                          placeholder={fee.basis === "percentage" ? "10" : "100,000"}
                          onChange={(event) =>
                            updateFee(fee.id, {
                              amount:
                                fee.basis === "fixed"
                                  ? digitsOnly(event.target.value)
                                  : event.target.value.replace(/[^\d.]/g, ""),
                            })
                          }
                        />
                      </label>
                      <div className="m-lf-field">
                        <label htmlFor={`m-lf-fee-frequency-${fee.id}`}>Frequency / basis</label>
                        <CustomSelect
                          id={`m-lf-fee-frequency-${fee.id}`}
                          ariaLabel={`Fee ${index + 1} frequency`}
                          value={fee.frequency}
                          onChange={(value) => updateFee(fee.id, { frequency: value as AdditionalFeeDraft["frequency"] })}
                          options={ADDITIONAL_FEE_FREQUENCIES.map((option) => ({ value: option.value, label: option.label }))}
                        />
                      </div>
                      <label className="m-lf-field">
                        Description <span>Optional</span>
                        <input
                          type="text"
                          value={fee.description}
                          maxLength={240}
                          placeholder="Conditions or details"
                          onChange={(event) => updateFee(fee.id, { description: event.target.value })}
                        />
                      </label>
                    </div>
                    <p className="m-lf-hint">
                      {fee.amount.trim() ? `Preview: ${additionalFeeDisplay(fee)}` : "Enter an amount or percentage."}
                    </p>
                  </div>
                ))}
              </section>

              <section className="m-lf-section">
                <h2>Financial breakdown</h2>
                <dl className="m-lf-summary">
                  <div>
                    <dt>{purposeForDraft(draft) === "rent" ? "Main price / rent" : "Sale price"}</dt>
                    <dd>{breakdown.priceMinor !== null ? formatMinorUnits(breakdown.priceMinor) : "Not entered"}</dd>
                  </div>
                  {breakdown.maintenanceFeeMinor !== null && (
                    <div><dt>Maintenance</dt><dd>{formatMinorUnits(breakdown.maintenanceFeeMinor)}</dd></div>
                  )}
                  {breakdown.lines.map((line) => (
                    <div key={line.id}>
                      <dt>{line.label} · {line.display}</dt>
                      <dd>{line.amountMinor !== null ? formatMinorUnits(line.amountMinor) : "Needs valid amount"}</dd>
                    </div>
                  ))}
                  {draft.additionalFees.length > 0 && (
                    <div>
                      <dt>Additional property fees total</dt>
                      <dd>{formatMinorUnits(breakdown.additionalFeesTotalMinor)}</dd>
                    </div>
                  )}
                </dl>
                <p className="m-lf-hint">Integer minor units are used for all totals. Percentage fees are calculated against the main price and rounded down to the nearest kobo.</p>
              </section>
            </>
          )}

          {step === 4 && (
            <>
              <section className="m-lf-section">
                <h2>Power, water, internet &amp; property amenities</h2>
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
                <p className="m-lf-hint">Choose only the services and features available at this property.</p>
              </section>
            </>
          )}

          {step === 5 && (
            <>
              <p className="m-lf-hint">{mediaCount}/{MEDIA_SLOT_COUNT} photos · at least 1 to publish</p>
              <div className="m-lf-photo-grid">
                {media.map((item, index) => {
                  const label = index === 0 ? "Cover photo" : `Photo ${index + 1}`;
                  return (
                    <div
                      className={`m-lf-photo ${item ? "has-image" : ""} ${slotErrors[index] || item?.status === "error" ? "has-error" : ""}`}
                      key={index}
                    >
                      {item ? (
                        <>
                          <img src={item.url} alt={`${label}: ${item.name}`} />
                          {index === 0 && <span className="m-lf-cover">Cover</span>}
                          {item.status === "uploading" && (
                            <span className="m-lf-photo-progress" role="status">{item.progress}%</span>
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
                        <p className="m-lf-photo-error" role="alert">{slotErrors[index] || item?.error}</p>
                      )}
                    </div>
                  );
                })}
              </div>

              <dl className="m-lf-summary">
                <div><dt>Listing title</dt><dd>{listingTitle(draft)}</dd></div>
                <div><dt>Location</dt><dd>{[draft.area, resolveCityName(draft), resolveStateName(draft)].filter(Boolean).join(", ")}</dd></div>
                <div><dt>Type</dt><dd>{categoryLabel(draft.propertyCategory)} · {adTypeLabelLocal(draft)}</dd></div>
                <div><dt>Home</dt><dd>{homeTypeLabelLocal(draft.homeType)} · {bhkLabel(draft.bhk)}</dd></div>
                <div><dt>{purposeForDraft(draft) === "rent" ? "Rent" : "Price"}</dt><dd>{formatNaira(draft.expectedRent)}</dd></div>
                {draft.maintenance && <div><dt>Maintenance</dt><dd>{formatNaira(draft.maintenance)}</dd></div>}
                <div><dt>Owner</dt><dd>{draft.ownerName.trim() || "Property owner"}</dd></div>
                <div>
                  <dt>Additional property fees</dt>
                  <dd>
                    {draft.additionalFees.length
                      ? draft.additionalFees.map((fee) => {
                        const line = breakdown.lines.find((item) => item.id === fee.id);
                        return `${fee.customLabel || fee.type}: ${line?.amountMinor === null || line?.amountMinor === undefined ? "Amount unavailable" : formatMinorUnits(line.amountMinor)} (${additionalFeeDisplay(fee)})`;
                      }).join("; ")
                      : "None added"}
                  </dd>
                </div>
                <div className="m-lf-review-package-total">
                  <dt>Initial package total</dt>
                  <dd>{breakdown.initialPackageTotalMinor === null || breakdown.hasInvalidFees ? "Review price and fee amounts" : formatMinorUnits(breakdown.initialPackageTotalMinor)}</dd>
                  <small>Advertised price + one-time additional fees + inspection fee (when enabled). Recurring fees are shown separately.</small>
                </div>
                <div>
                  <dt>Amenities</dt>
                  <dd>{draft.amenities.length ? draft.amenities.map(amenityLabel).join(", ") : "None selected"}</dd>
                </div>
                <div><dt>Photos</dt><dd>{mediaCount} of {MEDIA_SLOT_COUNT}</dd></div>
              </dl>

              {mediaCount > 0 && (
                <div className="m-lf-review-photos" aria-label="Listing photos">
                  {media.map((item, index) =>
                    item ? <img key={index} src={item.url} alt={`Property photo ${index + 1}: ${item.name}`} /> : null,
                  )}
                </div>
              )}

              <label className="m-lf-declaration">
                <input
                  type="checkbox"
                  checked={draft.declarationAccepted}
                  disabled={publishing}
                  onChange={(event) => updateDraft({ declarationAccepted: event.target.checked })}
                />
                <span>
                  <strong>Publication declaration (required to publish)</strong>
                  I confirm that this listing is accurate, that I have authority to advertise the property, and that its photos and fees are complete. I understand that TrueStay may remove inaccurate or unauthorized listings and that publication is not identity or property verification. <a className="m-lf-terms-link" href="/terms" onClick={(event) => { event.preventDefault(); setTermsOpen(true); }}>Read the Terms of Use</a>.
                </span>
              </label>
              <p className="m-lf-hint">
                Saving a draft does not require this declaration. Publishing records your account,
                property, declaration version and timestamp, and does not verify property authorization.
              </p>

              {summaryError && (
                <div className="m-lf-error" role="alert">{summaryError}</div>
              )}
            </>
          )}

          {error && (
            <div className="m-lf-error" role="alert">
              <span>{error}</span>
              {lastSaveAction && (
                <button
                  type="button"
                  className="m-lf-secondary"
                  disabled={publishing}
                  onClick={() => void saveListing(lastSaveAction === "publish")}
                >
                  Retry
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      <footer className="m-lf-footer">
        {step < 5 ? (
          <button type="button" className="m-lf-primary" onClick={goNext} disabled={publishing}>
            Continue
          </button>
        ) : (
          <>
            <button
              type="button"
              className="m-lf-secondary"
              onClick={() => void saveListing(false)}
              disabled={publishing}
            >
              {saving === "draft" ? <><Spinner /> Saving draft...</> : "Save draft"}
            </button>
            <button
              type="button"
              className="m-lf-primary"
              onClick={() => void saveListing(true)}
              disabled={publishing}
            >
              {saving === "publish" ? <><Spinner /> Publishing your property...</> : "Publish now"}
            </button>
          </>
        )}
      </footer>
      {termsOpen && (
        <div className="m-terms-overlay" role="dialog" aria-modal="true" aria-label="Terms of Use">
          <TermsView onBack={() => setTermsOpen(false)} backLabel="Back to listing" />
        </div>
      )}
    </main>
  );
}

function adTypeLabelLocal(draft: ListingDraft): string {
  return AD_TYPE_OPTIONS.find((option) => option.value === draft.adType)?.label ?? "";
}

function homeTypeLabelLocal(value: string): string {
  return HOME_TYPE_OPTIONS.find((option) => option.value === value)?.label ?? "";
}
