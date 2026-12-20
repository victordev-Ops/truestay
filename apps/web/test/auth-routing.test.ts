import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAuthCallbackUrl,
  destinationForRole,
  resolvePostAuthPath,
  safeNextPath,
} from "../src/lib/auth.ts";
import type {
  ProfileSummary,
  TrueStaySupabaseClient,
} from "@truestay/data-access";

function clientWithProfile(result: { data: ProfileSummary | null; error: unknown }) {
  let rpcCalls = 0;
  const client = {
    from() {
      return {
        select() {
          return {
            eq() {
              return {
                async maybeSingle() {
                  return result;
                },
              };
            },
          };
        },
      };
    },
    async rpc() {
      rpcCalls += 1;
      return { data: null, error: null };
    },
  } as unknown as TrueStaySupabaseClient;
  return { client, rpcCalls: () => rpcCalls };
}

const baseProfile: ProfileSummary = {
  id: "u1",
  full_name: "Ada",
  username: "ada",
  primary_role: null,
  active_role: null,
  avatar_path: null,
};

test("resolvePostAuthPath sends accounts without a primary role to onboarding", async () => {
  const { client } = clientWithProfile({ data: baseProfile, error: null });
  assert.equal(await resolvePostAuthPath(client, "u1"), "/onboarding");
  assert.equal(
    await resolvePostAuthPath(client, "u1", { next: "/account", fallback: "/bills" }),
    "/onboarding",
  );
});

test("resolvePostAuthPath honours safe next, then fallback, then role destination", async () => {
  const landlordClient = clientWithProfile({
    data: { ...baseProfile, primary_role: "landlord", active_role: "landlord" },
    error: null,
  });
  assert.equal(
    await resolvePostAuthPath(landlordClient.client, "u1", { next: "/account#security" }),
    "/account#security",
  );
  assert.equal(
    await resolvePostAuthPath(landlordClient.client, "u1", {
      next: "https://evil.example",
      fallback: "/bills",
    }),
    "/bills",
  );
  assert.equal(
    await resolvePostAuthPath(landlordClient.client, "u1"),
    "/dashboard",
  );

  const agentClient = clientWithProfile({
    data: { ...baseProfile, primary_role: "agent", active_role: "agent" },
    error: null,
  });
  assert.equal(await resolvePostAuthPath(agentClient.client, "u1"), "/dashboard");

  const switchedClient = clientWithProfile({
    data: { ...baseProfile, primary_role: "agent", active_role: "tenant" },
    error: null,
  });
  assert.equal(await resolvePostAuthPath(switchedClient.client, "u1"), "/");

  assert.equal(destinationForRole("tenant"), "/");
  assert.equal(destinationForRole("landlord"), "/dashboard");
  assert.equal(destinationForRole("artisan"), "/account");
  assert.equal(destinationForRole("admin"), "/account");
});

test("resolvePostAuthPath throws on profile errors instead of falling back to /", async () => {
  const { client, rpcCalls } = clientWithProfile({
    data: null,
    error: { message: "temporary profile outage" },
  });
  await assert.rejects(
    resolvePostAuthPath(client, "u1", { next: "/account" }),
    (error: unknown) =>
      (error as { message?: string }).message === "temporary profile outage",
  );
  assert.equal(rpcCalls(), 0);
});

test("web auth helpers reject unsafe next paths and build local callback URLs", () => {
  assert.equal(safeNextPath("/reset-password"), "/reset-password");
  assert.equal(safeNextPath("//evil.example"), null);
  assert.equal(
    buildAuthCallbackUrl("/reset-password", "http://localhost:3000"),
    "http://localhost:3000/auth/callback?next=%2Freset-password",
  );
  assert.equal(
    buildAuthCallbackUrl("https://evil.example", "http://localhost:3000"),
    "http://localhost:3000/auth/callback",
  );
});
