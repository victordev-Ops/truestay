import {
  createBrowserClient as createSupabaseBrowserClient,
  createServerClient as createSupabaseServerClient,
  type CookieMethodsBrowser,
  type CookieMethodsServer,
} from "@supabase/ssr";
import {
  createClient as createSupabaseClient,
  type SupabaseClient,
} from "@supabase/supabase-js";
import {
  LISTING_DECLARATION_TEXT,
  LISTING_DECLARATION_VERSION,
  additionalFeeValidationError,
  inspectionDateTimeToIso,
  isSelfServiceRole,
  hasPublicContactDetails,
  percentageToBasisPoints,
  roleCanManageProperties,
  validateTenantInspectionWindow,
  validateUsername,
  type AdditionalFeeDraft,
  type AgentClientStage,
  type ClientInteractionType,
  type Database,
  type InspectionBookingStatus,
  type SelfServiceRole,
  type UserRole,
  type VerificationStatus,
  type VerificationType,
} from "@truestay/types";

export type TrueStaySupabaseClient = SupabaseClient<Database>;

// Only used as a fallback for the Next.js browser bundle. Mobile passes
// storageEnv explicitly because process.env is not available in Vite.
declare const process:
  | {
      env: {
        NEXT_PUBLIC_SUPABASE_URL?: string;
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
      };
    }
  | undefined;

/** Typed application error for auth/profile flows that need a stable code. */
export class TrueStayAuthError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "TrueStayAuthError";
    this.code = code;
  }
}

export type RoleOnboardingResult =
  | { status: "saved"; role: SelfServiceRole }
  | {
      status: "conflict";
      requestedRole: SelfServiceRole;
      currentRole: UserRole | null;
    };

export interface ParsedAuthCallback {
  code: string | null;
  next: string | null;
  error: string | null;
}

/**
 * Accept only same-origin, path-based redirect destinations.
 * Rejects absolute URLs, protocol-relative URLs, backslashes and control
 * characters so callback links cannot be used for open redirects.
 */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || value.length > 2048) {
    return null;
  }
  if (!value.startsWith("/") || value.startsWith("//")) {
    return null;
  }
  if (value.includes("\\") || /[\u0000-\u001f\u007f]/.test(value)) {
    return null;
  }
  if (/^\/(%2f|%5c)/i.test(value)) {
    return null;
  }

  try {
    const parsed = new URL(value, "https://truestay.invalid");
    if (parsed.origin !== "https://truestay.invalid") {
      return null;
    }
    const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    if (!normalized.startsWith("/") || normalized.startsWith("//")) {
      return null;
    }
    return normalized;
  } catch {
    return null;
  }
}

/** Build a web auth callback URL from the current origin. */
export function buildAuthCallbackUrlForOrigin(
  origin: string,
  next?: string | null,
): string {
  const destination = safeNextPath(next);
  const base = `${origin.replace(/\/+$/, "")}/auth/callback`;
  return destination ? `${base}?next=${encodeURIComponent(destination)}` : base;
}

/** Parse an auth callback URL (web query parameters or mobile deep link). */
export function parseAuthCallbackUrl(rawUrl: string): ParsedAuthCallback {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { code: null, next: null, error: "invalid callback url" };
  }

  const hashParams = new URLSearchParams(parsed.hash.replace(/^#/, ""));
  const pick = (key: string): string | null =>
    parsed.searchParams.get(key) ?? hashParams.get(key);

  const error =
    pick("error_description") ?? pick("error") ?? pick("error_code") ?? null;
  const code = pick("code");
  const next = safeNextPath(pick("next"));

  return { code, next, error };
}

export type PublicProperty =
  Database["public"]["Views"]["public_properties"]["Row"];

export type PublicPropertyMedia =
  Database["public"]["Views"]["public_property_media"]["Row"];

export type PublicPropertyAmenity =
  Database["public"]["Views"]["public_property_amenities"]["Row"];

export interface PublicPropertyImage {
  propertyId: string;
  url: string;
  position: number;
}

export interface PublicPropertyMediaItem extends PublicPropertyImage {
  mediaType: "image" | "video";
  mimeType: string;
  altText: string | null;
}

export type PublicPropertyFee =
  Database["public"]["Views"]["public_property_fees"]["Row"];

export interface PublishPropertyListingInput {
  ownerName: string;
  ownerIsCurrentUser: boolean;
  creatorRole: "agent" | "landlord" | "admin";
  purpose: Database["public"]["Enums"]["property_purpose"];
  propertyType: Database["public"]["Enums"]["property_type"];
  title: string;
  description: string;
  priceMinor: number;
  maintenanceFeeMinor: number | null;
  inspectionFeeAvailable?: boolean;
  inspectionFeeMinor?: number;
  bedrooms: number | null;
  bathrooms: number | null;
  toilets: number | null;
  state: string;
  city: string;
  area: string | null;
  exactAddress: string;
  latitude?: number | null;
  longitude?: number | null;
  amenitySlugs: string[];
  /** Additional property fees (agency, legal, caution, service charge, etc.). */
  additionalFees?: AdditionalFeeDraft[];
  /** Must be explicitly true before a listing can be published. */
  declarationAccepted?: boolean;
  photos: File[];
  /** Keep the saved property private as a draft when false. Defaults to true. */
  publish?: boolean;
  /**
   * Supabase Storage connection details for clients that are not running
   * inside Next.js (for example the Vite/Capacitor mobile app).
   */
  storageEnv?: SupabaseEnv;
  onPhotoUploadStateChange?: (
    index: number,
    state: "ready" | "uploading" | "uploaded" | "failed",
    details?: { path?: string; error?: string; progress?: number },
  ) => void;
}

export type PropertyContact =
  Database["public"]["Functions"]["get_property_contact"]["Returns"][number];

export interface SupabaseEnv {
  url: string;
  publishableKey: string;
}

export interface AsyncStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

function assertEnv(env: SupabaseEnv): void {
  if (!env.url || !env.publishableKey) {
    throw new Error("Supabase URL and publishable key are required.");
  }
}

/**
 * Anonymous, read-only client for public server-rendered pages.
 * It never persists a session and must only be used for data already exposed
 * through public views and grants.
 */
export function createPublicWebClient(env: SupabaseEnv): TrueStaySupabaseClient {
  assertEnv(env);
  return createSupabaseClient<Database>(env.url, env.publishableKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Browser client for Next.js client components.
 * Session persistence is cookie-based through @supabase/ssr.
 */
export function createWebBrowserClient(
  env: SupabaseEnv,
  cookies?: CookieMethodsBrowser,
): TrueStaySupabaseClient {
  assertEnv(env);
  return createSupabaseBrowserClient<Database>(
    env.url,
    env.publishableKey,
    cookies ? { cookies } : undefined,
  );
}

/**
 * Server client for Next.js Server Components, Server Actions, and route
 * handlers. Create a new client for every request.
 */
export function createWebServerClient(
  env: SupabaseEnv,
  cookies: CookieMethodsServer,
): TrueStaySupabaseClient {
  assertEnv(env);
  return createSupabaseServerClient<Database>(env.url, env.publishableKey, {
    cookies,
  });
}

/**
 * Mobile client for the Vite/Capacitor application.
 * Pass a Capacitor Preferences-backed adapter for secure persistence.
 */
export function createMobileClient(
  env: SupabaseEnv,
  storage?: AsyncStorageAdapter,
): TrueStaySupabaseClient {
  assertEnv(env);
  return createSupabaseClient<Database>(env.url, env.publishableKey, {
    auth: {
      flowType: "pkce",
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storage,
    },
  });
}

/**
 * Start a Google OAuth sign-in through Supabase Auth.
 * Returns the provider URL when `skipBrowserRedirect` is true so native
 * clients can open it in the system browser and receive the deep-link callback.
 */
export async function signInWithGoogle(
  client: TrueStaySupabaseClient,
  options: { redirectTo: string; skipBrowserRedirect?: boolean },
): Promise<string | null> {
  const { data, error } = await client.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: options.redirectTo,
      skipBrowserRedirect: options.skipBrowserRedirect,
      queryParams: { prompt: "select_account" },
    },
  });

  if (error) {
    throw error;
  }

  return data.url;
}

export interface EmailSignUpInput {
  email: string;
  password: string;
  fullName: string;
  emailRedirectTo: string;
}

export interface EmailAuthOutcome {
  userId: string;
  email: string | null;
  hasSession: boolean;
}

/** Register with email/password and explicit confirmation callback metadata. */
export async function signUpWithEmail(
  client: TrueStaySupabaseClient,
  input: EmailSignUpInput,
): Promise<EmailAuthOutcome> {
  const { data, error } = await client.auth.signUp({
    email: input.email.trim(),
    password: input.password,
    options: {
      data: { full_name: input.fullName.trim() },
      emailRedirectTo: input.emailRedirectTo,
    },
  });

  if (error) {
    throw error;
  }
  if (!data.user) {
    throw new TrueStayAuthError(
      "SIGNUP_FAILED",
      "Account creation did not return a user.",
    );
  }

  return {
    userId: data.user.id,
    email: data.user.email ?? null,
    hasSession: Boolean(data.session?.user),
  };
}

/** Sign in with email/password and require a real established session. */
export async function signInWithEmail(
  client: TrueStaySupabaseClient,
  credentials: { email: string; password: string },
): Promise<EmailAuthOutcome> {
  const { data, error } = await client.auth.signInWithPassword({
    email: credentials.email.trim(),
    password: credentials.password,
  });

  if (error) {
    throw error;
  }
  if (!data.user || !data.session?.user) {
    throw new TrueStayAuthError(
      "NO_SESSION",
      "Sign in did not establish a session. Please try again.",
    );
  }

  return {
    userId: data.session.user.id,
    email: data.session.user.email ?? null,
    hasSession: true,
  };
}

/** Exchange an OAuth/email callback code for a session. */
export async function exchangeAuthCode(
  client: TrueStaySupabaseClient,
  code: string,
): Promise<EmailAuthOutcome> {
  const { data, error } = await client.auth.exchangeCodeForSession(code);

  if (error) {
    throw error;
  }
  if (!data.session?.user || !data.user) {
    throw new TrueStayAuthError(
      "NO_SESSION",
      "The sign-in link did not establish a session.",
    );
  }

  return {
    userId: data.session.user.id,
    email: data.session.user.email ?? null,
    hasSession: true,
  };
}

/** Request a password recovery email. */
export async function requestPasswordReset(
  client: TrueStaySupabaseClient,
  email: string,
  redirectTo: string,
): Promise<void> {
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo,
  });

  if (error) {
    throw error;
  }
}

