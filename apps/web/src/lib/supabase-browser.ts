import {
  createWebBrowserClient,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";

let cachedClient: TrueStaySupabaseClient | null = null;

function readSupabaseEnv(): { url: string; publishableKey: string } | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  } catch {
    return null;
  }
  return { url: url.replace(/\/+$/, ""), publishableKey };
}

/**
 * Shared browser client for the web app.
 *
 * Creating a new Supabase client for every component produces duplicate
 * auth listeners and session refresh work. A single module-level client keeps
 * cookie-backed session state consistent across the header, auth pages and
 * onboarding.
 */
export function getSupabaseBrowserClient(): TrueStaySupabaseClient | null {
  const env = readSupabaseEnv();
  if (!env) return null;

  if (!cachedClient) {
    try {
      cachedClient = createWebBrowserClient(env);
    } catch (error) {
      console.error("Could not initialise the browser Supabase client", error);
      return null;
    }
  }

  return cachedClient;
}

export function isSupabaseConfigured(): boolean {
  return readSupabaseEnv() !== null;
}
