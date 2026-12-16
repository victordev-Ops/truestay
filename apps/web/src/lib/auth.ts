import {
  buildAuthCallbackUrlForOrigin,
  getOrRecoverProfileSummary,
  safeNextPath,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import type { UserRole } from "@truestay/types";

export { safeNextPath };

/**
 * Decide where an authenticated user should land.
 * New/incomplete accounts always go to onboarding; completed accounts honour
 * an explicit `next` destination or their role's account/home destination.
 * Profile-loading failures are thrown so callers can show a retry state
 * instead of sending the user to the public homepage.
 */
export async function resolvePostAuthPath(
  client: TrueStaySupabaseClient,
  userId: string,
  options: { next?: string | null; fallback?: string } = {},
): Promise<string> {
  const profile = await getOrRecoverProfileSummary(client, userId);

  if (!profile.primary_role) {
    return "/onboarding";
  }

  return (
    safeNextPath(options.next) ??
    options.fallback ??
    destinationForRole(profile.primary_role)
  );
}

/** Build the OAuth/email callback URL, preserving a safe destination. */
export function buildAuthCallbackUrl(
  next?: string | null,
  origin = typeof window === "undefined" ? "" : window.location.origin,
): string {
  return buildAuthCallbackUrlForOrigin(origin, next);
}

/** Role-based landing page used after authentication/onboarding completes. */
export function destinationForRole(role: UserRole | null | undefined): string {
  if (role === "admin") {
    return "/account";
  }

  if (role === "agent" || role === "landlord") {
    return "/account#properties";
  }

  if (role === "artisan") {
    return "/account";
  }

  return "/";
}