/** Update the authenticated user's password using Supabase Auth. */
export async function updatePassword(
  client: TrueStaySupabaseClient,
  newPassword: string,
): Promise<{ userId: string; email: string | null }> {
  const { data, error } = await client.auth.updateUser({ password: newPassword });

  if (error) {
    throw error;
  }
  if (!data.user) {
    throw new TrueStayAuthError(
      "PASSWORD_UPDATE_FAILED",
      "Password update did not return a user.",
    );
  }

  return { userId: data.user.id, email: data.user.email ?? null };
}

/**
 * Request an email address change through Supabase Auth.
 * The auth email is never changed by writing to the public profiles table.
 */
export async function requestEmailChange(
  client: TrueStaySupabaseClient,
  newEmail: string,
  redirectTo?: string,
): Promise<{ pendingEmail: string; userId: string }> {
  const trimmed = newEmail.trim();
  const { data, error } = await client.auth.updateUser(
    { email: trimmed },
    redirectTo ? { emailRedirectTo: redirectTo } : undefined,
  );

  if (error) {
    throw error;
  }
  if (!data.user) {
    throw new TrueStayAuthError(
      "EMAIL_UPDATE_FAILED",
      "Email update did not return a user.",
    );
  }

  const pendingEmail =
    typeof data.user.new_email === "string" && data.user.new_email.length > 0
      ? data.user.new_email
      : trimmed;

  return { pendingEmail, userId: data.user.id };
}

/**
 * Sign out through Supabase Auth. Callers must only clear local UI state
 * after this promise resolves; failures are thrown so the UI can stay
 * consistent with the still-active session.
 */
export async function signOutCurrentUser(
  client: TrueStaySupabaseClient,
): Promise<void> {
  const { error } = await client.auth.signOut();

  if (error && !isAuthSessionMissingError(error)) {
    throw error;
  }
}

export async function listPublishedProperties(
  client: TrueStaySupabaseClient,
  options: { limit?: number; beforePublishedAt?: string } = {},
): Promise<PublicProperty[]> {
  const limit = options.limit ?? 20;

  let query = client
    .from("public_properties")
    .select("*")
    .order("published_at", { ascending: false })
    .limit(limit);

  if (options.beforePublishedAt) {
    query = query.lt("published_at", options.beforePublishedAt);
  }

  const { data, error } = await query;

  if (error) {
    throw error;
  }

  return data ?? [];
}

export async function listPublishedPropertyMedia(
  client: TrueStaySupabaseClient,
  propertyIds: string[],
): Promise<PublicPropertyMediaItem[]> {
  if (propertyIds.length === 0) return [];

  const { data: media, error } = await client
    .from("public_property_media")
    .select("property_id, storage_path, position, media_type, mime_type, alt_text")
    .in("property_id", propertyIds)
    .order("position", { ascending: true });

  if (error) {
    throw error;
  }
  if (!media?.length) return [];

  const { data: signedUrls, error: signedUrlError } = await client.storage
    .from("property-media")
    .createSignedUrls(media.map((item) => item.storage_path), 60 * 60);

  if (signedUrlError) {
    throw signedUrlError;
  }

  const urlByPath = new Map(
    (signedUrls ?? []).map((item) => [item.path, item.signedUrl]),
  );

  if (media.some((item) => !urlByPath.get(item.storage_path))) {
    throw new Error("Unable to create secure URLs for all published property media.");
  }

  return media.flatMap((item) => {
    const url = urlByPath.get(item.storage_path);
    return url
      ? [{
          propertyId: item.property_id,
          url,
          position: item.position,
          mediaType: item.media_type,
          mimeType: item.mime_type,
          altText: item.alt_text,
        }]
      : [];
  });
}

/** Preserve image-only semantics for cards and feeds that render an <img>. */
export async function listPublishedPropertyImages(
  client: TrueStaySupabaseClient,
  propertyIds: string[],
): Promise<PublicPropertyImage[]> {
  const media = await listPublishedPropertyMedia(client, propertyIds);
  return media
    .filter((item) => item.mediaType === "image")
    .map(({ propertyId, url, position }) => ({ propertyId, url, position }));
}

export async function listPublishedPropertyFees(
  client: TrueStaySupabaseClient,
  propertyId: string,
): Promise<PublicPropertyFee[]> {
  const { data, error } = await client
    .from("public_property_fees")
    .select("*")
    .eq("property_id", propertyId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function listPublishedPropertyAmenities(
  client: TrueStaySupabaseClient,
  propertyId: string,
): Promise<PublicPropertyAmenity[]> {
  const { data, error } = await client
    .from("public_property_amenities")
    .select("*")
    .eq("property_id", propertyId)
    .order("category", { ascending: true })
    .order("name", { ascending: true });

  if (error) {
    throw error;
  }

  return data ?? [];
}

export async function listPublishedPropertyAmenitiesForProperties(
  client: TrueStaySupabaseClient,
  propertyIds: string[],
): Promise<Record<string, PublicPropertyAmenity[]>> {
  if (propertyIds.length === 0) return {};
  const { data, error } = await client
    .from("public_property_amenities")
    .select("*")
    .in("property_id", propertyIds)
    .order("category", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw error;
  return (data ?? []).reduce<Record<string, PublicPropertyAmenity[]>>((result, amenity) => {
    if (!amenity.property_id) return result;
    const list = result[amenity.property_id] ?? [];
    list.push(amenity);
    result[amenity.property_id] = list;
    return result;
  }, {});
}

type ListingPublishFailureCategory =
  | "authentication"
  | "authorization"
  | "database"
  | "storage";

function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  if ("code" in error && typeof error.code === "string") return error.code;
  if ("statusCode" in error && typeof error.statusCode === "string") return error.statusCode;
  return undefined;
}

function listingPublishFailureMessage(
  operation: string,
  category: ListingPublishFailureCategory,
  error: unknown,
): string {
  if (category === "authentication") {
    return "Your sign-in could not be confirmed. Sign in again before publishing.";
  }
  if (category === "authorization") {
    return "Publishing requires an authorized Agent or Landlord active role.";
  }
  if (category === "storage") {
    const photoNumber = operation.match(/photo (\d+)/i)?.[1];
    return `Photo${photoNumber ? ` ${photoNumber}` : ""} could not be uploaded to property storage. Your listing was not published; retry without reselecting your photos.`;
  }
  if (errorCode(error) === "42501") {
    return `Database permission was denied while trying to ${operation}. Confirm your authorized Agent or Landlord role is active.`;
  }
  return `We couldn't ${operation}. Your listing was not published; please try again.`;
}

function logListingPublishFailure(
  operation: string,
  category: ListingPublishFailureCategory,
  error: unknown,
): void {
  console.error("Property listing publish operation failed", {
    operation,
    category,
    code: errorCode(error),
  });
}

function makePropertySlug(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return `${base || "property"}-${crypto.randomUUID().slice(0, 8)}`;
}

function additionalFeeInsertRow(
  propertyId: string,
  userId: string,
  fee: AdditionalFeeDraft,
): Database["public"]["Tables"]["property_fees"]["Insert"] {
  if (additionalFeeValidationError(fee) !== null) {
    throw new Error("An additional property fee is invalid. Review the fee amount and details.");
  }
  if (fee.basis === "fixed") {
    const amountMinorBig = BigInt(fee.amount.trim()) * 100n;
    if (amountMinorBig > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error("An additional property fee is too large to save.");
    }
    return {
      property_id: propertyId,
      fee_type: fee.type,
      custom_label: fee.type === "other" ? fee.customLabel.trim() : null,
      amount_basis: "fixed",
      amount_minor: Number(amountMinorBig),
      percentage_basis_points: null,
      frequency: fee.frequency,
      description: fee.description.trim() || null,
      created_by: userId,
    };
  }
  const percentageBasisPoints = percentageToBasisPoints(fee.amount);
  if (percentageBasisPoints === null) {
    throw new Error("A percentage property fee is invalid.");
  }
  return {
    property_id: propertyId,
    fee_type: fee.type,
    custom_label: fee.type === "other" ? fee.customLabel.trim() : null,
    amount_basis: "percentage",
    amount_minor: null,
    percentage_basis_points: percentageBasisPoints,
    frequency: fee.frequency,
    description: fee.description.trim() || null,
    created_by: userId,
  };
}


function resolvePropertyStorageEnv(override?: SupabaseEnv): SupabaseEnv | null {
  if (override?.url && override.publishableKey) {
    return override;
  }
  if (typeof process === "undefined") return null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  return url && publishableKey ? { url, publishableKey } : null;
}

async function uploadPropertyPhotoWithProgress(
  client: TrueStaySupabaseClient,
  path: string,
  photo: File,
  onProgress: (percentage: number) => void,
  storageEnv?: SupabaseEnv,
): Promise<string> {
  const { data, error } = await client.auth.getSession();
  if (error) throw error;
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error("Your session has expired. Please sign in again.");

  const env = resolvePropertyStorageEnv(storageEnv);
  if (!env) {
    throw new Error("Supabase URL and publishable key are not configured.");
  }

  const encodedPath = path.split("/").map(encodeURIComponent).join("/");
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(
      "POST",
      `${env.url}/storage/v1/object/property-media/${encodedPath}`,
    );
    request.setRequestHeader("apikey", env.publishableKey);
    request.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    request.setRequestHeader("Content-Type", photo.type);
    request.setRequestHeader("x-upsert", "false");
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    };
    request.onerror = () => reject(new Error("Photo upload failed. Check your internet connection."));
    request.onabort = () => reject(new Error("Photo upload was cancelled."));
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve(path);
        return;
      }
      let message = "Photo upload failed.";
      try {
        const response = JSON.parse(request.responseText) as { message?: string; error?: string };
        message = response.message ?? response.error ?? message;
      } catch {
        // Keep the safe fallback message for non-JSON responses.
      }
      reject(new Error(message));
    };
    request.send(photo);
  });
}

