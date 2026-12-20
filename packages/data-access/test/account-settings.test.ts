import test from "node:test";
import assert from "node:assert/strict";
import {
  activateSelfServiceRole,
  clearSessionAfterAccountDeletion,
  clearTruestayLocalCache,
  describeAccountDeletionError,
  describeRoleManagementError,
  describeUsernameError,
  listManagedPropertiesForUser,
  requestAccountDeletion,
  resolveAccountDeletionMethod,
  TrueStayAccountDeletionError,
  TrueStayAuthError,
  updateUsername,
  type TrueStaySupabaseClient,
} from "../src/client.ts";
import {
  canPerformRoleAction,
  getRoleCapabilities,
  roleCanManageProperties,
  roleDisplayName,
  roleWorkspaceInfo,
  SELF_SERVICE_ROLE_INFO,
  validateUsername,
} from "@truestay/types";

test("username validation normalizes and enforces shared rules", () => {
  assert.deepEqual(validateUsername("  @Ada_2026 "), {
    ok: true,
    username: "ada_2026",
  });
  assert.equal(validateUsername("").ok, false);
  assert.equal(validateUsername("ab").ok, false);
  assert.equal(validateUsername("1abc").ok, false);
  assert.equal(validateUsername("has space").ok, false);
  assert.equal(validateUsername("a".repeat(21)).ok, false);
  const invalid = validateUsername("Bad!");
  assert.equal(invalid.ok, false);
  assert.match(invalid.ok ? "" : invalid.message, /lowercase letters, numbers and underscores/i);
});

test("updateUsername writes only the normalized username for the profile", async () => {
  let updatePayload: unknown;
  const client = {
    from(table: string) {
      assert.equal(table, "profiles");
      return {
        update(payload: unknown) {
          updatePayload = payload;
          return {
            eq(column: string, value: string) {
              assert.equal(column, "id");
              assert.equal(value, "u1");
              return {
                select(columns: string) {
                  assert.equal(columns, "id, username");
                  return {
                    async maybeSingle() {
                      return { data: { id: "u1", username: "ada_2026" }, error: null };
                    },
                  };
                },
              };
            },
          };
        },
      };
    },
  } as unknown as TrueStaySupabaseClient;

  assert.deepEqual(await updateUsername(client, "u1", " @Ada_2026 "), {
    username: "ada_2026",
  });
  assert.deepEqual(updatePayload, { username: "ada_2026" });

  await assert.rejects(
    updateUsername(client, "u1", "x"),
    (error: unknown) =>
      error instanceof TrueStayAuthError && error.code === "INVALID_USERNAME",
  );
});

test("username error copy is safe and actionable", () => {
  assert.match(
    describeUsernameError({
      code: "23505",
      message: 'duplicate key value violates unique constraint "profiles_username_unique_idx"',
    }),
    /already taken/i,
  );
  assert.match(describeUsernameError({ code: "23514" }), /lowercase letters/i);
  assert.match(describeUsernameError({ code: "28000" }), /session has expired/i);
  assert.match(describeUsernameError({ code: "42501" }), /only change your own username/i);
});

test("activateSelfServiceRole switches granted roles and requests missing roles", async () => {
  const calls: string[] = [];
  const switching = {
    async rpc(name: string, args: unknown) {
      calls.push(`${name}:${(args as { _role: string })._role}`);
      return { data: null, error: null };
    },
  } as unknown as TrueStaySupabaseClient;

  assert.deepEqual(await activateSelfServiceRole(switching, "agent"), {
    role: "agent",
  });
  assert.deepEqual(calls, ["switch_active_role:agent"]);

  const calls2: string[] = [];
  const requesting = {
    async rpc(name: string) {
      calls2.push(name);
      if (name === "switch_active_role" && calls2.length === 1) {
        return {
          data: null,
          error: { code: "42501", message: "you do not have this role" },
        };
      }
      return { data: null, error: null };
    },
  } as unknown as TrueStaySupabaseClient;

  assert.deepEqual(await activateSelfServiceRole(requesting, "landlord"), {
    role: "landlord",
  });
  assert.deepEqual(calls2, [
    "switch_active_role",
    "request_additional_role",
    "switch_active_role",
  ]);

  await assert.rejects(
    activateSelfServiceRole(requesting, "admin" as never),
    (error: unknown) =>
      error instanceof TrueStayAuthError && error.code === "22023",
  );
});

