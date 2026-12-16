export const MOBILE_SIGNUP_CONFIRMATION_MESSAGE =
  "Account created. Check your email and confirm your address using the link, then return to TrueStay to finish setting up your role.";

/** Build OAuth/email redirect URLs without hardcoding production origins. */
export function buildMobileAuthRedirect(
  native: boolean,
  origin: string,
  next?: "/reset-password",
): string {
  const base = native
    ? "truestay://auth/callback"
    : `${origin.replace(/\/+$/, "")}/auth/callback`;
  return next ? `${base}?next=${encodeURIComponent(next)}` : base;
}