export async function publishPropertyListing(
  client: TrueStaySupabaseClient,
  input: PublishPropertyListingInput,
): Promise<{ id: string; slug: string }> {
  if ((input.publish !== false && input.photos.length < 1) || input.photos.length > 6) {
    throw new Error(input.publish === false
      ? "Add no more than six photos."
      : "Add at least one photo and no more than six.");
  }
  for (const [index, photo] of input.photos.entries()) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) {
      throw new Error(`Photo ${index + 1} must be a JPG, PNG or WebP file.`);
    }
    if (photo.size <= 0 || photo.size > 10 * 1024 * 1024) {
      throw new Error(`Photo ${index + 1} must be 10 MB or smaller.`);
    }
  }
  if (
    [input.title, input.description, input.city, input.state, input.area ?? ""].some(
      hasPublicContactDetails,
    )
  ) {
    throw new Error("Remove phone numbers, emails or website links from public listing details.");
  }
  const inspectionFeeMinor = input.inspectionFeeAvailable === true ? (input.inspectionFeeMinor ?? 0) : 0;
  if (!Number.isSafeInteger(inspectionFeeMinor) || inspectionFeeMinor < 0 || inspectionFeeMinor > 100_000_000) {
    throw new Error("Enter a valid inspection fee in whole Naira.");
  }
  const additionalFees = input.additionalFees ?? [];
  if (additionalFees.length > 12) {
    throw new Error("Add no more than 12 additional property fees.");
  }
  for (const fee of additionalFees) {
    const feeError = additionalFeeValidationError(fee);
    if (feeError) throw new Error(feeError);
  }
  if (input.publish !== false && input.declarationAccepted !== true) {
    throw new Error("Confirm the publication declaration before publishing your property.");
  }

  const uploadedPaths: Array<{ path: string; photoIndex: number }> = [];
  const attemptedPaths: string[] = [];
  const failedPhotoIndexes = new Set<number>();
  let ownerPartyId: string | null = null;
  let propertyId: string | null = null;
  let mediaRowsSaved = false;
  let operation = "verify sign-in";
  let category: ListingPublishFailureCategory = "authentication";

  try {
    const { data: authData, error: authError } = await client.auth.getUser();
    if (authError) throw authError;
    if (!authData.user) throw new Error("No authenticated user.");

    const userId = authData.user.id;
    operation = "verify the active role";
    category = "database";
    const profile = await getOrRecoverProfileSummary(client, userId);
    const activeRole = profile.active_role ?? profile.primary_role;
    if (!roleCanManageProperties(activeRole)) {
      category = "authorization";
      throw new Error("The current active role cannot publish listings.");
    }
    if (
      input.creatorRole !== activeRole ||
      input.ownerIsCurrentUser !== (activeRole === "landlord")
    ) {
      category = "authorization";
      throw new Error("The listing role changed before publishing.");
    }

    operation = "create the ownership record";
    category = "database";
    const { data: ownerParty, error: ownerError } = await client
      .from("ownership_parties")
      .insert({
        party_type: "individual",
        display_name: input.ownerName.trim() || "Property owner",
        user_id: input.ownerIsCurrentUser ? userId : null,
        created_by: userId,
      })
      .select("id")
      .single();

    if (ownerError) throw ownerError;
    ownerPartyId = ownerParty.id;

    operation = "create the property draft";
    const { data: property, error: propertyError } = await client
      .from("properties")
      .insert({
        slug: makePropertySlug(input.title),
        created_by_user_id: userId,
        owner_party_id: ownerParty.id,
        purpose: input.purpose,
        property_type: input.propertyType,
        title: input.title.trim(),
        description: input.description.trim(),
        price_minor: input.priceMinor,
        maintenance_fee_minor: input.maintenanceFeeMinor,
        bedrooms: input.bedrooms,
        bathrooms: input.bathrooms,
        toilets: input.toilets,
        state: input.state,
        city: input.city,
        area: input.area,
        status: "draft",
      })
      .select("id, slug")
      .single();

    if (propertyError) throw propertyError;
    propertyId = property.id;

    operation = "save inspection fee availability";
    const { error: inspectionFeeError } = await client.rpc("set_property_inspection_fee_config", {
      _property_id: property.id,
      _available: input.inspectionFeeAvailable === true,
      _fee_minor: inspectionFeeMinor,
    });
    if (inspectionFeeError) throw inspectionFeeError;

    if (input.creatorRole === "agent") {
      operation = "create the agent representative record";
      const { error: representativeError } = await client
        .from("property_representatives")
        .insert({
          property_id: property.id,
          user_id: userId,
          representative_role: "agent",
          status: "pending",
          authorized_by_party_id: null,
          created_by: userId,
        });

      if (representativeError) throw representativeError;
    }

    operation = "save private property details";
    const { error: privateDetailsError } = await client
      .from("property_private_details")
      .insert({
        property_id: property.id,
        exact_address: input.exactAddress.trim(),
        latitude: input.latitude ?? null,
        longitude: input.longitude ?? null,
      });

    if (privateDetailsError) throw privateDetailsError;

    if (input.amenitySlugs.length > 0) {
      operation = "load the selected amenities";
      const { data: amenities, error: amenitiesError } = await client
        .from("amenities")
        .select("id, slug")
        .in("slug", input.amenitySlugs);

      if (amenitiesError) throw amenitiesError;
      if ((amenities ?? []).length !== new Set(input.amenitySlugs).size) {
        throw new Error("Some selected amenities are unavailable. Refresh and try again.");
      }

      operation = "save property amenities";
      const { error: propertyAmenitiesError } = await client
        .from("property_amenities")
        .insert(
          (amenities ?? []).map((amenity) => ({
            property_id: property.id,
            amenity_id: amenity.id,
          })),
        );

      if (propertyAmenitiesError) throw propertyAmenitiesError;
    }

    if (additionalFees.length > 0) {
      operation = "save additional property fees";
      category = "database";
      const { error: feesError } = await client
        .from("property_fees")
        .insert(additionalFees.map((fee) => additionalFeeInsertRow(property.id, userId, fee)));
      if (feesError) throw feesError;
    }

    const mediaRows: Database["public"]["Tables"]["property_media"]["Insert"][] = [];

    for (const [position, photo] of input.photos.entries()) {
      const extension = photo.type === "image/jpeg" ? "jpg" : photo.type.slice("image/".length);
      const requestedPath = `${property.id}/${crypto.randomUUID()}.${extension}`;
      attemptedPaths.push(requestedPath);
      operation = `upload photo ${position + 1}`;
      category = "storage";
      input.onPhotoUploadStateChange?.(position, "uploading", { progress: 0 });
      let storagePath: string;
      try {
        storagePath = await uploadPropertyPhotoWithProgress(
          client,
          requestedPath,
          photo,
          (progress) => input.onPhotoUploadStateChange?.(position, "uploading", { progress }),
          input.storageEnv,
        );
        uploadedPaths.push({ path: storagePath, photoIndex: position });
      } catch (uploadError) {
        failedPhotoIndexes.add(position);
        input.onPhotoUploadStateChange?.(position, "failed", {
          error: listingPublishFailureMessage(operation, "storage", uploadError),
        });
        throw uploadError;
      }
      input.onPhotoUploadStateChange?.(position, "uploaded", { path: storagePath, progress: 100 });
      // Persist the stable private-bucket path; signed URLs expire and are generated on reads.
      mediaRows.push({
        property_id: property.id,
        storage_path: storagePath,
        media_type: "image",
        mime_type: photo.type,
        position,
        alt_text: `${input.title} photo ${position + 1}`,
        status: "approved",
        created_by: userId,
      });
    }

    if (mediaRows.length > 0) {
      operation = "save property image records";
      category = "database";
      const { error: mediaError } = await client.from("property_media").insert(mediaRows);
      if (mediaError) throw mediaError;
      mediaRowsSaved = true;
    }

    if (input.publish === false) {
      // The listing and its media remain private under the existing draft RLS rules.
      return { id: property.id, slug: property.slug };
    }

    operation = "record the publication declaration";
    category = "database";
    const { error: declarationError } = await client
      .from("property_publication_declarations")
      .insert({
        property_id: property.id,
        user_id: userId,
        declaration_version: LISTING_DECLARATION_VERSION,
        declaration_text: LISTING_DECLARATION_TEXT,
      });
    if (declarationError) throw declarationError;

    operation = "publish the property";
    category = "database";
    const { data: published, error: publishError } = await client
      .from("properties")
      .update({ status: "published" })
      .eq("id", property.id)
      .select("id, slug")
      .single();

    if (publishError) {
      operation = "confirm the property's publish status";
      const { data: current, error: statusError } = await client
        .from("properties")
        .select("id, slug, status")
        .eq("id", property.id)
        .maybeSingle();

      if (!statusError && current?.status === "published") {
        return { id: current.id, slug: current.slug };
      }

      operation = "publish the property";
      throw publishError;
    }
    return { id: published.id, slug: published.slug };
  } catch (error) {
    logListingPublishFailure(operation, category, error);
    const failureMessage = listingPublishFailureMessage(operation, category, error);
    const cleanupFailures: string[] = [];
    let cleanupAllowed = true;
    let propertyDeleted = propertyId === null;

    if (propertyId) {
      try {
        const { data: current, error: statusError } = await client
          .from("properties")
          .select("status")
          .eq("id", propertyId)
          .maybeSingle();

        if (statusError) {
          console.error("Property listing cleanup operation failed", {
            operation: "check draft status",
            code: errorCode(statusError),
          });
          cleanupFailures.push("the draft status could not be confirmed");
          cleanupAllowed = false;
        } else if (current?.status === "published") {
          cleanupFailures.push("the listing may already be live; check property search before retrying");
          cleanupAllowed = false;
        } else if (!current) {
          propertyDeleted = true;
        }
      } catch (statusError) {
        console.error("Property listing cleanup operation failed", {
          operation: "check draft status",
          code: errorCode(statusError),
        });
        cleanupFailures.push("the draft status could not be confirmed");
        cleanupAllowed = false;
      }
    }

    if (cleanupAllowed) {
      let storageCleanupSucceeded = true;
      if (attemptedPaths.length > 0 && propertyId) {
        try {
          const { error: storageCleanupError } = await client.storage
            .from("property-media")
            .remove(attemptedPaths);
          if (storageCleanupError) {
            storageCleanupSucceeded = false;
            console.error("Property listing cleanup operation failed", {
              operation: "remove uploaded storage objects",
              code: errorCode(storageCleanupError),
            });
            cleanupFailures.push("uploaded images could not be removed; the draft was retained");
          } else {
            for (const uploaded of uploadedPaths) {
              if (!failedPhotoIndexes.has(uploaded.photoIndex)) {
                input.onPhotoUploadStateChange?.(uploaded.photoIndex, "ready");
              }
            }
          }
        } catch (storageCleanupError) {
          storageCleanupSucceeded = false;
          console.error("Property listing cleanup operation failed", {
            operation: "remove uploaded storage objects",
            code: errorCode(storageCleanupError),
          });
          cleanupFailures.push("uploaded images could not be removed; the draft was retained");
        }
      }

      if (propertyId && storageCleanupSucceeded) {
        let propertyCleanupFailed = false;
        try {
          const { data: deleted, error: propertyCleanupError } = await client
            .from("properties")
            .delete()
            .eq("id", propertyId)
            .select("id")
            .maybeSingle();
          if (propertyCleanupError) {
            propertyCleanupFailed = true;
            console.error("Property listing cleanup operation failed", {
              operation: "delete incomplete property draft",
              code: errorCode(propertyCleanupError),
            });
            cleanupFailures.push("the incomplete property draft could not be removed");
          } else {
            propertyDeleted = propertyDeleted || Boolean(deleted);
            if (!propertyDeleted) {
              propertyCleanupFailed = true;
              console.error("Property listing cleanup operation failed", {
                operation: "delete incomplete property draft",
                code: undefined,
              });
              cleanupFailures.push("The incomplete draft could not be removed from your listings");
            }
          }
        } catch (propertyCleanupError) {
          propertyCleanupFailed = true;
          console.error("Property listing cleanup operation failed", {
            operation: "delete incomplete property draft",
            code: errorCode(propertyCleanupError),
          });
          cleanupFailures.push("the incomplete property draft could not be removed");
        }

        if (propertyCleanupFailed && mediaRowsSaved) {
          try {
            const { error: mediaCleanupError } = await client
              .from("property_media")
              .delete()
              .eq("property_id", propertyId);
            if (mediaCleanupError) {
              console.error("Property listing cleanup operation failed", {
                operation: "remove uncommitted property media records",
                code: errorCode(mediaCleanupError),
              });
              cleanupFailures.push("uncommitted image records could not be removed");
            }
          } catch (mediaCleanupError) {
            console.error("Property listing cleanup operation failed", {
              operation: "remove uncommitted property media records",
              code: errorCode(mediaCleanupError),
            });
            cleanupFailures.push("uncommitted image records could not be removed");
          }
        }
      }

      if (ownerPartyId && propertyDeleted) {
        try {
          const { error: ownerCleanupError } = await client
            .from("ownership_parties")
            .delete()
            .eq("id", ownerPartyId);
          if (ownerCleanupError) {
            console.error("Property listing cleanup operation failed", {
              operation: "delete unused ownership record",
              code: errorCode(ownerCleanupError),
            });
            cleanupFailures.push("the unused ownership record could not be removed");
          }
        } catch (ownerCleanupError) {
          console.error("Property listing cleanup operation failed", {
            operation: "delete unused ownership record",
            code: errorCode(ownerCleanupError),
          });
          cleanupFailures.push("the unused ownership record could not be removed");
        }
      }
    }

    const cleanupNote = cleanupFailures.length
      ? ` Cleanup also needs attention: ${cleanupFailures.join("; ")}.`
      : "";
    throw new Error(`${failureMessage}${cleanupNote}`, { cause: error });
  }
}

