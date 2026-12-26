import {
  createPublicWebClient,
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
 * Anonymous Supabase client for public server-rendered pages.
 * Only public_properties and other explicitly granted public views are read.
 */
export function getSupabasePublicServerClient(): TrueStaySupabaseClient | null {
  const env = readSupabaseEnv();
  if (!env) return null;

  if (!cachedClient) {
    try {
      cachedClient = createPublicWebClient(env);
    } catch (error) {
      console.error("Could not initialise the public Supabase client", error);
      return null;
    }
  }

  return cachedClient;
}
