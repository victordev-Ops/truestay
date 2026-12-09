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
import type { Database, SelfServiceRole } from "@truestay/types";

export type TrueStaySupabaseClient = SupabaseClient<Database>;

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

function readError(error: unknown): { code: string; message: string } {
  if (typeof error === "string") {
    return { code: "", message: error };
  }

  if (error && typeof error === "object") {
    const value = error as {
      code?: unknown;
      message?: unknown;
      error_description?: unknown;
      error?: unknown;
    };

    return {
      code: typeof value.code === "string" ? value.code : "",
      message: [
        typeof value.message === "string" ? value.message : "",
        typeof value.error_description === "string" ? value.error_description : "",
        typeof value.error === "string" ? value.error : "",
      ]
        .filter(Boolean)
        .join(" "),
    };
  }

  return { code: "", message: "" };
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
  if (text.includes("user already registered") || text.includes("already been registered")) {
    return "An account with this email already exists. Try signing in instead.";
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
    return "Your role is already saved. Continue to your account.";
  }
  if (code === "28000" || text.includes("authentication required")) {
    return "Your session has expired. Please sign in again to finish setup.";
  }
  if (code === "42501") {
    return "This account cannot complete onboarding here. Please sign in again.";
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