test("role management error copy protects admin access", () => {
  assert.match(
    describeRoleManagementError({
      code: "42501",
      message: "admin role cannot be activated here",
    }),
    /administrator access is protected/i,
  );
  assert.match(
    describeRoleManagementError({
      code: "42501",
      message: "admin accounts cannot switch roles here",
    }),
    /administrator access is protected/i,
  );
  assert.match(
    describeRoleManagementError({
      code: "42501",
      message: "you do not have this role",
    }),
    /isn’t available on this account/i,
  );
  assert.match(
    describeRoleManagementError({ code: "PGRST202" }),
    /temporarily unavailable/i,
  );
});

test("shared role metadata excludes admin and exposes the four self-service roles", () => {
  assert.deepEqual(Object.keys(SELF_SERVICE_ROLE_INFO).sort(), [
    "agent",
    "artisan",
    "landlord",
    "tenant",
  ]);
  assert.equal(roleDisplayName("admin"), "Administrator");
  assert.equal(SELF_SERVICE_ROLE_INFO.landlord.name, "Landlord");
});

test("requestAccountDeletion invokes the Edge Function with confirmation and password", async () => {
  let invoked: { name: string; body: unknown } | null = null;
  const client = {
    functions: {
      async invoke(name: string, options: { body: unknown }) {
        invoked = { name, body: options.body };
        return { data: { ok: true, deleted: true }, error: null };
      },
    },
  } as unknown as TrueStaySupabaseClient;

  await requestAccountDeletion(client, {
    confirmation: "DELETE",
    password: "correct-horse",
  });
  assert.deepEqual(invoked, {
    name: "delete-account",
    body: { confirmation: "DELETE", password: "correct-horse" },
  });

  // OAuth-only accounts omit the password; the server decides whether
  // password confirmation or a recent sign-in is required.
  await requestAccountDeletion(client, {
    confirmation: "DELETE",
    password: "",
  });
  assert.deepEqual(invoked, {
    name: "delete-account",
    body: { confirmation: "DELETE" },
  });
});

test("requestAccountDeletion parses structured Edge Function errors", async () => {
  const client = {
    functions: {
      async invoke() {
        return {
          data: null,
          error: {
            name: "FunctionsHttpError",
            context: {
              async json() {
                return {
                  ok: false,
                  error: {
                    code: "INVALID_PASSWORD",
                    message: "Incorrect password",
                    retryable: false,
                  },
                };
              },
            },
          },
        };
      },
    },
  } as unknown as TrueStaySupabaseClient;

  await assert.rejects(
    requestAccountDeletion(client, {
      confirmation: "DELETE",
      password: "wrong",
    }),
    (error: unknown) =>
      error instanceof TrueStayAccountDeletionError &&
      error.code === "INVALID_PASSWORD" &&
      /incorrect/i.test(error.message) &&
      error.retryable === false,
  );
});

test("account deletion error copy is safe and maps required reauthentication", () => {
  assert.match(
    describeAccountDeletionError({ code: "PASSWORD_REQUIRED" }),
    /current password/i,
  );
  assert.match(
    describeAccountDeletionError({ code: "RECENT_LOGIN_REQUIRED" }),
    /sign out and sign in again/i,
  );
  assert.match(
    describeAccountDeletionError({ code: "AUTH_DELETE_FAILED" }),
    /account data was removed/i,
  );
  assert.match(
    describeAccountDeletionError({ code: "ACCOUNT_DELETE_FAILED" }),
    /couldn’t delete your account/i,
  );
});

test("clearSessionAfterAccountDeletion signs out locally and never throws", async () => {
  let scope: unknown;
  const client = {
    auth: {
      async signOut(options: { scope: string }) {
        scope = options.scope;
        throw new Error("network down");
      },
    },
  } as unknown as TrueStaySupabaseClient;

  await assert.doesNotReject(clearSessionAfterAccountDeletion(client));
  assert.equal(scope, "local");
});

test("clearTruestayLocalCache removes only TrueStay-prefixed keys", () => {
  const store = new Map<string, string>([
    ["truestay.mobile.onboarding-option", "rent"],
    ["sb-project-auth-token", "session"],
    ["other", "value"],
  ]);
  const storage = {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
  };

  assert.equal(clearTruestayLocalCache(storage), 1);
  assert.equal(store.has("truestay.mobile.onboarding-option"), false);
  assert.equal(store.has("sb-project-auth-token"), true);
  assert.equal(store.has("other"), true);
});

test("resolveAccountDeletionMethod requires password only for password identities", () => {
  assert.equal(
    resolveAccountDeletionMethod({
      identities: [{ provider: "email" }, { provider: "google" }],
      app_metadata: {},
    }),
    "password",
  );
  assert.equal(
    resolveAccountDeletionMethod({
      identities: [{ provider: "google" }],
      app_metadata: { provider: "google", providers: ["google"] },
    }),
    "recent_login",
  );
  assert.equal(resolveAccountDeletionMethod(null), "recent_login");
});

