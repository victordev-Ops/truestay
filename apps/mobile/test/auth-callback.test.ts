import test from "node:test";
import assert from "node:assert/strict";
import { parseAuthCallbackUrl } from "@truestay/data-access";
import {
  buildMobileAuthRedirect,
  MOBILE_SIGNUP_CONFIRMATION_MESSAGE,
} from "../src/auth-copy.ts";

test("mobile signup confirmation directs users back to the app to finish role setup", () => {
  assert.match(MOBILE_SIGNUP_CONFIRMATION_MESSAGE, /confirm your address/i);
  assert.match(MOBILE_SIGNUP_CONFIRMATION_MESSAGE, /finish setting up your role/i);
  assert.doesNotMatch(MOBILE_SIGNUP_CONFIRMATION_MESSAGE, /return to sign in/i);
});

test("mobile auth redirects use deep links natively and current origin on web", () => {
  assert.equal(
    buildMobileAuthRedirect(true, "https://truestay.example"),
    "truestay://auth/callback",
  );
  assert.equal(
    buildMobileAuthRedirect(true, "https://truestay.example", "/reset-password"),
    "truestay://auth/callback?next=%2Freset-password",
  );
  assert.equal(
    buildMobileAuthRedirect(false, "http://localhost:5173/", "/reset-password"),
    "http://localhost:5173/auth/callback?next=%2Freset-password",
  );
});

test("mobile callback parser handles PKCE codes, recovery next and errors", () => {
  assert.deepEqual(
    parseAuthCallbackUrl(
      "truestay://auth/callback?code=pkce-code&next=%2Freset-password",
    ),
    { code: "pkce-code", next: "/reset-password", error: null },
  );
  assert.deepEqual(
    parseAuthCallbackUrl(
      "truestay://auth/callback?error=access_denied&error_description=User+cancelled",
    ),
    { code: null, next: null, error: "User cancelled" },
  );
  assert.equal(
    parseAuthCallbackUrl("truestay://auth/callback?code=abc&next=//evil.example").next,
    null,
  );
});