export async function getPublishedPropertyBySlug(
  client: TrueStaySupabaseClient,
  slug: string,
): Promise<PublicProperty | null> {
  const { data, error } = await client
    .from("public_properties")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

export async function getPropertyContact(
  client: TrueStaySupabaseClient,
  propertyId: string,
): Promise<PropertyContact | null> {
  const { data, error } = await client.rpc("get_property_contact", {
    _property_id: propertyId,
  });

  if (error) {
    throw error;
  }

  return data?.[0] ?? null;
}

export async function getMyProfile(
  client: TrueStaySupabaseClient,
): Promise<Database["public"]["Tables"]["profiles"]["Row"] | null> {
  const { data: userData, error: userError } = await client.auth.getUser();

  if (userError) {
    throw userError;
  }

  if (!userData.user) {
    return null;
  }

  const { data, error } = await client
    .from("profiles")
    .select("*")
    .eq("id", userData.user.id)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

export type ProfileSummary = Pick<
  Database["public"]["Tables"]["profiles"]["Row"],
  "id" | "full_name" | "username" | "primary_role" | "active_role" | "avatar_path"
>;

/**
 * Load the small profile slice needed by authentication and onboarding flows.
 * Prefer this over getMyProfile when the caller already has the authenticated
 * user id, because it avoids an extra network round-trip to auth.getUser().
 */
export async function getProfileSummary(
  client: TrueStaySupabaseClient,
  userId: string,
): Promise<ProfileSummary | null> {
  const { data, error } = await client
    .from("profiles")
    .select("id, full_name, username, primary_role, active_role, avatar_path")
    .eq("id", userId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data;
}

/**
 * Load the authenticated user's profile, safely creating the profile row
 * through the restricted RPC if it is missing (for example accounts created
 * before the auth trigger existed). Never assigns a role.
 */
export async function getOrRecoverProfileSummary(
  client: TrueStaySupabaseClient,
  userId: string,
): Promise<ProfileSummary> {
  const existing = await getProfileSummary(client, userId);
  if (existing) {
    return existing;
  }

  const { error } = await client.rpc("ensure_own_profile");
  if (error) {
    throw error;
  }

  const recovered = await getProfileSummary(client, userId);
  if (!recovered) {
    throw new TrueStayAuthError(
      "PROFILE_UNAVAILABLE",
      "Your profile could not be loaded or created.",
    );
  }

  return recovered;
}

/** Save the authenticated user's own username (validated and unique in Postgres). */
export async function updateUsername(
  client: TrueStaySupabaseClient,
  userId: string,
  rawUsername: string,
): Promise<{ username: string }> {
  const validation = validateUsername(rawUsername);
  if (!validation.ok) {
    throw new TrueStayAuthError("INVALID_USERNAME", validation.message);
  }

  const { data, error } = await client
    .from("profiles")
    .update({ username: validation.username })
    .eq("id", userId)
    .select("id, username")
    .maybeSingle();

  if (error) {
    throw error;
  }
  if (!data) {
    throw new TrueStayAuthError(
      "PROFILE_UPDATE_FAILED",
      "Your profile could not be updated. Please try again.",
    );
  }

  return { username: data.username ?? validation.username };
}

/** Safe user-facing copy for username update failures. */
export function describeUsernameError(error: unknown): string {
  if (error instanceof TrueStayAuthError && error.code === "INVALID_USERNAME") {
    return error.message;
  }

  const { code, message } = readError(error);
  const text = message.toLowerCase();

  if (
    code === "23505" ||
    text.includes("profiles_username_unique_idx") ||
    text.includes("duplicate key") ||
    text.includes("already taken")
  ) {
    return "That username is already taken. Try another one.";
  }
  if (code === "23514" || text.includes("profiles_username_format")) {
    return "Use lowercase letters, numbers and underscores, starting with a letter.";
  }
  if (code === "28000" || text.includes("authentication required")) {
    return "Your session has expired. Please sign in again.";
  }
  if (code === "42501" || text.includes("row-level security")) {
    return "You can only change your own username.";
  }
  if (code === "42883" || code === "PGRST202") {
    return "Profile updates are temporarily unavailable. Please try again shortly.";
  }
  if (text.includes("failed to fetch") || text.includes("network")) {
    return "We couldn’t reach TrueStay. Check your connection and try again.";
  }

  return "We couldn’t save your username. Please try again.";
}

export type RoleVerificationSummary = {
  role: SelfServiceRole;
  verification_type: VerificationType;
  status: VerificationStatus;
};

/** Read the roles granted to a user. Admin is returned so UIs can protect it. */
export async function listGrantedRoles(
  client: TrueStaySupabaseClient,
  userId: string,
): Promise<UserRole[]> {
  const { data, error } = await client
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);

  if (error) {
    throw error;
  }

  const roles: UserRole[] = [];
  for (const row of data ?? []) {
    const role = (row as { role?: unknown }).role;
    if (
      role === "tenant" ||
      role === "agent" ||
      role === "landlord" ||
      role === "artisan" ||
      role === "admin"
    ) {
      roles.push(role);
    }
  }
  return roles;
}

/** Read the caller's verification records. Verification is separate from activation. */
export async function listOwnRoleVerifications(
  client: TrueStaySupabaseClient,
  userId: string,
): Promise<RoleVerificationSummary[]> {
  const { data, error } = await client
    .from("role_verifications")
    .select("role, verification_type, status")
    .eq("user_id", userId);

  if (error) {
    throw error;
  }

  const records: RoleVerificationSummary[] = [];
  for (const row of data ?? []) {
    const role = (row as { role?: unknown }).role;
    const verificationType = (row as { verification_type?: unknown }).verification_type;
    const status = (row as { status?: unknown }).status;
    if (
      typeof role === "string" &&
      isSelfServiceRole(role) &&
      (verificationType === "identity" || verificationType === "agent") &&
      (status === "unverified" ||
        status === "pending" ||
        status === "verified" ||
        status === "rejected")
    ) {
      records.push({
        role,
        verification_type: verificationType,
        status,
      });
    }
  }
  return records;
}

export interface ActivateRoleOptions {
  /**
   * When the caller already knows whether the role is granted in user_roles,
   * pass it here to avoid an expected failing RPC call in the browser console.
   * Backend RPCs remain authoritative regardless of this hint.
   */
  isGranted?: boolean;
}

/**
 * Activate a self-service role for the signed-in account.
 * Existing granted roles are switched through switch_active_role. Roles not yet
 * granted are requested through request_additional_role (which records pending
 * verification separately) and then switched. Admin is rejected in both the
 * client helper and the database RPCs.
 */
export async function activateSelfServiceRole(
  client: TrueStaySupabaseClient,
  role: SelfServiceRole,
  options: ActivateRoleOptions = {},
): Promise<{ role: SelfServiceRole }> {
  if (!isSelfServiceRole(role)) {
    throw new TrueStayAuthError("22023", "Choose a supported non-admin role.");
  }

  if (options.isGranted === false) {
    const request = await client.rpc("request_additional_role", { _role: role });
    if (request.error && readError(request.error).code !== "23505") {
      throw request.error;
    }

    const switchAfterGrant = await client.rpc("switch_active_role", { _role: role });
    if (switchAfterGrant.error) {
      throw switchAfterGrant.error;
    }

    return { role };
  }

  const firstSwitch = await client.rpc("switch_active_role", { _role: role });
  if (!firstSwitch.error) {
    return { role };
  }

  if (!isRoleNotGrantedError(firstSwitch.error)) {
    throw firstSwitch.error;
  }

  const request = await client.rpc("request_additional_role", { _role: role });
  if (request.error && readError(request.error).code !== "23505") {
    throw request.error;
  }

  const secondSwitch = await client.rpc("switch_active_role", { _role: role });
  if (secondSwitch.error) {
    throw secondSwitch.error;
  }

  return { role };
}

export type ManagedPropertyRow = Pick<
  Database["public"]["Tables"]["properties"]["Row"],
  | "id"
  | "slug"
  | "title"
  | "purpose"
  | "property_type"
  | "price_minor"
  | "currency"
  | "bedrooms"
  | "bathrooms"
  | "state"
  | "city"
  | "area"
  | "status"
  | "owner_party_id"
  | "created_by_user_id"
  | "updated_at"
>;

export type ManagedPropertyItem = ManagedPropertyRow & {
  relationship: "owner" | "creator" | "representative";
};

export type OwnershipPartySummary = Pick<
  Database["public"]["Tables"]["ownership_parties"]["Row"],
  "id" | "user_id" | "party_type" | "display_name" | "created_by"
>;

export type RepresentativeSummary = Pick<
  Database["public"]["Tables"]["property_representatives"]["Row"],
  "id" | "property_id" | "user_id" | "representative_role" | "status" | "created_at"
>;

/**
 * Load properties managed by the authenticated user (created by them, owned
 * through an ownership party linked to their account, or assigned as an active
 * representative). RLS remains the authoritative access boundary.
 */
export async function listManagedPropertiesForUser(
  client: TrueStaySupabaseClient,
  userId: string,
): Promise<{
  properties: ManagedPropertyItem[];
  ownershipParties: OwnershipPartySummary[];
  representatives: RepresentativeSummary[];
}> {
  const [partiesResult, ownRepsResult, createdPropsResult] = await Promise.all([
    client
      .from("ownership_parties")
      .select("id, user_id, party_type, display_name, created_by")
      .or(`user_id.eq.${userId},created_by.eq.${userId}`),
    client
      .from("property_representatives")
      .select("id, property_id, user_id, representative_role, status, created_at")
      .eq("user_id", userId),
    client
      .from("properties")
      .select(
        "id, slug, title, purpose, property_type, price_minor, currency, bedrooms, bathrooms, state, city, area, status, owner_party_id, created_by_user_id, updated_at",
      )
      .eq("created_by_user_id", userId)
      .order("updated_at", { ascending: false })
      .limit(50),
  ]);

  if (partiesResult.error) throw partiesResult.error;
  if (ownRepsResult.error) throw ownRepsResult.error;
  if (createdPropsResult.error) throw createdPropsResult.error;

  const ownershipParties = (partiesResult.data ?? []) as OwnershipPartySummary[];
  const ownReps = (ownRepsResult.data ?? []) as RepresentativeSummary[];
  const ownedPartyIds = new Set(
    ownershipParties
      .filter((party) => party.user_id === userId)
      .map((party) => party.id),
  );
  const representedPropertyIds = Array.from(
    new Set(
      ownReps
        .filter((rep) => rep.status === "active")
        .map((rep) => rep.property_id),
    ),
  );

  const byId = new Map<string, ManagedPropertyItem>();

  for (const row of (createdPropsResult.data ?? []) as ManagedPropertyRow[]) {
    byId.set(row.id, {
      ...row,
      relationship: ownedPartyIds.has(row.owner_party_id) ? "owner" : "creator",
    });
  }

  const missingRepIds = representedPropertyIds.filter((id) => !byId.has(id));
  if (missingRepIds.length > 0) {
    const { data, error } = await client
      .from("properties")
      .select(
        "id, slug, title, purpose, property_type, price_minor, currency, bedrooms, bathrooms, state, city, area, status, owner_party_id, created_by_user_id, updated_at",
      )
      .in("id", missingRepIds)
      .order("updated_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    for (const row of (data ?? []) as ManagedPropertyRow[]) {
      byId.set(row.id, {
        ...row,
        relationship: ownedPartyIds.has(row.owner_party_id)
          ? "owner"
          : "representative",
      });
    }
  }

  if (ownedPartyIds.size > 0) {
    const { data, error } = await client
      .from("properties")
      .select(
        "id, slug, title, purpose, property_type, price_minor, currency, bedrooms, bathrooms, state, city, area, status, owner_party_id, created_by_user_id, updated_at",
      )
      .in("owner_party_id", Array.from(ownedPartyIds))
      .order("updated_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    for (const row of (data ?? []) as ManagedPropertyRow[]) {
      if (!byId.has(row.id)) {
        byId.set(row.id, { ...row, relationship: "owner" });
      }
    }
  }

  const allPropertyIds = Array.from(byId.keys());
  let representatives: RepresentativeSummary[] = ownReps;
  if (allPropertyIds.length > 0) {
    const { data, error } = await client
      .from("property_representatives")
      .select("id, property_id, user_id, representative_role, status, created_at")
      .in("property_id", allPropertyIds)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw error;
    representatives = (data ?? []) as RepresentativeSummary[];
  }

  const properties = Array.from(byId.values()).sort((a, b) =>
    b.updated_at.localeCompare(a.updated_at),
  );

  return { properties, ownershipParties, representatives };
}

function isRoleNotGrantedError(error: unknown): boolean {
  const { code, message } = readError(error);
  return code === "42501" && message.toLowerCase().includes("you do not have this role");
}

/** Safe user-facing copy for role switching/activation failures. */
export function describeRoleManagementError(error: unknown): string {
  const { code, message } = readError(error);
  const text = message.toLowerCase();

  if (code === "28000" || text.includes("authentication required")) {
    return "Your session has expired. Please sign in again.";
  }
  if (
    text.includes("admin role") ||
    text.includes("admin accounts cannot") ||
    text.includes("admin role cannot")
  ) {
    return "Administrator access is protected and cannot be selected or granted here.";
  }
  if (text.includes("account is deleted")) {
    return "This account is no longer active.";
  }
  if (text.includes("you do not have this role")) {
    return "That role isn’t available on this account yet.";
  }
  if (code === "22023" || text.includes("choose a valid non-admin role")) {
    return "Choose a supported role.";
  }
  if (code === "23505" || text.includes("already has this role")) {
    return "This role is already on your account.";
  }
  if (code === "P0002" || text.includes("profile not found")) {
    return "Your profile is not ready yet. Refresh and try again.";
  }
  if (
    code === "42883" ||
    code === "PGRST202" ||
    text.includes("could not find the function")
  ) {
    return "Role switching is temporarily unavailable. Please try again shortly.";
  }
  if (text.includes("failed to fetch") || text.includes("network")) {
    return "We couldn’t reach TrueStay. Check your connection and try again.";
  }

  return "We couldn’t update your active role. Please try again.";
}

/** Persist the user's first self-service role through the audited RPC. */
export async function completeRoleOnboarding(
  client: TrueStaySupabaseClient,
  role: SelfServiceRole,
): Promise<void> {
  const { error } = await client.rpc("complete_role_onboarding", { _role: role });

  if (error) {
    throw error;
  }
}

/**
 * Persist the first role, then verify the stored primary_role instead of
 * trusting an error code such as SQLSTATE 23505. Retried submissions are only
 * successful when the persisted role matches the requested role; a different
 * persisted primary role is reported as a conflict.
 */
export async function completeRoleOnboardingVerified(
  client: TrueStaySupabaseClient,
  userId: string,
  role: SelfServiceRole,
): Promise<RoleOnboardingResult> {
  if (!isSelfServiceRole(role)) {
    throw new TrueStayAuthError("22023", "Choose a supported non-admin role.");
  }

  const { error: rpcError } = await client.rpc("complete_role_onboarding", {
    _role: role,
  });

  let profile: ProfileSummary | null = null;
  let profileError: unknown = null;

  try {
    profile = await getOrRecoverProfileSummary(client, userId);
  } catch (error) {
    profileError = error;
  }

  if (profile?.primary_role === role) {
    return { status: "saved", role };
  }

  const rpcCode = rpcError ? readError(rpcError).code : "";

  if (profile?.primary_role) {
    if (!rpcError || rpcCode === "23505") {
      return {
        status: "conflict",
        requestedRole: role,
        currentRole: profile.primary_role,
      };
    }
  }

  if (profileError) {
    // The RPC may have succeeded (or returned 23505), but without a readable
    // profile we cannot safely claim success or a role conflict.
    throw new TrueStayAuthError(
      "PROFILE_LOAD_FAILED",
      "Your profile could not be loaded to confirm the saved role.",
    );
  }
  if (rpcError) {
    throw rpcError;
  }

  throw new TrueStayAuthError(
    "ROLE_NOT_PERSISTED",
    "Your role could not be confirmed after saving.",
  );
}

function readError(error: unknown): {
  code: string;
  message: string;
  name: string;
} {
  if (typeof error === "string") {
    return { code: "", message: error, name: "" };
  }

  if (error && typeof error === "object") {
    const value = error as {
      code?: unknown;
      message?: unknown;
      error_description?: unknown;
      error?: unknown;
      name?: unknown;
    };

    return {
      code: typeof value.code === "string" ? value.code : "",
      name: typeof value.name === "string" ? value.name : "",
      message: [
        typeof value.message === "string" ? value.message : "",
        typeof value.error_description === "string" ? value.error_description : "",
        typeof value.error === "string" ? value.error : "",
      ]
        .filter(Boolean)
        .join(" "),
    };
  }

  return { code: "", message: "", name: "" };
}

/** True when the error indicates there is simply no active session. */
export function isAuthSessionMissingError(error: unknown): boolean {
  const { code, message, name } = readError(error);
  const text = message.toLowerCase();

  return (
    name === "AuthSessionMissingError" ||
    code === "session_not_found" ||
    text.includes("auth session missing") ||
    text.includes("session_not_found")
  );
}

/**
 * Convert authentication/provider errors into safe, user-facing copy.
 * Raw provider/database messages are never rendered directly.
 */
export function describeAuthError(
  error: unknown,
  fallback = "Something went wrong. Please try again.",
): string {
  const { code, message } = readError(error);
  const text = message.toLowerCase();

  if (code === "invalid_credentials" || text.includes("invalid login credentials")) {
    return "The email or password is incorrect. Please try again.";
  }
  if (text.includes("email not confirmed") || text.includes("email_not_confirmed")) {
    return "Please confirm your email address before signing in. Check your inbox for the confirmation link.";
  }
  if (
    text.includes("user already registered") ||
    text.includes("already been registered") ||
    text.includes("email address already in use") ||
    text.includes("email already registered") ||
    text.includes("email exists")
  ) {
    return "An account with this email already exists. Try signing in instead.";
  }
  if (
    text.includes("must be different") ||
    text.includes("same as the current email") ||
    text.includes("current email address")
  ) {
    return "That is already your current email address.";
  }
  if (
    text.includes("unable to validate email address") ||
    text.includes("invalid format") ||
    text.includes("invalid email")
  ) {
    return "Enter a valid email address.";
  }
  if (
    text.includes("reauthentication") ||
    text.includes("nonce") ||
    text.includes("requires recent login")
  ) {
    return "For security, please sign in again before making this change.";
  }
  if (text.includes("new password should be different") || text.includes("same password")) {
    return "Choose a password that is different from your current password.";
  }
  if (
    text.includes("provider is not enabled") ||
    text.includes("unsupported provider") ||
    text.includes("provider not enabled")
  ) {
    return "Google sign-in is not enabled for this environment yet. Use email and password, or try again later.";
  }
  if (text.includes("email rate limit") || text.includes("over_email_send_rate_limit")) {
    return "Too many emails have been sent. Please wait a few minutes and try again.";
  }
  if (text.includes("password should be at least") || text.includes("weak_password")) {
    return "Use a password with at least 8 characters.";
  }
  if (text.includes("auth session missing") || text.includes("session_not_found")) {
    return "Your session has expired. Please sign in again.";
  }
  if (text.includes("signup is disabled") || text.includes("signups not allowed")) {
    return "Account creation is currently unavailable. Please try again later.";
  }
  if (text.includes("access denied") || text.includes("access_denied") || text.includes("cancelled")) {
    return "Sign-in was cancelled. You can try again whenever you are ready.";
  }
  if (text.includes("network") || text.includes("failed to fetch")) {
    return "We couldn’t reach TrueStay. Check your connection and try again.";
  }

  return fallback;
}

/** Convert onboarding RPC failures into safe, actionable copy. */
export function describeOnboardingError(error: unknown): string {
  const { code, message } = readError(error);
  const text = message.toLowerCase();

  if (code === "23505" || text.includes("already been selected")) {
    return "A different primary role is already saved for this account. Each account has one primary role; request an additional role from your account instead.";
  }
  if (code === "22023" || text.includes("choose a valid non-admin role")) {
    return "That role can’t be selected for this account.";
  }
  if (code === "28000" || text.includes("authentication required")) {
    return "Your session has expired. Please sign in again to finish setup.";
  }
  if (code === "42501") {
    return "This account cannot complete onboarding here. Please sign in again.";
  }
  if (code === "P0002" || text.includes("profile not found")) {
    return "Your profile is not ready yet. Please refresh and try again.";
  }
  if (code === "ROLE_NOT_PERSISTED" || code === "PROFILE_LOAD_FAILED") {
    return "We couldn’t confirm that your role was saved. Refresh or try again.";
  }
  if (
    code === "42883" ||
    code === "PGRST202" ||
    text.includes("could not find the function")
  ) {
    return "Role setup is temporarily unavailable. Please try again shortly.";
  }

  return "We couldn’t save your role. Please check your connection and try again.";
}

export class TrueStayAccountDeletionError extends TrueStayAuthError {
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable = false) {
    super(code, message);
    this.name = "TrueStayAccountDeletionError";
    this.retryable = retryable;
  }
}

export interface AccountDeletionInput {
  confirmation: string;
  password?: string;
}

type FunctionErrorPayload = {
  code: string;
  retryable: boolean;
};

async function extractFunctionError(error: unknown): Promise<FunctionErrorPayload> {
  const value =
    typeof error === "object" && error !== null
      ? (error as { context?: unknown; status?: unknown })
      : null;

  const context = value?.context;
  if (
    context &&
    typeof context === "object" &&
    "json" in context &&
    typeof (context as { json?: unknown }).json === "function"
  ) {
    try {
      const payload = await (context as { json: () => Promise<unknown> }).json();
      if (payload && typeof payload === "object" && "error" in payload) {
        const nested = (payload as { error?: unknown }).error;
        if (nested && typeof nested === "object") {
          const code = (nested as { code?: unknown }).code;
          const retryable = (nested as { retryable?: unknown }).retryable;
          if (typeof code === "string" && code.length > 0) {
            return { code, retryable: retryable === true };
          }
        }
      }
    } catch {
      // Fall through to safe generic handling below.
    }
  }

  const read = readError(error);
  const status = typeof value?.status === "number" ? value.status : undefined;
  const text = read.message.toLowerCase();

  if (
    status === 404 ||
    read.code === "PGRST202" ||
    text.includes("function not found") ||
    text.includes("failed to send a request") ||
    text.includes("not found")
  ) {
    return { code: "ACCOUNT_DELETE_UNAVAILABLE", retryable: true };
  }
  if (read.code) {
    return { code: read.code, retryable: false };
  }
  if (text.includes("failed to fetch") || text.includes("network")) {
    return { code: "NETWORK_ERROR", retryable: true };
  }
  return { code: "ACCOUNT_DELETE_FAILED", retryable: true };
}

/**
 * Invoke the server-verified account deletion Edge Function.
 * The browser/mobile client never receives service-role credentials.
 */
export async function requestAccountDeletion(
  client: TrueStaySupabaseClient,
  input: AccountDeletionInput,
): Promise<void> {
  const body: Record<string, unknown> = {
    confirmation: input.confirmation,
  };
  if (input.password) {
    body.password = input.password;
  }

  let data: unknown = null;
  let error: unknown = null;
  try {
    const result = await client.functions.invoke("delete-account", { body });
    data = result.data;
    error = result.error;
  } catch (thrown) {
    error = thrown;
  }

  if (error) {
    const parsed = await extractFunctionError(error);
    throw new TrueStayAccountDeletionError(
      parsed.code,
      describeAccountDeletionError(new TrueStayAuthError(parsed.code, "")),
      parsed.retryable,
    );
  }

  const payload =
    typeof data === "object" && data !== null
      ? (data as { ok?: unknown; error?: { code?: unknown; retryable?: unknown } })
      : null;

  if (payload?.error && typeof payload.error === "object") {
    const code =
      typeof payload.error.code === "string"
        ? payload.error.code
        : "ACCOUNT_DELETE_FAILED";
    throw new TrueStayAccountDeletionError(
      code,
      describeAccountDeletionError(new TrueStayAuthError(code, "")),
      payload.error.retryable === true,
    );
  }

  if (payload?.ok !== true) {
    throw new TrueStayAccountDeletionError(
      "ACCOUNT_DELETE_FAILED",
      "We couldn’t delete your account. Please try again.",
      true,
    );
  }
}

/** Safe user-facing copy for server-side account deletion failures. */
export function describeAccountDeletionError(error: unknown): string {
  const { code, message } = readError(error);
  const text = message.toLowerCase();

  if (code === "PASSWORD_REQUIRED") {
    return "Enter your current password to confirm account deletion.";
  }
  if (code === "INVALID_PASSWORD") {
    return "The password you entered is incorrect.";
  }
  if (code === "RECENT_LOGIN_REQUIRED") {
    return "For security, sign out and sign in again before deleting your account.";
  }
  if (code === "CONFIRMATION_REQUIRED") {
    return "Type DELETE to confirm account deletion.";
  }
  if (
    code === "UNAUTHORIZED" ||
    code === "28000" ||
    text.includes("authentication required") ||
    text.includes("session")
  ) {
    return "Your session has expired. Sign in again to delete your account.";
  }
  if (code === "RATE_LIMITED") {
    return "Too many attempts. Please wait a moment and try again.";
  }
  if (code === "ACCOUNT_DELETE_UNAVAILABLE") {
    return "Account deletion isn’t available in this environment yet. Please try again later or contact support.";
  }
  if (code === "STORAGE_CLEANUP_FAILED") {
    return "We couldn’t remove your profile photo. Please try again.";
  }
  if (code === "AUTH_DELETE_FAILED") {
    return "Your account data was removed, but we couldn’t finish closing the sign-in record. Try again or contact support.";
  }
  if (code === "ACCOUNT_DELETE_FAILED" || code === "PROFILE_READ_FAILED") {
    return "We couldn’t delete your account right now. Please try again.";
  }
  if (code === "SERVICE_UNAVAILABLE") {
    return "Account deletion isn’t available right now. Please try again later.";
  }
  if (code === "NETWORK_ERROR") {
    return "We couldn’t reach TrueStay. Check your connection and try again.";
  }
  if (text.includes("failed to fetch") || text.includes("network")) {
    return "We couldn’t reach TrueStay. Check your connection and try again.";
  }

  return "We couldn’t delete your account. Please try again or contact support.";
}

export type AccountDeletionMethod = "password" | "recent_login";

/**
 * Decide which reauthentication the delete-account UI should request.
 * Password identities require the current password; OAuth-only accounts rely
 * on the Edge Function's recent-sign-in check.
 */
export function resolveAccountDeletionMethod(
  user:
    | {
        identities?: Array<{ provider?: string | null }> | null;
        app_metadata?: Record<string, unknown> | null;
      }
    | null
    | undefined,
): AccountDeletionMethod {
  const providers = new Set<string>();

  for (const identity of user?.identities ?? []) {
    if (typeof identity?.provider === "string" && identity.provider) {
      providers.add(identity.provider);
    }
  }

  const appProviders = user?.app_metadata?.providers;
  if (Array.isArray(appProviders)) {
    for (const provider of appProviders) {
      if (typeof provider === "string" && provider) providers.add(provider);
    }
  }
  const appProvider = user?.app_metadata?.provider;
  if (typeof appProvider === "string" && appProvider) {
    providers.add(appProvider);
  }

  return providers.has("email") ? "password" : "recent_login";
}

/**
 * Clear the local Supabase session after the Auth user has been deleted.
 * `scope: "local"` removes device storage before attempting any network call,
 * so a deleted account can never remain signed in on this device.
 */
export async function clearSessionAfterAccountDeletion(
  client: TrueStaySupabaseClient,
): Promise<void> {
  try {
    await client.auth.signOut({ scope: "local" });
  } catch {
    // Local removal is attempted before network revocation in supabase-js.
    // Callers still redirect/clear app state after a successful deletion.
  }
}

export interface RemovableStorage {
  readonly length: number;
  key(index: number): string | null;
  removeItem(key: string): void;
}

/** Remove TrueStay-prefixed local cache keys after account deletion. */
export function clearTruestayLocalCache(
  storage: RemovableStorage | null | undefined,
  prefixes: readonly string[] = ["truestay."],
): number {
  if (!storage) return 0;

  const keys: string[] = [];
  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key && prefixes.some((prefix) => key.startsWith(prefix))) {
      keys.push(key);
    }
  }

  let removed = 0;
  for (const key of keys) {
    try {
      storage.removeItem(key);
      removed += 1;
    } catch {
      // Ignore unavailable storage entries.
    }
  }
  return removed;
}

