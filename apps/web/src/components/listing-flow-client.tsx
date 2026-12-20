"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { getOrRecoverProfileSummary } from "@truestay/data-access";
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
  BHK_OPTIONS,
  HOME_TYPE_OPTIONS,
  LISTING_STEPS,
  MEDIA_SLOT_COUNT,
  NIGERIAN_CITIES,
  OTHER_CITY_VALUE,
  PROPERTY_CATEGORY_OPTIONS,
  adTypeLabel,
  bhkLabel,
  categoryLabel,
  createEmptyListingDraft,
  digitsOnly,
  formatNaira,
  formatNairaInput,
  homeTypeLabel,
  isPositiveNaira,
  isStepValid,
  resolveCityName,
  stepValidationMessage,
  type ListingAdType,
  type ListingCategory,
  type ListingDraft,
  type ListingStep,
} from "@/lib/listing-flow";

type MediaItem = {
  name: string;
  url: string;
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
  const [media, setMedia] = useState<(MediaItem | null)[]>(() =>
    Array.from({ length: MEDIA_SLOT_COUNT }, () => null),
  );
  const [mediaError, setMediaError] = useState("");
  const [roleState, setRoleState] = useState<"checking" | "guest" | "allowed" | "wrong-role">("checking");
  const [activeRole, setActiveRole] = useState<UserRole | null>(null);

  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const createdUrls = useRef<Set<string>>(new Set());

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

  const homeTypeInvalid = showErrors && !HOME_TYPE_OPTIONS.some((option) => option.value === draft.homeType);
  const bhkInvalid = showErrors && !BHK_OPTIONS.some((option) => option.value === draft.bhk);
  const rentInvalid = showErrors && !isPositiveNaira(draft.expectedRent);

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

  function handleReview() {
    for (const candidate of [1, 2, 3] as const) {
      if (!isStepValid(candidate, draft)) {
        setStep(candidate);
        setShowErrors(true);
        setError(stepValidationMessage(candidate, draft));
        return;
      }
    }

    setError("");
    setSubmitted(true);
  }

  function openPicker(index: number) {
    inputRefs.current[index]?.click();
  }

  function handleFileChange(index: number, event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset so choosing the same file again still triggers a change event.
    event.target.value = "";
    if (!file) return;

    const looksLikeImage =
      file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|avif|heic)$/i.test(file.name);

    if (!looksLikeImage) {
      setMediaError("Please choose an image file (JPG, PNG or WebP).");
      return;
    }

    setMediaError("");
    const nextUrl = URL.createObjectURL(file);
    createdUrls.current.add(nextUrl);

    const previous = media[index];
    if (previous) {
      URL.revokeObjectURL(previous.url);
      createdUrls.current.delete(previous.url);
    }

    setMedia((current) => current.map((item, itemIndex) => (itemIndex === index ? { name: file.name, url: nextUrl } : item)));
  }

  function removeMedia(index: number) {
    const target = media[index];
    if (target) {
      URL.revokeObjectURL(target.url);
      createdUrls.current.delete(target.url);
    }

    setMedia((current) => current.map((item, itemIndex) => (itemIndex === index ? null : item)));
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
            <p className="eyebrow">LISTING SUMMARY</p>
            <h1>Your listing details are ready to review.</h1>
            <p>
              Check the essentials below before your listing goes through the backend review and
              authorization workflow.
            </p>
          </div>
        </section>

        <section className="lf-shell">
          <div className="lf-card lf-success">
            <span className="lf-success-icon" aria-hidden="true">
              <CheckShieldIcon width={30} height={30} />
            </span>
            <p className="eyebrow">PREVIEW COMPLETE</p>
            <h2>Your listing draft is ready.</h2>
            <p>
              Publishing, photo storage and property authorization review are not connected in this
              environment yet. Your details and photo previews stay in this browser session only.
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
                <span>Expected rent</span>
                <strong>{formatNaira(draft.expectedRent)}</strong>
              </div>
              <div>
                <span>Maintenance</span>
                <strong>{formatNaira(draft.maintenance || "0")}</strong>
              </div>
              <div>
                <span>Photos</span>
                <strong>
                  {mediaCount} of {MEDIA_SLOT_COUNT} added
                </strong>
              </div>
            </div>

            <div className="lf-success-actions">
              <Link className="btn btn-primary" href="/dashboard">
                Back to dashboard
                <ArrowRightIcon width={16} height={16} />
              </Link>
              <button type="button" className="btn btn-secondary" onClick={() => setSubmitted(false)}>
                Edit listing
              </button>
            </div>
          </div>

          <p className="lf-footnote">
            <CheckShieldIcon width={16} height={16} />
            Identity verification and property authorization are reviewed separately. Approving one
            does not approve the other.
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
          <p>
            From city to photos — add the essentials and get your property in front of tenants and
            buyers across Nigeria.
          </p>
          <p className="lf-hero-note">
            <CheckShieldIcon width={16} height={16} />
            Agents can list on behalf of a landlord without a TrueStay account. Identity verification
            and property authorization are reviewed separately.
          </p>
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
                  <label className="lf-field lf-field-wide">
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
                          onClick={() => updateDraft({ propertyCategory: option.value })}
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
                      {HOME_TYPE_OPTIONS.map((option) => (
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
                    BHK
                    <select
                      value={draft.bhk}
                      aria-invalid={bhkInvalid ? true : undefined}
                      onChange={(event) => updateDraft({ bhk: event.target.value })}
                    >
                      <option value="">Select BHK</option>
                      {BHK_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="lf-field">
                    Expected rent in Naira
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
                <p className="lf-field-note">
                  Only the essentials for now — you can add more property details after review.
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
                      {categoryLabel(draft.propertyCategory)} · {adTypeLabel(draft.adType)}
                    </strong>
                  </div>
                  <div>
                    <span>Expected rent</span>
                    <strong>{formatNaira(draft.expectedRent)}</strong>
                  </div>
                </div>

                <div className="lf-media-head">
                  <div>
                    <h3>Property photos</h3>
                    <p>
                      Click a card to upload. Click an uploaded photo again to replace it.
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
                        className={`lf-media-card ${item ? "has-image" : ""}`}
                        key={index}
                      >
                        {item ? (
                          <>
                            <button
                              type="button"
                              className="lf-media-preview"
                              aria-label={`Replace ${label.toLowerCase()}: ${item.name}`}
                              onClick={() => openPicker(index)}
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
                            <button
                              type="button"
                              className="lf-media-remove"
                              aria-label={`Remove ${label.toLowerCase()}`}
                              onClick={() => removeMedia(index)}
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
                          accept="image/*"
                          className="lf-file-input"
                          tabIndex={-1}
                          aria-hidden="true"
                          onChange={(event) => handleFileChange(index, event)}
                        />
                      </div>
                    );
                  })}
                </div>

                {mediaError && (
                  <p className="auth-alert auth-error lf-media-error" role="alert">
                    {mediaError}
                  </p>
                )}
              </>
            )}

            {error && (
              <p className="auth-alert auth-error lf-error" role="alert">
                {error}
              </p>
            )}

            <div className="lf-actions">
              {step > 1 ? (
                <button type="button" className="btn btn-secondary" onClick={goBack}>
                  Back
                </button>
              ) : (
                <span aria-hidden="true" />
              )}

              {step < 4 ? (
                <button type="button" className="btn btn-primary" onClick={goNext}>
                  Continue
                  <ArrowRightIcon width={16} height={16} />
                </button>
              ) : (
                <button type="button" className="btn btn-primary" onClick={handleReview}>
                  Review listing
                  <CheckIcon width={16} height={16} />
                </button>
              )}
            </div>
          </div>
        </div>

        <p className="lf-footnote">
          <CheckShieldIcon width={16} height={16} />
          Exact addresses and contact details are kept out of public listings. Property
          authorization evidence will be requested before a listing can be published.
        </p>
      </section>

      <SiteFooter />
    </main>
  );
}
