import {
  createWebBrowserClient,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";

let cachedClient: TrueStaySupabaseClient | null = null;

/**
 * Shared browser client for the web app.
 *
 * Creating a new Supabase client for every component produces duplicate
 * auth listeners and session refresh work. A single module-level client keeps
 * cookie-backed session state consistent across the header, auth pages and
 * onboarding.
 */
export function getSupabaseBrowserClient(): TrueStaySupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    return null;
  }

  if (!cachedClient) {
    cachedClient = createWebBrowserClient({ url, publishableKey });
  }

  return cachedClient;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
}
