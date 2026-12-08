import {
  getProfileSummary,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import type { SelfServiceRole } from "@truestay/types";

/**
 * Only allow same-origin, path-based redirects. Prevents open-redirect abuse
 * through the `next` query parameter.
 */
export function safeNextPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//")) {
    return null;
  }

  return value;
}

/**
 * Decide where an authenticated user should land.
 * New/incomplete accounts always go to onboarding; completed accounts honour
 * an explicit `next` destination or the provided fallback.
 */
export async function resolvePostAuthPath(
  client: TrueStaySupabaseClient,
  userId: string,
  options: { next?: string | null; fallback?: string } = {},
): Promise<string> {
  const profile = await getProfileSummary(client, userId);

  if (!profile?.primary_role) {
    return "/onboarding";
  }

  return safeNextPath(options.next) ?? options.fallback ?? "/";
}

/** Build the OAuth/email callback URL, preserving a safe destination. */
export function buildAuthCallbackUrl(
  next?: string | null,
  origin = typeof window === "undefined" ? "" : window.location.origin,
): string {
  const destination = safeNextPath(next);
  return `${origin}/auth/callback${destination ? `?next=${encodeURIComponent(destination)}` : ""}`;
}

/** Role-based landing page used immediately after onboarding completes. */
export function destinationForRole(role: SelfServiceRole): string {
  if (role === "agent" || role === "landlord") {
    return "/account#properties";
  }

  if (role === "artisan") {
    return "/account";
  }

  return "/";
}