export interface ManagedPropertyMedia {
  id: string;
  property_id: string;
  storage_path: string;
  mime_type: string;
  media_type: "image" | "video";
  position: number;
  url: string | null;
}

export interface ManagedPropertySummary {
  property: Database["public"]["Tables"]["properties"]["Row"];
  privateDetails: Pick<
    Database["public"]["Tables"]["property_private_details"]["Row"],
    "exact_address" | "latitude" | "longitude"
  > | null;
  media: ManagedPropertyMedia[];
  amenities: Array<{ slug: string; name: string; category: string | null }>;
  fees: Database["public"]["Tables"]["property_fees"]["Row"][];
  declaration: Pick<
    Database["public"]["Tables"]["property_publication_declarations"]["Row"],
    "declaration_version" | "accepted_at"
  > | null;
}

/** Load signed URLs and media metadata for managed (including draft) property media. */
export async function listManagedPropertyMedia(
  client: TrueStaySupabaseClient,
  propertyIds: string[],
): Promise<ManagedPropertyMedia[]> {
  if (propertyIds.length === 0) return [];

  const { data: media, error } = await client
    .from("property_media")
    .select("id, property_id, storage_path, mime_type, media_type, position")
    .in("property_id", propertyIds)
    .order("position", { ascending: true });
  if (error) throw error;
  if (!media?.length) return [];

  const { data: signedUrls, error: signedUrlError } = await client.storage
    .from("property-media")
    .createSignedUrls(
      media.map((item) => item.storage_path),
      60 * 60,
    );
  if (signedUrlError) throw signedUrlError;
  const urlByPath = new Map((signedUrls ?? []).map((item) => [item.path, item.signedUrl]));

  return media.map((item) => ({
    ...item,
    url: urlByPath.get(item.storage_path) ?? null,
  }));
}

