import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAuthCallbackUrlForOrigin,
  completeRoleOnboardingVerified,
  describeOnboardingError,
  exchangeAuthCode,
  getOrRecoverProfileSummary,
  parseAuthCallbackUrl,
  requestEmailChange,
  requestPasswordReset,
  safeNextPath,
  signInWithEmail,
  signOutCurrentUser,
  signUpWithEmail,
  TrueStayAuthError,
  updatePassword,
  type ProfileSummary,
  type TrueStaySupabaseClient,
} from "../src/client.ts";

type MaybeSingleResult = {
  data: ProfileSummary | null;
  error: unknown;
};

function profileClient(options: {
  profiles: MaybeSingleResult[];
  rpcError?: unknown;
  rpcResults?: Record<string, { data?: unknown; error?: unknown }>;
}) {
  const calls: { rpc: string[]; from: string[]; selects: string[] } = {
    rpc: [],
    from: [],
    selects: [],
  };
  let profileIndex = 0;

  const client = {
    from(table: string) {
      calls.from.push(table);
      return {
        select(columns: string) {
          calls.selects.push(columns);
          return {
            eq() {
              return {
                async maybeSingle() {
                  const result = options.profiles[profileIndex] ?? {
                    data: null,
                    error: null,
                  };
                  profileIndex += 1;
                  return result;
                },
              };
            },
          };
        },
      };
    },
    async rpc(name: string) {
      calls.rpc.push(name);
      if (options.rpcResults && name in options.rpcResults) {
        const result = options.rpcResults[name] ?? {};
        return { data: result.data ?? null, error: result.error ?? null };
      }
      return { data: null, error: options.rpcError ?? null };
    },
  };

  return { client: client as unknown as TrueStaySupabaseClient, calls };
}

function authClient(auth: Record<string, unknown>) {
  const client = { auth } as unknown as TrueStaySupabaseClient;
  return client;
}

const tenantProfile: ProfileSummary = {
  id: "user-1",
  full_name: "Ada",
  username: null,
  primary_role: "tenant",
  active_role: "tenant",
  avatar_path: null,
};

test("safeNextPath accepts local paths and rejects open redirects", () => {
  assert.equal(safeNextPath("/account#security"), "/account#security");
  assert.equal(safeNextPath("/reset-password?from=email"), "/reset-password?from=email");
  assert.equal(safeNextPath("https://evil.example/account"), null);
  assert.equal(safeNextPath("//evil.example/account"), null);
  assert.equal(safeNextPath("/\\evil.example"), null);
  assert.equal(safeNextPath("/%2f%2fevil.example"), null);
  assert.equal(safeNextPath("/\n/evil.example"), null);
  assert.equal(safeNextPath(null), null);
});

test("buildAuthCallbackUrlForOrigin preserves safe next and strips trailing slash", () => {
  assert.equal(
    buildAuthCallbackUrlForOrigin("https://truestay.example/", "/reset-password"),
    "https://truestay.example/auth/callback?next=%2Freset-password",
  );
  assert.equal(
    buildAuthCallbackUrlForOrigin("https://truestay.example", "https://evil.example"),
    "https://truestay.example/auth/callback",
  );
});

test("parseAuthCallbackUrl handles web query, recovery next and mobile deep-link hash errors", () => {
  assert.deepEqual(
    parseAuthCallbackUrl(
      "https://truestay.example/auth/callback?code=abc123&next=%2Freset-password",
    ),
    { code: "abc123", next: "/reset-password", error: null },
  );

  assert.deepEqual(
    parseAuthCallbackUrl("truestay://auth/callback?code=pkce-code&next=/reset-password"),
    { code: "pkce-code", next: "/reset-password", error: null },
  );

  assert.deepEqual(
    parseAuthCallbackUrl(
      "truestay://auth/callback#error_description=access_denied&error_code=access_denied",
    ),
    { code: null, next: null, error: "access_denied" },
  );

  assert.deepEqual(
    parseAuthCallbackUrl("truestay://auth/callback?code=abc&next=https://evil.example"),
    { code: "abc", next: null, error: null },
  );

  assert.equal(parseAuthCallbackUrl("not a url").error, "invalid callback url");
});

