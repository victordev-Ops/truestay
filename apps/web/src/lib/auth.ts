import {
  buildAuthCallbackUrlForOrigin,
  getOrRecoverProfileSummary,
  safeNextPath,
  type TrueStaySupabaseClient,
} from "@truestay/data-access";
import type { UserRole } from "@truestay/types";

export { safeNextPath };

export const PROFILE_UPDATED_EVENT = "truestay:profile-updated";

/** Notify mounted header/account views after username or active-role changes. */
export function notifyProfileUpdated(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(PROFILE_UPDATED_EVENT));
  }
}

/**
 * Decide where an authenticated user should land.
 * New/incomplete accounts always go to onboarding; completed accounts honour
 * an explicit `next` destination or their active role's destination.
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

  const activeRole = profile.active_role ?? profile.primary_role;

  return (
    safeNextPath(options.next) ??
    options.fallback ??
    destinationForRole(activeRole)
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
    return "/dashboard";
  }

  if (role === "artisan") {
    return "/account";
  }

  return "/";
}