/**
 * Refetch the complete persisted listing after save/publish. RLS still governs
 * access; only owners, creators, active representatives or admins can read it.
 */
export async function getManagedPropertySummary(
  client: TrueStaySupabaseClient,
  propertyId: string,
): Promise<ManagedPropertySummary> {
  const { data: property, error: propertyError } = await client
    .from("properties")
    .select("*")
    .eq("id", propertyId)
    .maybeSingle();
  if (propertyError) throw propertyError;
  if (!property) throw new Error("The saved property could not be loaded.");

  const [privateResult, media, amenityLinksResult, feesResult, declarationResult] =
    await Promise.all([
      client
        .from("property_private_details")
        .select("exact_address, latitude, longitude")
        .eq("property_id", propertyId)
        .maybeSingle(),
      listManagedPropertyMedia(client, [propertyId]),
      client
        .from("property_amenities")
        .select("amenity_id")
        .eq("property_id", propertyId),
      client
        .from("property_fees")
        .select("*")
        .eq("property_id", propertyId)
        .order("created_at", { ascending: true }),
      client
        .from("property_publication_declarations")
        .select("declaration_version, accepted_at")
        .eq("property_id", propertyId)
        .order("accepted_at", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

  if (privateResult.error) throw privateResult.error;
  if (amenityLinksResult.error) throw amenityLinksResult.error;
  if (feesResult.error) throw feesResult.error;
  if (declarationResult.error) throw declarationResult.error;

  const amenityIds = (amenityLinksResult.data ?? []).map((row) => row.amenity_id);
  let amenities: Array<{ slug: string; name: string; category: string | null }> = [];
  if (amenityIds.length > 0) {
    const { data, error } = await client
      .from("amenities")
      .select("slug, name, category")
      .in("id", amenityIds)
      .order("category", { ascending: true })
      .order("name", { ascending: true });
    if (error) throw error;
    amenities = (data ?? []) as Array<{ slug: string; name: string; category: string | null }>;
  }

  return {
    property,
    privateDetails: privateResult.data ?? null,
    media,
    amenities,
    fees: feesResult.data ?? [],
    declaration: declarationResult.data ?? null,
  };
}

export async function updateManagedPropertyStatus(
  client: TrueStaySupabaseClient,
  propertyId: string,
  status: "published" | "archived",
): Promise<{ id: string; status: string }> {
  const { data, error } = await client
    .from("properties")
    .update({ status })
    .eq("id", propertyId)
    .select("id, status")
    .single();
  if (error) throw error;
  return data;
}

export type AgentClientRow = Database["public"]["Tables"]["agent_clients"]["Row"];
export type AgentClientInteractionRow =
  Database["public"]["Tables"]["agent_client_interactions"]["Row"];
export type InspectionBookingRow =
  Database["public"]["Tables"]["inspection_bookings"]["Row"];

export interface AgentClientInput {
  full_name: string;
  phone?: string | null;
  email?: string | null;
  stage?: AgentClientStage;
  property_interest?: string | null;
  notes?: string | null;
}

function cleanOptionalText(value: string | null | undefined, max: number): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, max) : null;
}

function validateAgentClientInput(input: AgentClientInput): void {
  const name = input.full_name.trim();
  if (name.length < 1 || name.length > 160) {
    throw new Error("Enter the client's full name.");
  }
  if (input.phone && input.phone.trim().length > 40) {
    throw new Error("Keep the phone number under 40 characters.");
  }
  if (input.email && input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    throw new Error("Enter a valid client email address or leave it blank.");
  }
  if (input.notes && input.notes.length > 1000) {
    throw new Error("Keep client notes under 1,000 characters.");
  }
}

export async function listAgentClients(
  client: TrueStaySupabaseClient,
  userId: string,
): Promise<AgentClientRow[]> {
  const { data, error } = await client
    .from("agent_clients")
    .select("*")
    .eq("agent_user_id", userId)
    .order("updated_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  return data ?? [];
}

export async function createAgentClient(
  client: TrueStaySupabaseClient,
  userId: string,
  input: AgentClientInput,
): Promise<AgentClientRow> {
  validateAgentClientInput(input);
  const { data, error } = await client
    .from("agent_clients")
    .insert({
      agent_user_id: userId,
      full_name: input.full_name.trim(),
      phone: cleanOptionalText(input.phone, 40),
      email: cleanOptionalText(input.email, 254),
      stage: input.stage ?? "leads",
      property_interest: cleanOptionalText(input.property_interest, 240),
      notes: cleanOptionalText(input.notes, 1000),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateAgentClient(
  client: TrueStaySupabaseClient,
  userId: string,
  clientId: string,
  input: Partial<AgentClientInput>,
): Promise<AgentClientRow> {
  if (input.full_name !== undefined) {
    validateAgentClientInput({
      full_name: input.full_name,
      phone: input.phone,
      email: input.email,
      notes: input.notes,
    });
  } else {
    if (input.phone && input.phone.trim().length > 40) {
      throw new Error("Keep the phone number under 40 characters.");
    }
    if (input.email && input.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
      throw new Error("Enter a valid client email address or leave it blank.");
    }
    if (input.notes && input.notes.length > 1000) {
      throw new Error("Keep client notes under 1,000 characters.");
    }
  }
  const patch: Database["public"]["Tables"]["agent_clients"]["Update"] = {};
  if (input.full_name !== undefined) patch.full_name = input.full_name.trim();
  if (input.phone !== undefined) patch.phone = cleanOptionalText(input.phone, 40);
  if (input.email !== undefined) patch.email = cleanOptionalText(input.email, 254);
  if (input.stage !== undefined) patch.stage = input.stage;
  if (input.property_interest !== undefined) {
    patch.property_interest = cleanOptionalText(input.property_interest, 240);
  }
  if (input.notes !== undefined) patch.notes = cleanOptionalText(input.notes, 1000);

  const { data, error } = await client
    .from("agent_clients")
    .update(patch)
    .eq("id", clientId)
    .eq("agent_user_id", userId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function deleteAgentClient(
  client: TrueStaySupabaseClient,
  userId: string,
  clientId: string,
): Promise<void> {
  const { error } = await client
    .from("agent_clients")
    .delete()
    .eq("id", clientId)
    .eq("agent_user_id", userId);
  if (error) throw error;
}

export async function listAgentClientInteractions(
  client: TrueStaySupabaseClient,
  userId: string,
  clientIds?: string[],
): Promise<AgentClientInteractionRow[]> {
  let query = client
    .from("agent_client_interactions")
    .select("*")
    .eq("agent_user_id", userId)
    .order("occurred_at", { ascending: false })
    .limit(300);
  if (clientIds) {
    if (clientIds.length === 0) return [];
    query = query.in("client_id", clientIds);
  }
  const { data, error } = await query;
  if (error) throw error;
  return data ?? [];
}

export async function createAgentClientInteraction(
  client: TrueStaySupabaseClient,
  userId: string,
  clientId: string,
  input: { interaction_type: ClientInteractionType; summary: string; occurred_at?: string },
): Promise<AgentClientInteractionRow> {
  const summary = input.summary.trim();
  if (summary.length < 1 || summary.length > 1000) {
    throw new Error("Enter a summary of the interaction.");
  }
  const { data, error } = await client
    .from("agent_client_interactions")
    .insert({
      client_id: clientId,
      agent_user_id: userId,
      interaction_type: input.interaction_type,
      summary,
      occurred_at: input.occurred_at ?? new Date().toISOString(),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export interface InspectionBookingInput {
  client_id?: string | null;
  property_id?: string | null;
  client_name: string;
  property_label?: string | null;
  scheduled_at: string;
  status?: InspectionBookingStatus;
  notes?: string | null;
}

function validateInspectionInput(input: InspectionBookingInput): string {
  if (!input.client_name.trim() || input.client_name.trim().length > 160) {
    throw new Error("Enter the client name for the inspection.");
  }
  const scheduledAtIso = inspectionDateTimeToIso(input.scheduled_at);
  if (!scheduledAtIso) {
    throw new Error("Choose a valid inspection date and time.");
  }
  if (input.notes && input.notes.length > 1000) {
    throw new Error("Keep inspection notes under 1,000 characters.");
  }
  return scheduledAtIso;
}

export interface InspectionBookingItem extends InspectionBookingRow {
  property: Pick<
    Database["public"]["Tables"]["properties"]["Row"],
    "id" | "slug" | "title" | "status" | "city" | "state" | "area" | "price_minor" | "currency"
  > | null;
  client: Pick<AgentClientRow, "id" | "full_name" | "phone" | "email"> | null;
}

export async function listInspectionBookings(
  client: TrueStaySupabaseClient,
  userId: string,
): Promise<InspectionBookingItem[]> {
  const { data, error } = await client
    .from("inspection_bookings")
    .select("*")
    .eq("agent_user_id", userId)
    .order("scheduled_at", { ascending: true })
    .limit(200);
  if (error) throw error;
  const bookings = data ?? [];
  if (bookings.length === 0) return [];

  const propertyIds = Array.from(
    new Set(bookings.map((booking) => booking.property_id).filter((id): id is string => Boolean(id))),
  );
  const clientIds = Array.from(
    new Set(bookings.map((booking) => booking.client_id).filter((id): id is string => Boolean(id))),
  );
  const [propertiesResult, clientsResult] = await Promise.all([
    propertyIds.length > 0
      ? client
          .from("properties")
          .select("id, slug, title, status, city, state, area, price_minor, currency")
          .in("id", propertyIds)
      : Promise.resolve({ data: [], error: null }),
    clientIds.length > 0
      ? client
          .from("agent_clients")
          .select("id, full_name, phone, email")
          .in("id", clientIds)
          .eq("agent_user_id", userId)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (propertiesResult.error) throw propertiesResult.error;
  if (clientsResult.error) throw clientsResult.error;

  const propertyById = new Map(
    ((propertiesResult.data ?? []) as NonNullable<InspectionBookingItem["property"]>[]).map(
      (property) => [property.id, property],
    ),
  );
  const clientById = new Map(
    ((clientsResult.data ?? []) as NonNullable<InspectionBookingItem["client"]>[]).map(
      (clientRow) => [clientRow.id, clientRow],
    ),
  );

  return bookings.map((booking) => ({
    ...booking,
    property: booking.property_id ? propertyById.get(booking.property_id) ?? null : null,
    client: booking.client_id ? clientById.get(booking.client_id) ?? null : null,
  }));
}

export async function createInspectionBooking(
  client: TrueStaySupabaseClient,
  userId: string,
  input: InspectionBookingInput,
): Promise<InspectionBookingRow> {
  const scheduledAtIso = validateInspectionInput(input);
  const { data, error } = await client
    .from("inspection_bookings")
    .insert({
      agent_user_id: userId,
      client_id: input.client_id ?? null,
      property_id: input.property_id ?? null,
      client_name: input.client_name.trim(),
      property_label: cleanOptionalText(input.property_label, 240),
      scheduled_at: scheduledAtIso,
      status: input.status ?? "pending",
      notes: cleanOptionalText(input.notes, 1000),
    })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function updateInspectionBookingStatus(
  client: TrueStaySupabaseClient,
  userId: string,
  bookingId: string,
  status: InspectionBookingStatus,
  notes?: string | null,
): Promise<InspectionBookingRow> {
  const patch: Database["public"]["Tables"]["inspection_bookings"]["Update"] = { status };
  if (notes !== undefined) patch.notes = cleanOptionalText(notes, 1000);
  const { data, error } = await client
    .from("inspection_bookings")
    .update(patch)
    .eq("id", bookingId)
    .eq("agent_user_id", userId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export function describeWorkspaceError(error: unknown, fallback: string): string {
  const { code, message } = readError(error);
  const text = message.toLowerCase();
  if (code === "42501" || text.includes("row-level security")) {
    return "You do not have permission to change this workspace record.";
  }
  if (code === "23505") {
    return "That record already exists.";
  }
  if (text.includes("failed to fetch") || text.includes("network")) {
    return "We couldn’t reach TrueStay. Check your connection and try again.";
  }
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Tenant marketplace inspection workflow. All amounts are integer kobo. */
export interface TenantInspectionRequestInput {
  propertyId: string;
  availableFrom: string;
  availableUntil: string;
  notes?: string | null;
}

export interface PublicInspectionFeeConfig { available: boolean; feeMinor: number; platformFeeMinor: number; }

export async function getPublicInspectionFeeConfig(client: TrueStaySupabaseClient, propertyId: string): Promise<PublicInspectionFeeConfig> {
  const { data, error } = await client.rpc("get_public_inspection_fee_config", { _property_id: propertyId });
  if (error) throw error;
  const value = (data ?? {}) as { available?: boolean; fee_minor?: number; platform_fee_minor?: number };
  return { available: value.available === true, feeMinor: Number(value.fee_minor ?? 0), platformFeeMinor: Number(value.platform_fee_minor ?? 100_000) };
}

export async function getPublicInspectionFee(client: TrueStaySupabaseClient, propertyId: string): Promise<number> {
  const config = await getPublicInspectionFeeConfig(client, propertyId);
  return config.available ? config.feeMinor : 0;
}

export async function setPropertyInspectionFee(client: TrueStaySupabaseClient, propertyId: string, available: boolean, feeMinor: number): Promise<void> {
  if (!Number.isSafeInteger(feeMinor) || feeMinor < 0 || feeMinor > 100_000_000) throw new Error("Enter a valid inspection fee in naira.");
  if (!available && feeMinor !== 0) throw new Error("Set the fee to zero when inspection fee is unavailable.");
  const { error } = await client.rpc("set_property_inspection_fee_config", { _property_id: propertyId, _available: available, _fee_minor: feeMinor });
  if (error) throw error;
}

export async function requestTenantInspection(client: TrueStaySupabaseClient, input: TenantInspectionRequestInput): Promise<InspectionBookingRow> {
  const window = validateTenantInspectionWindow({
    availableFrom: input.availableFrom,
    availableUntil: input.availableUntil,
  });
  if (!window.ok) throw new Error(window.message);
  const notes = cleanOptionalText(input.notes, 1000);
  const { data, error } = await client.rpc("create_tenant_inspection_request_v2", {
    _property_id: input.propertyId,
    _available_from: window.availableFromIso,
    _available_until: window.availableUntilIso,
    _notes: notes,
  });
  if (error) throw error;
  if (!data || typeof data !== "object" || typeof (data as { id?: unknown }).id !== "string") {
    throw new Error("TrueStay did not confirm the inspection booking. Refresh and check your requests before trying again.");
  }
  const booking = data as InspectionBookingRow;
  if (booking.property_id !== input.propertyId) {
    throw new Error("The saved inspection request did not match this property. Refresh and check your requests.");
  }
  return booking;
}

export async function listMyTenantInspections(client: TrueStaySupabaseClient, userId: string): Promise<InspectionBookingRow[]> {
  const { data, error } = await client.from("inspection_bookings").select("*").eq("tenant_user_id", userId).order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  return data ?? [];
}

export async function listManagedInspectionRequests(client: TrueStaySupabaseClient): Promise<InspectionBookingRow[]> {
  const { data, error } = await client.from("inspection_bookings").select("*").not("tenant_user_id", "is", null).order("scheduled_at", { ascending: true }).limit(200);
  if (error) throw error;
  return data ?? [];
}

export async function decideTenantInspection(client: TrueStaySupabaseClient, bookingId: string, decision: "accept" | "reject" | "propose_time", proposedAt?: string, managerMessage?: string): Promise<InspectionBookingRow> {
  const cleanMessage = cleanOptionalText(managerMessage, 1000);
  let normalizedProposedAt: string | null = null;
  if (decision === "propose_time") {
    normalizedProposedAt = proposedAt ? inspectionDateTimeToIso(proposedAt) : null;
    if (!normalizedProposedAt) throw new Error("Choose a valid alternative date and time.");
  }
  const { data, error } = await client.rpc("decide_tenant_inspection_request_v2", { _booking_id: bookingId, _decision: decision, _proposed_at: normalizedProposedAt, _manager_message: cleanMessage });
  if (error) throw error;
  if (!data || typeof (data as { id?: unknown }).id !== "string") {
    throw new Error("TrueStay did not confirm the inspection update. Refresh and try again.");
  }
  return data;
}

export async function acceptProposedInspectionTime(client: TrueStaySupabaseClient, bookingId: string): Promise<InspectionBookingRow> {
  const { data, error } = await client.rpc("accept_proposed_inspection_time", { _booking_id: bookingId });
  if (error) throw error;
  return data;
}

export async function confirmInspectionAttendance(client: TrueStaySupabaseClient, bookingId: string): Promise<InspectionBookingRow> {
  const { data, error } = await client.rpc("confirm_inspection_attendance", { _booking_id: bookingId });
  if (error) throw error;
  return data;
}

export async function reportInspectionDispute(client: TrueStaySupabaseClient, bookingId: string, reason: string): Promise<InspectionBookingRow> {
  const { data, error } = await client.rpc("report_inspection_dispute", { _booking_id: bookingId, _reason: reason.trim() });
  if (error) throw error;
  return data;
}

/** supabase-js hides the function's JSON error behind a generic "non-2xx" message. */
async function functionError(error: unknown): Promise<Error> {
  const response = (error as { context?: unknown }).context;
  if (response instanceof Response) {
    const body = await response.clone().json().catch(() => null) as { error?: string } | null;
    if (body?.error) return new Error(body.error);
  }
  return error instanceof Error ? error : new Error("The request could not be completed.");
}

export async function initializeInspectionPayment(client: TrueStaySupabaseClient, bookingId: string): Promise<{ checkoutUrl: string; reference: string }> {
  const { data, error } = await client.functions.invoke("inspection-payments", { body: { bookingId } });
  if (error) throw await functionError(error);
  if (!data?.checkoutUrl) throw new Error(data?.error ?? "Payment checkout is not available.");
  return data as { checkoutUrl: string; reference: string };
}

export async function issueInspectionQr(client: TrueStaySupabaseClient, bookingId: string): Promise<{ token: string; expiresAt: string }> {
  const { data, error } = await client.functions.invoke("inspection-qr", { body: { action: "issue", bookingId } });
  if (error) throw await functionError(error);
  if (!data?.token) throw new Error(data?.error ?? "Inspection QR is not available yet.");
  return data as { token: string; expiresAt: string };
}

export async function scanInspectionQr(client: TrueStaySupabaseClient, bookingId: string, token: string): Promise<void> {
  const { data, error } = await client.functions.invoke("inspection-qr", { body: { action: "scan", bookingId, token } });
  if (error) throw await functionError(error);
  if (!data?.verified) throw new Error(data?.error ?? "QR verification failed.");
}

export async function verifyInspectionGps(
  client: TrueStaySupabaseClient,
  bookingId: string,
  suppliedPosition?: { latitude: number; longitude: number; accuracyM: number },
): Promise<void> {
  let location = suppliedPosition;
  if (!location) {
    if (typeof navigator === "undefined" || !navigator.geolocation) throw new Error("GPS is unavailable on this device.");
    const position = await new Promise<GeolocationPosition>((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }));
    location = { latitude: position.coords.latitude, longitude: position.coords.longitude, accuracyM: Math.ceil(position.coords.accuracy) };
  }
  const { data, error } = await client.functions.invoke("inspection-gps", { body: {
    bookingId,
    latitude: location.latitude,
    longitude: location.longitude,
    accuracyM: Math.ceil(location.accuracyM),
  } });
  if (error) throw await functionError(error);
  if (!data?.verified) throw new Error(data?.error ?? "GPS verification failed.");
}

export async function releaseInspectionEscrow(client: TrueStaySupabaseClient, bookingId: string): Promise<void> {
  const { data, error } = await client.functions.invoke("inspection-escrowpay-release", { body: { bookingId } });
  if (error) throw await functionError(error);
  if (!data?.accepted) throw new Error(data?.error ?? "Escrow release could not be started.");
}

export * from "./location.ts";