test("activateSelfServiceRole skips failing switch when caller knows role is not granted", async () => {
  const calls: string[] = [];
  const client = {
    async rpc(name: string, args: unknown) {
      calls.push(`${name}:${(args as { _role: string })._role}`);
      return { data: null, error: null };
    },
  } as unknown as TrueStaySupabaseClient;

  assert.deepEqual(
    await activateSelfServiceRole(client, "agent", { isGranted: false }),
    { role: "agent" },
  );
  assert.deepEqual(calls, [
    "request_additional_role:agent",
    "switch_active_role:agent",
  ]);
});

test("shared role capabilities switch cleanly between tenant, agent, landlord and artisan", () => {
  assert.equal(roleCanManageProperties("tenant"), false);
  assert.equal(roleCanManageProperties("artisan"), false);
  assert.equal(roleCanManageProperties("agent"), true);
  assert.equal(roleCanManageProperties("landlord"), true);
  assert.equal(roleCanManageProperties("admin"), true);

  assert.equal(canPerformRoleAction("agent", "create_listing"), true);
  assert.equal(canPerformRoleAction("agent", "manage_inspection_requests"), true);
  assert.equal(canPerformRoleAction("landlord", "manage_owned_properties"), true);
  assert.equal(canPerformRoleAction("landlord", "manage_tenants_and_leases"), true);
  assert.equal(canPerformRoleAction("tenant", "create_listing"), false);
  assert.equal(canPerformRoleAction("tenant", "discover_properties"), true);
  assert.equal(canPerformRoleAction("artisan", "manage_artisan_services"), true);

  assert.equal(roleWorkspaceInfo("agent").eyebrow, "AGENT WORKSPACE");
  assert.equal(roleWorkspaceInfo("landlord").eyebrow, "LANDLORD WORKSPACE");
  assert.ok(getRoleCapabilities("agent").some((c) => c.status === "planned" && c.id === "manage_inspection_requests"));
  assert.ok(getRoleCapabilities("landlord").some((c) => c.status === "planned" && c.id === "manage_rent_and_payments"));
});

test("listManagedPropertiesForUser deduplicates created, owned and represented properties", async () => {
  const createdProp = {
    id: "p1",
    slug: "flat-1",
    title: "2 Bed Flat",
    purpose: "rent",
    property_type: "apartment",
    price_minor: 250000000,
    currency: "NGN",
    bedrooms: 2,
    bathrooms: 2,
    state: "Lagos",
    city: "Lekki",
    area: "Phase 1",
    status: "draft",
    owner_party_id: "party-1",
    created_by_user_id: "u1",
    updated_at: "2026-12-20T10:00:00Z",
  };
  const repProp = {
    ...createdProp,
    id: "p2",
    slug: "duplex-2",
    title: "3 Bed Duplex",
    owner_party_id: "party-2",
    created_by_user_id: "u2",
    updated_at: "2026-12-20T12:00:00Z",
  };

  function makeQuery(rows: unknown[]) {
    const result = Promise.resolve({ data: rows, error: null });
    const chain = {
      select() { return chain; },
      or() { return result; },
      eq() { return chain; },
      in() { return chain; },
      order() { return chain; },
      limit() { return result; },
      then: result.then.bind(result),
    };
    return chain;
  }

  let propertiesCall = 0;
  let repsCall = 0;
  const client = {
    from(table: string) {
      if (table === "ownership_parties") {
        return makeQuery([
          { id: "party-1", user_id: "u1", party_type: "individual", display_name: "Ada", created_by: "u1" },
        ]);
      }
      if (table === "property_representatives") {
        repsCall += 1;
        return makeQuery([
          {
            id: "r1",
            property_id: "p2",
            user_id: "u1",
            representative_role: "agent",
            status: "active",
            created_at: "2026-12-20T09:00:00Z",
          },
        ]);
      }
      if (table === "properties") {
        propertiesCall += 1;
        if (propertiesCall === 1) return makeQuery([createdProp]);
        if (propertiesCall === 2) return makeQuery([repProp]);
        return makeQuery([createdProp]);
      }
      throw new Error(`Unexpected table ${table}`);
    },
  } as unknown as TrueStaySupabaseClient;

  const result = await listManagedPropertiesForUser(client, "u1");
  assert.equal(repsCall, 2);
  assert.equal(result.properties.length, 2);
  assert.equal(result.properties[0].id, "p2");
  assert.equal(result.properties[0].relationship, "representative");
  assert.equal(result.properties[1].id, "p1");
  assert.equal(result.properties[1].relationship, "owner");
});
