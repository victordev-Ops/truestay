// Server-verified account deletion.
//
// Deploy only after owner approval. This function:
//   1. verifies the caller's Supabase access token (never trusts a body user id)
//   2. requires password reauthentication for password accounts, or a recent
//      sign-in for OAuth-only accounts
//   3. removes the user's avatar objects with the service-role key
//   4. calls delete_account_data() to tombstone/anonymise the profile while
//      retaining legal/financial records
//   5. deletes the Supabase Auth user server-side
//
// Required function secrets (Supabase provides the first three automatically):
//   SUPABASE_URL
//   SUPABASE_ANON_KEY (or SUPABASE_PUBLISHABLE_KEY)
//   SUPABASE_SERVICE_ROLE_KEY
// Optional:
//   TRUESTAY_ALLOWED_ORIGINS  comma-separated list, defaults to "*"
//   TRUESTAY_RECENT_AUTH_SECONDS  defaults to 900 (15 minutes)

import { createClient, type SupabaseClient, type User } from "jsr:@supabase/supabase-js@2";
import { corsHeaders as supabaseCorsHeaders } from "jsr:@supabase/supabase-js@2/cors";

type ErrorCode =
  | "METHOD_NOT_ALLOWED"
  | "UNAUTHORIZED"
  | "CONFIRMATION_REQUIRED"
  | "PASSWORD_REQUIRED"
  | "INVALID_PASSWORD"
  | "RECENT_LOGIN_REQUIRED"
  | "STORAGE_CLEANUP_FAILED"
  | "ACCOUNT_DELETE_FAILED"
  | "AUTH_DELETE_FAILED"
  | "SERVICE_UNAVAILABLE";

type ErrorPayload = {
  ok: false;
  error: { code: ErrorCode; message: string; retryable: boolean };
};

const RECENT_AUTH_DEFAULT_SECONDS = 15 * 60;

