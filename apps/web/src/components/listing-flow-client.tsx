"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent } from "react";
import {
  getManagedPropertySummary,
  getOrRecoverProfileSummary,
  publishPropertyListing,
  type ManagedPropertySummary,
} from "@truestay/data-access";
import {
  roleCanManageProperties,
  roleDisplayName,
  type UserRole,
} from "@truestay/types";
import { getSupabaseBrowserClient } from "@/lib/supabase-browser";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import { PropertyLocationPicker } from "@/components/property-location-picker";
import { CustomSelect } from "@/components/custom-select";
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
  adTypeLabel,
  additionalFeeDisplay,
  additionalFeeValidationError,
  amenityLabel,
  bedroomCount,
  bhkLabel,
  categoryLabel,
  createAdditionalFeeDraft,
  createEmptyListingDraft,
  digitsOnly,
  formatMinorUnits,
  formatNaira,
  formatNairaInput,
  homeTypeLabel,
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
  roomCount,
  stepValidationMessage,
  type AdditionalFeeDraft,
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
  progress: number;
  storagePath?: string;
  error?: string;
  fallbackAttempted?: boolean;
  previewError?: string;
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

function StatusSpinner() {
  return <span className="lf-spinner" aria-hidden="true" />;
}

export function ListingFlowClient() {
  const [draft, setDraft] = useState<ListingDraft>(() => createEmptyListingDraft());
  const [step, setStep] = useState<ListingStep>(1);
  const [error, setError] = useState("");
  const [showErrors, setShowErrors] = useState(false);
  const [submittedMode, setSubmittedMode] = useState<"draft" | "published" | null>(null);
  const [savingMode, setSavingMode] = useState<"draft" | "publish" | null>(null);
  const [lastSaveAction, setLastSaveAction] = useState<"draft" | "publish" | null>(null);
  const [savedPropertyId, setSavedPropertyId] = useState("");
  const [publishedSlug, setPublishedSlug] = useState("");
  const [summary, setSummary] = useState<ManagedPropertySummary | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [summaryError, setSummaryError] = useState("");
  const [media, setMedia] = useState<(MediaItem | null)[]>(() =>
    Array.from({ length: MEDIA_SLOT_COUNT }, () => null),
  );
  const [mediaSlotErrors, setMediaSlotErrors] = useState<(string | null)[]>(() =>
    Array.from({ length: MEDIA_SLOT_COUNT }, () => null),
  );
  const [roleState, setRoleState] = useState<"checking" | "guest" | "allowed" | "wrong-role">("checking");
  const [activeRole, setActiveRole] = useState<UserRole | null>(null);

  const createdUrls = useRef<Set<string>>(new Set());
  const publishingRef = useRef(false);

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

  const currentStep = LISTING_STEPS[step - 1];
  const mediaCount = media.filter(Boolean).length;
  const publishing = savingMode !== null;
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
      setShowErrors(true);
      setError(stepValidationMessage(step, draft));
      return;
    }

    setError("");
    setShowErrors(false);
    setStep((current) => (current < 5 ? ((current + 1) as ListingStep) : current));
  }

  function goBack() {
    setError("");
    setShowErrors(false);
    setStep((current) => (current > 1 ? ((current - 1) as ListingStep) : current));
  }

  async function loadPublishedSummary(client: NonNullable<ReturnType<typeof getSupabaseBrowserClient>>, propertyId: string) {
    setSummaryLoading(true);
    setSummaryError("");
    try {
      const details = await getManagedPropertySummary(client, propertyId);
      setSummary(details);
    } catch (loadError) {
      setSummaryError(
        loadError instanceof Error
          ? `Your listing was saved, but the full summary could not be refreshed: ${loadError.message}`
          : "Your listing was saved, but the full summary could not be refreshed.",
      );
    } finally {
      setSummaryLoading(false);
    }
  }

  async function handleSaveListing(publish: boolean) {
    if (publishingRef.current) return;

    for (const candidate of [1, 2, 3] as const) {
      if (!isStepValid(candidate, draft)) {
        setStep(candidate);
        setShowErrors(true);
        setError(stepValidationMessage(candidate, draft));
        return;
      }
    }

    if (publish && mediaCount === 0) {
      setStep(5);
      setError("Add at least one property photo before publishing. You can still save a draft without photos.");
      return;
    }
    if (media.some((item) => item?.previewError)) {
      setStep(5);
      setError("Replace or remove any photo that cannot be previewed on this device before saving.");
      return;
    }
    if (publish && !draft.declarationAccepted) {
      setStep(5);
      setError("Confirm the publication declaration before publishing your property.");
      return;
    }

    if (roleState !== "allowed") {
      setError("Sign in with an active Agent or Landlord role to save this property.");
      return;
    }

    const client = getSupabaseBrowserClient();
    if (!client) {
      setError("Property saving is unavailable because Supabase is not configured.");
      return;
    }

    const priceMinorBig = BigInt(draft.expectedRent) * 100n;
    const maintenanceMinorBig = draft.maintenance ? BigInt(draft.maintenance) * 100n : null;
    if (
      priceMinorBig > BigInt(Number.MAX_SAFE_INTEGER) ||
      (maintenanceMinorBig !== null &&
        maintenanceMinorBig > BigInt(Number.MAX_SAFE_INTEGER))
    ) {
      setError("The amount is too large to save. Enter a smaller whole-Naira amount.");
      return;
    }
    const priceMinor = Number(priceMinorBig);
    const maintenanceMinor =
      maintenanceMinorBig === null ? null : Number(maintenanceMinorBig);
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
    publishingRef.current = true;
    setSavingMode(publish ? "publish" : "draft");
    const photoSlotIndexes = media.flatMap((item, index) => (item ? [index] : []));
    setMedia((current) =>
      current.map((item) =>
        item ? { ...item, status: "ready", progress: 0, storagePath: undefined, error: undefined } : null,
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
        additionalFees: draft.additionalFees,
        declarationAccepted: publish ? draft.declarationAccepted : false,
        photos: media.flatMap((item) => (item ? [item.file] : [])),
        publish,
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
                    storagePath: details?.path,
                    error: details?.error,
                  }
                : item,
            ),
          );
        },
      });
      setPublishedSlug(result.slug);
      setSavedPropertyId(result.id);
      setSubmittedMode(publish ? "published" : "draft");
      setSummary(null);
      await loadPublishedSummary(client, result.id);
    } catch (publishError) {
      setError(
        publishError instanceof Error
          ? publishError.message
          : `We couldn't ${publish ? "publish" : "save"} your property. Please try again.`,
      );
    } finally {
      publishingRef.current = false;
      setSavingMode(null);
    }
  }

  function handlePreviewError(index: number, item: MediaItem) {
    if (item.fallbackAttempted) {
      setMedia((current) =>
        current.map((currentItem, itemIndex) =>
          itemIndex === index && currentItem?.file === item.file
            ? { ...currentItem, previewError: "This image could not be displayed on this device. Replace it with a JPG, PNG or WebP image." }
            : currentItem,
        ),
      );
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      setMedia((current) =>
        current.map((currentItem, itemIndex) =>
          itemIndex === index && currentItem?.file === item.file
            ? { ...currentItem, url: reader.result as string, fallbackAttempted: true }
            : currentItem,
        ),
      );
    };
    reader.onerror = () => {
      setMedia((current) =>
        current.map((currentItem, itemIndex) =>
          itemIndex === index && currentItem?.file === item.file
            ? { ...currentItem, previewError: "This image could not be displayed on this device. Replace it or remove it before saving." }
            : currentItem,
        ),
      );
    };
    reader.readAsDataURL(item.file);
  }

  async function handleFileChange(index: number, event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.item(0) ?? null;
    input.value = "";
    if (!file) return;

    const validationError = listingImageValidationError(file);
    if (validationError) {
      setMediaSlotErrors((current) =>
        current.map((message, itemIndex) => (itemIndex === index ? validationError : message)),
      );
      return;
    }

    const normalizedFile = normalizeListingImageFile(file);
    let nextUrl: string;
    let usedDataUrlFallback = false;
    try {
      nextUrl = URL.createObjectURL(normalizedFile);
    } catch {
      try {
        nextUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () =>
            typeof reader.result === "string"
              ? resolve(reader.result)
              : reject(new Error("The image preview could not be read."));
          reader.onerror = () => reject(new Error("The image preview could not be read."));
          reader.readAsDataURL(normalizedFile);
        });
        usedDataUrlFallback = true;
      } catch {
        setMediaSlotErrors((current) =>
          current.map((message, itemIndex) =>
            itemIndex === index
              ? "This image couldn't be previewed. Choose another image and try again."
              : message,
          ),
        );
        return;
      }
    }

    if (!usedDataUrlFallback && nextUrl.startsWith("blob:")) createdUrls.current.add(nextUrl);
    setMedia((current) =>
      current.map((item, itemIndex) =>
        itemIndex === index
          ? {
              name: normalizedFile.name,
              url: nextUrl,
              file: normalizedFile,
              status: "ready",
              progress: 0,
              fallbackAttempted: usedDataUrlFallback,
            }
          : item,
      ),
    );
    setMediaSlotErrors((current) =>
      current.map((message, itemIndex) => (itemIndex === index ? null : message)),
    );
  }

  function removeMedia(index: number) {
    setMedia((current) => current.map((item, itemIndex) => (itemIndex === index ? null : item)));
    setMediaSlotErrors((current) =>
      current.map((message, itemIndex) => (itemIndex === index ? null : message)),
    );
  }

  if (submittedMode) {
    const savedAsDraft = submittedMode === "draft";
    const property = summary?.property;
    return (
      <main className="home lf-page">
        <SiteHeader />

        <section className="lf-hero">
          <div className="lf-hero-inner">
            <Link className="lf-back" href="/dashboard">
              <ArrowRightIcon width={15} height={15} />
              Back to workspace
            </Link>
            <p className="eyebrow">{savedAsDraft ? "DRAFT SAVED" : "LISTING PUBLISHED"}</p>
            <h1>
              {savedAsDraft
                ? "Your property draft is saved."
                : "Your property is now live on TrueStay."}
            </h1>
            <p>
              {savedAsDraft
                ? "This draft is saved to your account and remains private. It is not visible in public property search."
                : "Your photos, fees and property details were confirmed by TrueStay and are now available in property search."}
            </p>
          </div>
        </section>

        <section className="lf-shell">
          <div className="lf-card lf-success">
            <span className="lf-success-icon" aria-hidden="true">
              <CheckShieldIcon width={30} height={30} />
            </span>
            <p className="eyebrow">{savedAsDraft ? "PRIVATE DRAFT" : "PUBLISHED"}</p>
            <h2>{property?.title ?? listingTitle(draft)}</h2>
            <p>
              {savedAsDraft
                ? "Only your account can access this draft while it remains in draft status."
                : "This listing is publicly visible now. Publishing does not verify your identity or property authorization."}
            </p>

            {summaryLoading && (
              <p className="lf-field-note" role="status">
                <StatusSpinner /> Refreshing the saved listing from TrueStay…
              </p>
            )}
            {summaryError && (
              <div className="auth-alert auth-error" role="alert">
                <span>{summaryError}</span>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => {
                    const client = getSupabaseBrowserClient();
                    if (client && savedPropertyId) void loadPublishedSummary(client, savedPropertyId);
                  }}
                >
                  Retry summary
                </button>
              </div>
            )}

            {summary ? (
              <div className="lf-summary lf-summary-wide">
                <div><span>Status</span><strong>{summary.property.status.replaceAll("_", " ")}</strong></div>
                <div>
                  <span>Location</span>
                  <strong>
                    {[summary.property.area, summary.property.city, summary.property.state]
                      .filter(Boolean)
                      .join(", ")}
                  </strong>
                </div>
                <div>
                  <span>Property &amp; ad type</span>
                  <strong>
                    {summary.property.property_type.replaceAll("_", " ")} ·{" "}
                    {summary.property.purpose === "rent" ? "Rent" : "Sale"}
                  </strong>
                </div>
                <div>
                  <span>Title</span>
                  <strong>{summary.property.title}</strong>
                </div>
                <div>
                  <span>Price</span>
                  <strong>{formatMinorUnits(summary.property.price_minor)}</strong>
                </div>
                {summary.property.maintenance_fee_minor !== null && (
                  <div>
                    <span>Maintenance</span>
                    <strong>{formatMinorUnits(summary.property.maintenance_fee_minor)}</strong>
                  </div>
                )}
                <div>
                  <span>Bedrooms · bathrooms · toilets</span>
                  <strong>
                    {summary.property.bedrooms ?? "—"} · {summary.property.bathrooms ?? "—"} ·{" "}
                    {summary.property.toilets ?? "—"}
                  </strong>
                </div>
                <div>
                  <span>Exact address (private)</span>
                  <strong>{summary.privateDetails?.exact_address ?? "Not saved"}</strong>
                </div>
                <div>
                  <span>Coordinates</span>
                  <strong>
                    {summary.privateDetails?.latitude != null && summary.privateDetails?.longitude != null
                      ? `${summary.privateDetails.latitude.toFixed(6)}, ${summary.privateDetails.longitude.toFixed(6)}`
                      : "No pin selected"}
                  </strong>
                </div>
                <div>
                  <span>Photos</span>
                  <strong>{summary.media.length} saved</strong>
                </div>
                <div>
                  <span>Amenities</span>
                  <strong>
                    {summary.amenities.length
                      ? summary.amenities.map((amenity) => amenity.name).join(", ")
                      : "Not specified"}
                  </strong>
                </div>
                <div>
                  <span>Additional property fees</span>
                  <strong>
                    {summary.fees.length
                      ? summary.fees
                          .map((fee) =>
                            fee.amount_basis === "percentage"
                              ? `${fee.custom_label ?? fee.fee_type} (${(fee.percentage_basis_points ?? 0) / 100}% · ${fee.frequency.replaceAll("_", " ")})`
                              : `${fee.custom_label ?? fee.fee_type} (${formatMinorUnits(fee.amount_minor ?? 0)} · ${fee.frequency.replaceAll("_", " ")})`,
                          )
                          .join("; ")
                      : "None added"}
                  </strong>
                </div>
                <div>
                  <span>Publication declaration</span>
                  <strong>
                    {summary.declaration
                      ? `Accepted · version ${summary.declaration.declaration_version}`
                      : savedAsDraft
                        ? "Not required for draft"
                        : "Recorded"}
                  </strong>
                </div>
              </div>
            ) : (
              !summaryLoading && (
                <div className="lf-summary lf-summary-wide">
                  <div><span>Title</span><strong>{listingTitle(draft)}</strong></div>
                  <div><span>Status</span><strong>{savedAsDraft ? "Draft (private)" : "Published"}</strong></div>
                  <div><span>Price</span><strong>{formatNaira(draft.expectedRent)}</strong></div>
                  <div>
                    <span>Location</span>
                    <strong>{[resolveCityName(draft), resolveStateName(draft)].filter(Boolean).join(", ")}</strong>
                  </div>
                </div>
              )
            )}

            {summary?.media && summary.media.length > 0 && (
              <div className="lf-media-grid lf-review-media-grid" aria-label="Saved listing photos">
                {summary.media.map((item) =>
                  item.url ? (
                    item.media_type === "video" ? (
                      <video key={item.id} className="lf-review-photo" src={item.url} controls playsInline preload="metadata" aria-label="Saved property video" />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={item.id} className="lf-review-photo" src={item.url} alt="Saved property photo" />
                    )
                  ) : null,
                )}
              </div>
            )}

            <div className="lf-success-actions">
              {!savedAsDraft && publishedSlug && (
                <Link className="btn btn-secondary" href={`/properties/${publishedSlug}`}>
                  View live property
                  <ArrowRightIcon width={16} height={16} />
                </Link>
              )}
              <Link className="btn btn-primary" href="/dashboard">
                Go to workspace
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
          <h1>List your property in five quick steps.</h1>
          <p>Choose the details that help renters and buyers find your property.</p>
        </div>
      </section>

      <section className="lf-shell">
        {roleState === "wrong-role" && (
          <div className="ws-banner ws-banner-warn" role="status">
            <div>
              <strong>Your active role is {roleDisplayName(activeRole)}.</strong> Listing creation
              requires the Agent or Landlord active role (enforced by backend row-level security).{" "}
              <Link href="/account/roles" className="ws-inline-link">
                Switch Role
              </Link>
            </div>
          </div>
        )}
        {roleState === "guest" && (
          <div className="ws-banner ws-banner-info" role="status">
            <div>
              You can preview the listing steps now. To save or submit a listing under your account,{" "}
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
              <p className="eyebrow">STEP {step} OF 5</p>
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
                    <div className="lf-field">
                      <label htmlFor="lf-other-state">State / territory</label>
                      <CustomSelect
                        id="lf-other-state"
                        ariaLabel="State or territory"
                        value={draft.otherState}
                        onChange={(otherState) => updateDraft({ otherState })}
                        ariaInvalid={
                          showErrors &&
                          !NIGERIAN_STATES.includes(
                            draft.otherState as (typeof NIGERIAN_STATES)[number],
                          )
                        }
                        options={[
                          { value: "", label: "Select state" },
                          ...NIGERIAN_STATES.map((state) => ({ value: state, label: state })),
                        ]}
                      />
                    </div>
                  </div>
                )}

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

                <div className="lf-subsection">
                  <div className="lf-subtitle-row">
                    <h3 className="lf-subtitle">Pin the property location</h3>
                    <span className="lf-subhint">Private · only used for inspections</span>
                  </div>
                  <PropertyLocationPicker
                    address={draft.exactAddress}
                    latitude={draft.latitude}
                    longitude={draft.longitude}
                    onAddressChange={(exactAddress: string) => updateDraft({ exactAddress })}
                    onCoordinatesChange={(latitude: number | null, longitude: number | null) =>
                      updateDraft({ latitude, longitude })
                    }
                  />
                  {addressInvalid && (
                    <p className="lf-location-error" role="alert">
                      Enter the exact property address (at least 5 characters).
                    </p>
                  )}
                </div>
              </>
            )}

            {step === 2 && (
              <>
                <div className="lf-form-grid">
                  <div className="lf-field">
                    <label htmlFor="lf-home-type">Home type</label>
                    <CustomSelect
                      id="lf-home-type"
                      ariaLabel="Home type"
                      value={draft.homeType}
                      onChange={(homeType) => updateDraft({ homeType })}
                      placeholder="Select home type"
                      ariaInvalid={homeTypeInvalid}
                      options={visibleHomeTypes.map((option) => ({
                        value: option.value,
                        label: option.label,
                      }))}
                    />
                  </div>

                  <label className="lf-field">
                    <span className="lf-field-label">
                      Apartment / property name <span className="lf-optional">Optional</span>
                    </span>
                    <input
                      type="text"
                      value={draft.apartmentName}
                      maxLength={80}
                      placeholder="e.g. Green Park Estate"
                      onChange={(event) => updateDraft({ apartmentName: event.target.value })}
                    />
                  </label>

                  <div className="lf-field">
                    <label htmlFor="lf-bhk">Bedrooms</label>
                    <CustomSelect
                      id="lf-bhk"
                      ariaLabel="Bedrooms"
                      value={draft.bhk}
                      onChange={(bhk) => updateDraft({ bhk })}
                      placeholder="Select bedrooms"
                      ariaInvalid={bhkInvalid}
                      options={BHK_OPTIONS.map((option) => ({
                        value: option.value,
                        label: option.label,
                      }))}
                    />
                  </div>

                  <div className="lf-field">
                    <label htmlFor="lf-bathrooms">Bathrooms</label>
                    <CustomSelect
                      id="lf-bathrooms"
                      ariaLabel="Bathrooms"
                      value={draft.bathrooms}
                      onChange={(bathrooms) => updateDraft({ bathrooms })}
                      placeholder="Select bathrooms"
                      options={ROOM_COUNT_OPTIONS.map((option) => ({
                        value: option.value,
                        label: option.label,
                      }))}
                    />
                  </div>

                  <div className="lf-field">
                    <label htmlFor="lf-toilets">Toilets</label>
                    <CustomSelect
                      id="lf-toilets"
                      ariaLabel="Toilets"
                      value={draft.toilets}
                      onChange={(toilets) => updateDraft({ toilets })}
                      placeholder="Select toilets"
                      options={ROOM_COUNT_OPTIONS.map((option) => ({
                        value: option.value,
                        label: option.label,
                      }))}
                    />
                  </div>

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

                  <label className="lf-field lf-field-wide">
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
                </div>
                <p className="lf-field-note">
                  The area and city are shown publicly. Exact addresses, map pins and contact details
                  stay private.
                </p>
              </>
            )}

            {step === 3 && (
              <>
                <div className="lf-form-grid">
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

                <div className="lf-subsection lf-fees-section">
                  <h3 className="lf-subtitle">Inspection booking fee</h3>
                  <p className="lf-field-note">Choose whether a tenant pays an inspection fee to the listing manager. TrueStay&apos;s separate fixed ₦1,000 commission is added after the appointment is accepted.</p>
                  <label className="lf-checkbox-row">
                    <input type="checkbox" checked={draft.inspectionFeeAvailable} disabled={publishing} onChange={(event) => updateDraft({ inspectionFeeAvailable: event.target.checked, inspectionFee: event.target.checked ? draft.inspectionFee : "" })} />
                    Inspection fee is available for this property
                  </label>
                  {draft.inspectionFeeAvailable ? (
                    <label className="lf-field">
                      Inspection fee (₦)
                      <span className="lf-currency-input"><span aria-hidden="true">₦</span><input type="text" inputMode="numeric" autoComplete="off" value={formatNairaInput(draft.inspectionFee)} placeholder="5,000" disabled={publishing} onChange={(event) => updateDraft({ inspectionFee: digitsOnly(event.target.value) })} /></span>
                    </label>
                  ) : <p className="lf-field-note">No property inspection fee will be charged. The tenant will only pay the TrueStay commission of ₦1,000.</p>}
                </div>

                <div className="lf-subsection lf-fees-section">
                  <div className="lf-subtitle-row">
                    <div>
                      <h3 className="lf-subtitle">Additional Property Fees</h3>
                      <p className="lf-field-note">
                        Add fees charged for this property such as agency, legal, caution, service charge
                        or estate fees. These are property fees, not TrueStay platform fees.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={addFee}
                      disabled={publishing || draft.additionalFees.length >= MAX_ADDITIONAL_FEES}
                    >
                      <PlusIcon width={15} height={15} />
                      Add fee
                    </button>
                  </div>

                  {draft.additionalFees.length === 0 && (
                    <p className="lf-field-note">No additional property fees added.</p>
                  )}

                  <div className="lf-fee-list">
                    {draft.additionalFees.map((fee, index) => (
                      <div className="lf-fee-card" key={fee.id}>
                        <div className="lf-fee-card-head">
                          <strong>Fee {index + 1}</strong>
                          <button
                            type="button"
                            className="lf-media-remove"
                            aria-label={`Remove fee ${index + 1}`}
                            onClick={() => removeFee(fee.id)}
                            disabled={publishing}
                          >
                            <TrashIcon width={15} height={15} />
                          </button>
                        </div>
                        <div className="lf-form-grid">
                          <div className="lf-field">
                            <label htmlFor={`lf-fee-type-${fee.id}`}>Fee type</label>
                            <CustomSelect
                              id={`lf-fee-type-${fee.id}`}
                              ariaLabel={`Fee ${index + 1} type`}
                              value={fee.type}
                              onChange={(value) =>
                                updateFee(fee.id, { type: value as AdditionalFeeDraft["type"] })
                              }
                              options={ADDITIONAL_FEE_TYPES.map((option) => ({
                                value: option.value,
                                label: option.label,
                              }))}
                            />
                          </div>
                          {fee.type === "other" && (
                            <label className="lf-field">
                              Custom fee name
                              <input
                                type="text"
                                value={fee.customLabel}
                                maxLength={80}
                                placeholder="e.g. Refuse levy"
                                onChange={(event) =>
                                  updateFee(fee.id, { customLabel: event.target.value })
                                }
                              />
                            </label>
                          )}
                          <div className="lf-field">
                            <label htmlFor={`lf-fee-basis-${fee.id}`}>Amount or percentage</label>
                            <CustomSelect
                              id={`lf-fee-basis-${fee.id}`}
                              ariaLabel={`Fee ${index + 1} basis`}
                              value={fee.basis}
                              onChange={(value) =>
                                updateFee(fee.id, {
                                  basis: value as AdditionalFeeDraft["basis"],
                                  amount: "",
                                })
                              }
                              options={ADDITIONAL_FEE_BASES.map((option) => ({
                                value: option.value,
                                label: option.label,
                              }))}
                            />
                          </div>
                          <label className="lf-field">
                            {fee.basis === "percentage" ? "Percentage (%)" : "Amount (₦)"}
                            <input
                              type="text"
                              inputMode={fee.basis === "percentage" ? "decimal" : "numeric"}
                              value={
                                fee.basis === "fixed" ? formatNairaInput(fee.amount) : fee.amount
                              }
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
                          <div className="lf-field">
                            <label htmlFor={`lf-fee-frequency-${fee.id}`}>Frequency / basis</label>
                            <CustomSelect
                              id={`lf-fee-frequency-${fee.id}`}
                              ariaLabel={`Fee ${index + 1} frequency`}
                              value={fee.frequency}
                              onChange={(value) =>
                                updateFee(fee.id, {
                                  frequency: value as AdditionalFeeDraft["frequency"],
                                })
                              }
                              options={ADDITIONAL_FEE_FREQUENCIES.map((option) => ({
                                value: option.value,
                                label: option.label,
                              }))}
                            />
                          </div>
                          <label className="lf-field">
                            Description <span className="lf-optional">Optional</span>
                            <input
                              type="text"
                              value={fee.description}
                              maxLength={240}
                              placeholder="Any conditions or details"
                              onChange={(event) =>
                                updateFee(fee.id, { description: event.target.value })
                              }
                            />
                          </label>
                        </div>
                        <p className="lf-field-note">
                          {fee.amount.trim()
                            ? `Preview: ${additionalFeeDisplay(fee)}`
                            : "Enter an amount or percentage to preview this fee."}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lf-subsection lf-breakdown" aria-label="Financial breakdown">
                  <h3 className="lf-subtitle">Financial breakdown</h3>
                  <div className="lf-breakdown-rows">
                    <div>
                      <span>{purposeForDraft(draft) === "rent" ? "Main price / rent" : "Sale price"}</span>
                      <strong>
                        {breakdown.priceMinor !== null
                          ? formatMinorUnits(breakdown.priceMinor)
                          : "Not entered"}
                      </strong>
                    </div>
                    {breakdown.maintenanceFeeMinor !== null && (
                      <div>
                        <span>Maintenance</span>
                        <strong>{formatMinorUnits(breakdown.maintenanceFeeMinor)}</strong>
                      </div>
                    )}
                    {breakdown.lines.map((line) => (
                      <div key={line.id}>
                        <span>
                          {line.label} <small>{line.display}</small>
                        </span>
                        <strong>
                          {line.amountMinor !== null
                            ? formatMinorUnits(line.amountMinor)
                            : "Needs valid amount"}
                        </strong>
                      </div>
                    ))}
                    {draft.additionalFees.length > 0 && (
                      <div className="lf-breakdown-total">
                        <span>Additional property fees total</span>
                        <strong>{formatMinorUnits(breakdown.additionalFeesTotalMinor)}</strong>
                      </div>
                    )}
                  </div>
                  <p className="lf-field-note">
                    Figures use whole Naira and integer minor units. Percentage fees are calculated
                    against the main price and rounded down to the nearest kobo.
                  </p>
                </div>
              </>
            )}

            {step === 4 && (
              <>
                <div className="lf-subsection lf-amenities">
                  <div className="lf-subtitle-row">
                    <h3 className="lf-subtitle">Power, water, internet &amp; property amenities</h3>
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
                  Choose only the services and features available at this property. Identity
                  verification and property authorization are reviewed separately.
                </p>
              </>
            )}

            {step === 5 && (
              <>
                <div className="lf-media-head">
                  <div>
                    <h3>Property photos</h3>
                    <p>Choose up to six JPG, PNG or WebP photos. Review them before publishing.</p>
                  </div>
                  <span className="lf-media-count">{mediaCount}/{MEDIA_SLOT_COUNT} added</span>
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
                            <label
                              className="lf-media-preview"
                              aria-label={`Replace ${label.toLowerCase()}: ${item.name}`}
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={item.url}
                                alt={`${label} preview: ${item.name}`}
                                onError={() => handlePreviewError(index, item)}
                              />
                              <span className="lf-media-replace" aria-hidden="true">
                                <ImageIcon width={14} height={14} />
                                Replace
                              </span>
                              <input
                                type="file"
                                accept="image/*"
                                className="lf-file-input"
                                disabled={publishing}
                                onChange={(event) => handleFileChange(index, event)}
                              />
                            </label>
                            {index === 0 && <span className="lf-media-cover">Cover</span>}
                            {item.status === "uploading" ? (
                              <div
                                className="lf-upload-ring"
                                role="status"
                                aria-label={`Uploading ${label}: ${item.progress}%`}
                              >
                                <svg viewBox="0 0 44 44" aria-hidden="true">
                                  <circle className="lf-upload-ring-track" cx="22" cy="22" r="18" />
                                  <circle
                                    className="lf-upload-ring-value"
                                    cx="22"
                                    cy="22"
                                    r="18"
                                    strokeDasharray={113.1}
                                    strokeDashoffset={113.1 * (1 - item.progress / 100)}
                                  />
                                </svg>
                                <span>{item.progress}%</span>
                              </div>
                            ) : (
                              <span
                                className={`lf-media-status ${item.status}`}
                                role={item.status === "error" ? "alert" : "status"}
                              >
                                {item.status === "ready" && "Ready to upload"}
                                {item.status === "uploaded" && "Uploaded"}
                                {item.status === "error" && (item.error || "Upload failed")}
                              </span>
                            )}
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
                          <label className="lf-media-empty" aria-label={`Upload ${label.toLowerCase()}`}>
                            <input
                              type="file"
                              accept="image/*"
                              className="lf-file-input"
                              disabled={publishing}
                              onChange={(event) => handleFileChange(index, event)}
                            />
                            <span className="lf-media-empty-icon" aria-hidden="true">
                              <PlusIcon width={20} height={20} />
                            </span>
                            <strong>{label}</strong>
                            <span>Tap to upload</span>
                          </label>
                        )}
                        {(mediaSlotErrors[index] || item?.previewError) && (
                          <p className="lf-media-slot-error" role="alert">
                            {mediaSlotErrors[index] || item?.previewError}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="lf-summary lf-review-summary">
                  <div><span>Listing title</span><strong>{listingTitle(draft)}</strong></div>
                  <div><span>Location</span><strong>{[draft.area, resolveCityName(draft), resolveStateName(draft)].filter(Boolean).join(", ")}</strong></div>
                  <div>
                    <span>Property</span>
                    <strong>{categoryLabel(draft.propertyCategory)} · {homeTypeLabel(draft.homeType)} · {adTypeLabel(draft.adType)}</strong>
                  </div>
                  <div>
                    <span>{purposeForDraft(draft) === "rent" ? "Price / rent" : "Sale price"}</span>
                    <strong>{formatNaira(draft.expectedRent)}</strong>
                  </div>
                  <div>
                    <span>Bedrooms · bathrooms · toilets</span>
                    <strong>{bhkLabel(draft.bhk)} · {draft.bathrooms || "—"} · {draft.toilets || "—"}</strong>
                  </div>
                  <div>
                    <span>Owner / ownership party</span>
                    <strong>{draft.ownerName.trim() || "Property owner"}</strong>
                  </div>
                  {breakdown.maintenanceFeeMinor !== null && (
                    <div><span>Maintenance (recurring)</span><strong>{formatMinorUnits(breakdown.maintenanceFeeMinor)}</strong></div>
                  )}
                  <div>
                    <span>Additional property fees</span>
                    <strong>
                      {draft.additionalFees.length
                        ? draft.additionalFees.map((fee) => {
                          const line = breakdown.lines.find((item) => item.id === fee.id);
                          return `${fee.customLabel || fee.type}: ${line?.amountMinor === null || line?.amountMinor === undefined ? "Amount unavailable" : formatMinorUnits(line.amountMinor)} (${additionalFeeDisplay(fee)})`;
                        }).join("; ")
                        : "None added"}
                    </strong>
                  </div>
                  <div className="lf-review-package-total">
                    <span>Initial package total</span>
                    <strong>{breakdown.initialPackageTotalMinor === null || breakdown.hasInvalidFees ? "Review price and fee amounts" : formatMinorUnits(breakdown.initialPackageTotalMinor)}</strong>
                    <small>Advertised price + one-time additional fees + inspection fee (when enabled). Recurring fees are shown separately.</small>
                  </div>
                  <div>
                    <span>Amenities</span>
                    <strong>{draft.amenities.length ? draft.amenities.map(amenityLabel).join(", ") : "Not specified"}</strong>
                  </div>
                  <div><span>Photos</span><strong>{mediaCount} added</strong></div>
                </div>

                <div className="lf-declaration">
                  <label className="lf-declaration-label" htmlFor="lf-declaration-checkbox">
                    <input
                      id="lf-declaration-checkbox"
                      type="checkbox"
                      checked={draft.declarationAccepted}
                      disabled={publishing || roleState !== "allowed"}
                      onChange={(event) =>
                        updateDraft({ declarationAccepted: event.target.checked })
                      }
                    />
                    <span>
                      <strong>Publication declaration (required to publish)</strong>
                      I confirm that this listing is accurate, that I have authority to advertise the property, and that its photos and fees are complete. I understand that TrueStay may remove inaccurate or unauthorized listings and that publication is not identity or property verification. <Link href="/terms" className="lf-terms-link">Read the Terms of Use</Link>.
                    </span>
                  </label>
                  <p className="lf-field-note">
                    Saving as a draft does not require this declaration. Publishing records your
                    account, the property, the declaration version and timestamp. It does not mark
                    property authorization as verified.
                  </p>
                </div>
              </>
            )}

            {error && (
              <div className="auth-alert auth-error lf-error" role="alert">
                <span>{error}</span>
                {lastSaveAction && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={publishing}
                    onClick={() => void handleSaveListing(lastSaveAction === "publish")}
                  >
                    Retry
                  </button>
                )}
              </div>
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
                <button type="button" className="btn btn-secondary" onClick={goBack} disabled={publishing}>
                  Back
                </button>
              ) : (
                <span aria-hidden="true" />
              )}

              {step < 5 ? (
                <button type="button" className="btn btn-primary" onClick={goNext} disabled={publishing}>
                  Continue
                  <ArrowRightIcon width={16} height={16} />
                </button>
              ) : (
                <div className="lf-review-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void handleSaveListing(false)}
                    disabled={publishing || roleState !== "allowed"}
                  >
                    {savingMode === "draft" ? (
                      <>
                        <StatusSpinner /> Saving draft...
                      </>
                    ) : (
                      "Save as draft"
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={() => void handleSaveListing(true)}
                    disabled={publishing || roleState !== "allowed"}
                  >
                    {savingMode === "publish" ? (
                      <>
                        <StatusSpinner /> Publishing your property...
                      </>
                    ) : (
                      <>
                        Publish now
                        <CheckIcon width={16} height={16} />
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        <p className="lf-footnote">
          <CheckShieldIcon width={16} height={16} />
          Exact addresses stay private. Drafts remain private; published listings are not automatically
          verified. Identity checks and property authorization remain separate.
        </p>
      </section>

      <SiteFooter />
    </main>
  );
}