test("signUpWithEmail passes confirmation redirect and reports whether a session exists", async () => {
  let captured: unknown;
  const client = authClient({
    async signUp(input: unknown) {
      captured = input;
      return {
        data: { user: { id: "u1", email: "ada@example.com" }, session: null },
        error: null,
      };
    },
  });

  const outcome = await signUpWithEmail(client, {
    email: " ada@example.com ",
    password: "correct-horse",
    fullName: " Ada Lovelace ",
    emailRedirectTo: "https://truestay.example/auth/callback?next=%2Faccount",
  });

  assert.deepEqual(outcome, {
    userId: "u1",
    email: "ada@example.com",
    hasSession: false,
  });
  assert.deepEqual(captured, {
    email: "ada@example.com",
    password: "correct-horse",
    options: {
      data: { full_name: "Ada Lovelace" },
      emailRedirectTo: "https://truestay.example/auth/callback?next=%2Faccount",
    },
  });
});

test("signInWithEmail requires a real session and surfaces provider errors", async () => {
  const noSession = authClient({
    async signInWithPassword() {
      return {
        data: { user: { id: "u1" }, session: null },
        error: null,
      };
    },
  });
  await assert.rejects(
    signInWithEmail(noSession, { email: "a@b.com", password: "password1" }),
    (error: unknown) =>
      error instanceof TrueStayAuthError && error.code === "NO_SESSION",
  );

  const invalid = authClient({
    async signInWithPassword() {
      return {
        data: { user: null, session: null },
        error: { message: "Invalid login credentials" },
      };
    },
  });
  await assert.rejects(
    signInWithEmail(invalid, { email: "a@b.com", password: "wrong" }),
  );
});

test("exchangeAuthCode requires a session from the code exchange", async () => {
  const ok = authClient({
    async exchangeCodeForSession(code: string) {
      assert.equal(code, "code-1");
      return {
        data: {
          user: { id: "u1", email: "ada@example.com" },
          session: { user: { id: "u1", email: "ada@example.com" } },
        },
        error: null,
      };
    },
  });
  assert.equal((await exchangeAuthCode(ok, "code-1")).userId, "u1");

  const failed = authClient({
    async exchangeCodeForSession() {
      return { data: { user: null, session: null }, error: { message: "expired" } };
    },
  });
  await assert.rejects(exchangeAuthCode(failed, "code-1"));

  const empty = authClient({
    async exchangeCodeForSession() {
      return { data: { user: { id: "u1" }, session: null }, error: null };
    },
  });
  await assert.rejects(
    exchangeAuthCode(empty, "code-1"),
    (error: unknown) =>
      error instanceof TrueStayAuthError && error.code === "NO_SESSION",
  );
});

test("requestPasswordReset and updatePassword use Supabase Auth update methods", async () => {
  let resetArgs: unknown;
  const resetClient = authClient({
    async resetPasswordForEmail(email: string, options: unknown) {
      resetArgs = { email, options };
      return { data: null, error: null };
    },
  });
  await requestPasswordReset(
    resetClient,
    " ada@example.com ",
    "truestay://auth/callback?next=/reset-password",
  );
  assert.deepEqual(resetArgs, {
    email: "ada@example.com",
    options: { redirectTo: "truestay://auth/callback?next=/reset-password" },
  });

  let updateArgs: unknown;
  const updateClient = authClient({
    async updateUser(attributes: unknown) {
      updateArgs = attributes;
      return { data: { user: { id: "u1", email: "ada@example.com" } }, error: null };
    },
  });
  assert.equal((await updatePassword(updateClient, "new-password")).userId, "u1");
  assert.deepEqual(updateArgs, { password: "new-password" });
});

test("requestEmailChange updates auth email and returns the pending confirmation address", async () => {
  let updateArgs: unknown;
  let updateOptions: unknown;
  let profileTableTouched = false;
  const client = {
    auth: {
      async updateUser(attributes: unknown, options: unknown) {
        updateArgs = attributes;
        updateOptions = options;
        return {
          data: {
            user: {
              id: "u1",
              email: "old@example.com",
              new_email: "new@example.com",
            },
          },
          error: null,
        };
      },
    },
    from() {
      profileTableTouched = true;
      throw new Error("profiles must not be used to change auth email");
    },
  } as unknown as TrueStaySupabaseClient;

  const result = await requestEmailChange(
    client,
    " new@example.com ",
    "https://truestay.example/auth/callback",
  );

  assert.deepEqual(updateArgs, { email: "new@example.com" });
  assert.deepEqual(updateOptions, {
    emailRedirectTo: "https://truestay.example/auth/callback",
  });
  assert.deepEqual(result, { pendingEmail: "new@example.com", userId: "u1" });
  assert.equal(profileTableTouched, false);
});