function corsHeaders(origin: string | null): Record<string, string> {
  const configured = (Deno.env.get("TRUESTAY_ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);

  // Inherit the SDK-maintained allow-headers list (covers x-supabase-api-version
  // and future supabase-js headers) while keeping strict origin control.
  const baseHeaders: Record<string, string> = {
    ...supabaseCorsHeaders,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };

  if (configured.length === 0) {
    return {
      ...baseHeaders,
      "Access-Control-Allow-Origin": "*",
    };
  }

  // Only echo explicitly allowed origins; unknown origins receive no CORS
  // grant and are blocked by the browser.
  if (!origin || !configured.includes(origin)) {
    return { Vary: "Origin" };
  }

  return {
    ...baseHeaders,
    "Access-Control-Allow-Origin": origin,
  };
}

function jsonResponse(
  body: unknown,
  status: number,
  origin: string | null,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders(origin),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function errorResponse(
  code: ErrorCode,
  message: string,
  status: number,
  origin: string | null,
  retryable = false,
): Response {
  const payload: ErrorPayload = {
    ok: false,
    error: { code, message, retryable },
  };
  return jsonResponse(payload, status, origin);
}

function recentAuthWindowSeconds(): number {
  const raw = Deno.env.get("TRUESTAY_RECENT_AUTH_SECONDS");
  const parsed = raw ? Number.parseInt(raw, 10) : NaN;
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : RECENT_AUTH_DEFAULT_SECONDS;
}

function accountHasPasswordIdentity(user: User): boolean {
  const providers = new Set<string>();

  for (const identity of user.identities ?? []) {
    if (typeof identity.provider === "string" && identity.provider) {
      providers.add(identity.provider);
    }
  }

  const appMetadata = (user.app_metadata ?? {}) as Record<string, unknown>;
  const appProviders = appMetadata.providers;
  if (Array.isArray(appProviders)) {
    for (const provider of appProviders) {
      if (typeof provider === "string" && provider) providers.add(provider);
    }
  }
  if (typeof appMetadata.provider === "string" && appMetadata.provider) {
    providers.add(appMetadata.provider);
  }

  return providers.has("email");
}

function hasRecentSignIn(user: User, windowSeconds: number): boolean {
  if (!user.last_sign_in_at) return false;
  const signedInAt = Date.parse(user.last_sign_in_at);
  if (!Number.isFinite(signedInAt)) return false;
  return Date.now() - signedInAt <= windowSeconds * 1000;
}

function isUserNotFound(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { status?: unknown; message?: unknown; code?: unknown };
  const message = typeof value.message === "string" ? value.message.toLowerCase() : "";
  return (
    value.status === 404 ||
    value.code === "user_not_found" ||
    message.includes("user not found") ||
    message.includes("not found")
  );
}

/**
 * Remove every object under the user's avatars folder. Storage folders are
 * virtual, so list recursively (bounded) and delete files in batches.
 */
async function removeAvatarObjects(
  service: SupabaseClient,
  userId: string,
): Promise<unknown | null> {
  const paths: string[] = [];

  async function collect(prefix: string, depth: number): Promise<unknown | null> {
    if (depth > 5) return null;

    const { data, error } = await service.storage.from("avatars").list(prefix, {
      limit: 1000,
      sortBy: { column: "name", order: "asc" },
    });

    if (error) return error;

    for (const item of data ?? []) {
      if (!item.name) continue;
      const path = `${prefix}/${item.name}`;
      if (item.id === null) {
        const nestedError = await collect(path, depth + 1);
        if (nestedError) return nestedError;
      } else {
        paths.push(path);
      }
    }

    return null;
  }

  const listError = await collect(userId, 0);
  if (listError) return listError;

  for (let index = 0; index < paths.length; index += 100) {
    const batch = paths.slice(index, index + 100);
    const { error } = await service.storage.from("avatars").remove(batch);
    if (error) return error;
  }

  return null;
}

Deno.serve(async (request: Request): Promise<Response> => {
  const origin = request.headers.get("origin");

  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(origin) });
  }
  if (request.method !== "POST") {
    return errorResponse(
      "METHOD_NOT_ALLOWED",
      "Use POST to delete an account.",
      405,
      origin,
    );
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey =
    Deno.env.get("SUPABASE_ANON_KEY") ??
    Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    console.error("delete-account is missing required Supabase secrets");
    return errorResponse(
      "SERVICE_UNAVAILABLE",
      "Account deletion is not available right now.",
      503,
      origin,
      true,
    );
  }

  const authorization = request.headers.get("Authorization") ?? "";
  const accessToken = authorization.replace(/^Bearer\s+/i, "").trim();
  if (!accessToken) {
    return errorResponse(
      "UNAUTHORIZED",
      "Sign in again to delete your account.",
      401,
      origin,
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse(
      "CONFIRMATION_REQUIRED",
      "Type DELETE to confirm account deletion.",
      400,
      origin,
    );
  }

  const input =
    body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  const confirmation =
    typeof input.confirmation === "string" ? input.confirmation.trim() : "";
  const password = typeof input.password === "string" ? input.password : "";

  if (confirmation !== "DELETE") {
    return errorResponse(
      "CONFIRMATION_REQUIRED",
      "Type DELETE to confirm account deletion.",
      400,
      origin,
    );
  }

  // Verify the caller's JWT. The body never supplies the target user id.
  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });

  const { data: authData, error: authError } = await userClient.auth.getUser();
  if (authError || !authData.user) {
    return errorResponse(
      "UNAUTHORIZED",
      "Your session has expired. Sign in again to delete your account.",
      401,
      origin,
    );
  }
  const caller = authData.user;

  const service = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: adminData, error: adminError } =
    await service.auth.admin.getUserById(caller.id);

  if (adminError || !adminData.user) {
    console.error("delete-account could not load auth user", adminError?.message);
    return errorResponse(
      "ACCOUNT_DELETE_FAILED",
      "We couldn’t delete your account right now. Please try again.",
      500,
      origin,
      true,
    );
  }

  const account = adminData.user;

  if (accountHasPasswordIdentity(account)) {
    if (!password) {
      return errorResponse(
        "PASSWORD_REQUIRED",
        "Enter your current password to confirm account deletion.",
        400,
        origin,
      );
    }
    if (!account.email) {
      return errorResponse(
        "ACCOUNT_DELETE_FAILED",
        "We couldn’t verify this account’s email address. Contact support.",
        400,
        origin,
      );
    }

    const passwordClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: passwordData, error: passwordError } =
      await passwordClient.auth.signInWithPassword({
        email: account.email,
        password,
      });

    if (passwordError || passwordData.user?.id !== caller.id) {
      return errorResponse(
        "INVALID_PASSWORD",
        "The password you entered is incorrect.",
        400,
        origin,
      );
    }
  } else if (!hasRecentSignIn(account, recentAuthWindowSeconds())) {
    return errorResponse(
      "RECENT_LOGIN_REQUIRED",
      "For security, sign out and sign in again before deleting your account.",
      403,
      origin,
    );
  }

  // Remove personal avatar objects before the database tombstone. If this
  // fails, nothing has been deleted and the user can safely retry.
  const storageError = await removeAvatarObjects(service, caller.id);
  if (storageError) {
    console.error("delete-account storage cleanup failed", storageError);
    return errorResponse(
      "STORAGE_CLEANUP_FAILED",
      "We couldn’t remove your profile photo. Please try again.",
      500,
      origin,
      true,
    );
  }

  const { data: deletionData, error: deletionError } = await service.rpc(
    "delete_account_data",
    { _user_id: caller.id },
  );

  if (deletionError) {
    console.error("delete-account data processing failed", deletionError.message);
    return errorResponse(
      "ACCOUNT_DELETE_FAILED",
      "We couldn’t delete your account right now. Please try again.",
      500,
      origin,
      true,
    );
  }

  const { error: deleteUserError } = await service.auth.admin.deleteUser(
    caller.id,
  );

  if (deleteUserError && !isUserNotFound(deleteUserError)) {
    console.error("delete-account auth deletion failed", deleteUserError.message);
    // The profile is already tombstoned. A retry is safe because
    // delete_account_data() is idempotent and storage cleanup is a no-op.
    return errorResponse(
      "AUTH_DELETE_FAILED",
      "Your account data was removed, but we couldn’t finish closing the sign-in record. Try again or contact support.",
      500,
      origin,
      true,
    );
  }

  return jsonResponse(
    {
      ok: true,
      deleted: true,
      data: deletionData ?? null,
    },
    200,
    origin,
  );
});
