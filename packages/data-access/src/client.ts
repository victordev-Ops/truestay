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
  isSelfServiceRole,
  type Database,
  type SelfServiceRole,
  type UserRole,
} from "@truestay/types";

export type TrueStaySupabaseClient = SupabaseClient<Database>;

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
  "id" | "full_name" | "primary_role" | "active_role" | "avatar_path"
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
    .select("id, full_name, primary_role, active_role, avatar_path")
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
