import {
  createPublicWebClient,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";

let cachedClient: TrueStaySupabaseClient | null = null;

/**
 * Anonymous Supabase client for public server-rendered pages.
 * Only public_properties and other explicitly granted public views are read.
 */
export function getSupabasePublicServerClient(): TrueStaySupabaseClient | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  if (!url || !publishableKey) {
    return null;
  }

  if (!cachedClient) {
    cachedClient = createPublicWebClient({ url, publishableKey });
  }

  return cachedClient;
}
