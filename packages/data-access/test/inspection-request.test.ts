import assert from "node:assert/strict";
import test from "node:test";
import { formatLocalDateTimeInput } from "@truestay/types";
import { requestTenantInspection, type TrueStaySupabaseClient } from "../src/client.ts";

test("tenant inspection requests convert local wall time to ISO and validate RPC response", async () => {
  const calls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const client = {
    async rpc(name: string, args: Record<string, unknown>) {
      calls.push({ name, args });
      return {
        data: {
          id: "booking-1",
          property_id: "property-1",
          workflow_state: "requested",
        },
        error: null,
      };
    },
  } as unknown as TrueStaySupabaseClient;

  const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const result = await requestTenantInspection(client, {
    propertyId: "property-1",
    availableFrom: formatLocalDateTimeInput(start),
    availableUntil: formatLocalDateTimeInput(end),
    notes: "  Prefer the gate entrance  ",
  });

  assert.equal(result.id, "booking-1");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].name, "create_tenant_inspection_request_v2");
  assert.equal(calls[0].args._property_id, "property-1");
  assert.equal(calls[0].args._notes, "Prefer the gate entrance");
  assert.match(String(calls[0].args._available_from), /Z$/);
  assert.match(String(calls[0].args._available_until), /Z$/);
  assert.ok(
    Date.parse(String(calls[0].args._available_until)) >
      Date.parse(String(calls[0].args._available_from)),
  );
});

test("tenant inspection requests reject past or reversed windows before calling RPC", async () => {
  let called = false;
  const client = {
    async rpc() {
      called = true;
      return { data: null, error: null };
    },
  } as unknown as TrueStaySupabaseClient;

  await assert.rejects(
    requestTenantInspection(client, {
      propertyId: "property-1",
      availableFrom: formatLocalDateTimeInput(new Date(Date.now() - 60_000)),
      availableUntil: formatLocalDateTimeInput(new Date(Date.now() + 60 * 60 * 1000)),
    }),
    /future/i,
  );
  assert.equal(called, false);
});

test("tenant inspection requests reject unconfirmed or mismatched bookings", async () => {
  const start = formatLocalDateTimeInput(new Date(Date.now() + 24 * 60 * 60 * 1000));
  const end = formatLocalDateTimeInput(new Date(Date.now() + 28 * 60 * 60 * 1000));
  const client = {
    async rpc() {
      return { data: { id: "booking-1", property_id: "other-property" }, error: null };
    },
  } as unknown as TrueStaySupabaseClient;

  await assert.rejects(
    requestTenantInspection(client, {
      propertyId: "property-1",
      availableFrom: start,
      availableUntil: end,
    }),
    /did not match/i,
  );
});
