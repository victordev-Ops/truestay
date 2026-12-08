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
import type { Database } from "@truestay/types";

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