test("signOutCurrentUser throws on failures, ignores missing session, and succeeds normally", async () => {
  await assert.doesNotReject(
    signOutCurrentUser(
      authClient({
        async signOut() {
          return { error: null };
        },
      }),
    ),
  );

  await assert.doesNotReject(
    signOutCurrentUser(
      authClient({
        async signOut() {
          return { error: { name: "AuthSessionMissingError", message: "Auth session missing!" } };
        },
      }),
    ),
  );

  await assert.rejects(
    signOutCurrentUser(
      authClient({
        async signOut() {
          return { error: { message: "Failed to fetch" } };
        },
      }),
    ),
    (error: unknown) =>
      (error as { message?: string }).message === "Failed to fetch",
  );
});

test("getOrRecoverProfileSummary reads profile, recovers missing profile, and propagates errors", async () => {
  const existing = profileClient({
    profiles: [{ data: tenantProfile, error: null }],
    rpcResults: { ensure_own_profile: { error: new Error("should not run") } },
  });
  assert.equal(
    (await getOrRecoverProfileSummary(existing.client, "user-1")).primary_role,
    "tenant",
  );
  assert.deepEqual(existing.calls.rpc, []);

  const missing = profileClient({
    profiles: [
      { data: null, error: null },
      { data: tenantProfile, error: null },
    ],
    rpcResults: { ensure_own_profile: { error: null } },
  });
  assert.equal(
    (await getOrRecoverProfileSummary(missing.client, "user-1")).full_name,
    "Ada",
  );
  assert.deepEqual(missing.calls.rpc, ["ensure_own_profile"]);

  const failing = profileClient({
    profiles: [{ data: null, error: { message: "network down" } }],
  });
  await assert.rejects(
    getOrRecoverProfileSummary(failing.client, "user-1"),
    (error: unknown) =>
      (error as { message?: string }).message === "network down",
  );
  assert.deepEqual(failing.calls.rpc, []);
});

test("completeRoleOnboardingVerified verifies persisted role and detects conflicts", async () => {
  const saved = profileClient({
    profiles: [{ data: tenantProfile, error: null }],
  });
  assert.deepEqual(
    await completeRoleOnboardingVerified(saved.client, "user-1", "tenant"),
    { status: "saved", role: "tenant" },
  );
  assert.deepEqual(saved.calls.rpc, ["complete_role_onboarding"]);

  const retriedSameRole = profileClient({
    profiles: [{ data: tenantProfile, error: null }],
    rpcError: { code: "23505", message: "primary role has already been selected" },
  });
  assert.deepEqual(
    await completeRoleOnboardingVerified(retriedSameRole.client, "user-1", "tenant"),
    { status: "saved", role: "tenant" },
  );

  const differentRole = profileClient({
    profiles: [
      {
        data: { ...tenantProfile, primary_role: "landlord", active_role: "landlord" },
        error: null,
      },
    ],
    rpcError: { code: "23505", message: "primary role has already been selected" },
  });
  assert.deepEqual(
    await completeRoleOnboardingVerified(differentRole.client, "user-1", "tenant"),
    { status: "conflict", requestedRole: "tenant", currentRole: "landlord" },
  );

  const unpersistedDifferentRole = profileClient({
    profiles: [
      {
        data: { ...tenantProfile, primary_role: "artisan", active_role: "artisan" },
        error: null,
      },
    ],
  });
  assert.deepEqual(
    await completeRoleOnboardingVerified(unpersistedDifferentRole.client, "user-1", "agent"),
    { status: "conflict", requestedRole: "agent", currentRole: "artisan" },
  );

  const profileFailure = profileClient({
    profiles: [{ data: null, error: { message: "connection reset" } }],
    rpcError: { code: "23505", message: "primary role has already been selected" },
  });
  await assert.rejects(
    completeRoleOnboardingVerified(profileFailure.client, "user-1", "tenant"),
    (error: unknown) =>
      error instanceof TrueStayAuthError && error.code === "PROFILE_LOAD_FAILED",
  );

  const invalidRole = profileClient({ profiles: [] });
  await assert.rejects(
    completeRoleOnboardingVerified(
      invalidRole.client,
      "user-1",
      "admin" as never,
    ),
    (error: unknown) =>
      error instanceof TrueStayAuthError && error.code === "22023",
  );
  assert.deepEqual(invalidRole.calls.rpc, []);
});

test("onboarding error copy never treats SQLSTATE 23505 as automatic success", () => {
  const conflictText = describeOnboardingError({
    code: "23505",
    message: "primary role has already been selected",
  });
  assert.match(conflictText, /different primary role is already saved/i);
  assert.doesNotMatch(conflictText, /continue to your account/i);

  assert.match(
    describeOnboardingError({ code: "28000", message: "authentication required" }),
    /session has expired/i,
  );
  assert.match(
    describeOnboardingError({ code: "PROFILE_LOAD_FAILED" }),
    /couldn’t confirm/i,
  );
});
