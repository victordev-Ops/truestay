import test from "node:test";
import assert from "node:assert/strict";
import { publishedPropertyFeeBreakdown } from "../src/property-fees.ts";

const fee = (overrides: Partial<{
  id: string;
  fee_type: string;
  custom_label: string | null;
  amount_basis: string;
  amount_minor: number | null;
  percentage_basis_points: number | null;
  frequency: string;
}> = {}) => ({
  id: "fee-1",
  fee_type: "agency",
  custom_label: null,
  amount_basis: "fixed",
  amount_minor: 250_000,
  percentage_basis_points: null,
  frequency: "one_time",
  ...overrides,
});

test("published property fee total includes only one-time fees", () => {
  const result = publishedPropertyFeeBreakdown(10_000_000, [
    fee(),
    fee({ id: "monthly", amount_minor: 50_000, frequency: "monthly" }),
  ]);
  assert.equal(result.oneTimeFeesMinor, 250_000);
  assert.equal(result.initialPackageTotalMinor, 10_250_000);
  assert.equal(result.recurringLines.length, 1);
});

test("percentage fees use integer basis-point arithmetic", () => {
  const result = publishedPropertyFeeBreakdown(12_345_678, [
    fee({ amount_basis: "percentage", amount_minor: null, percentage_basis_points: 750 }),
  ]);
  assert.equal(result.lines[0]?.amountMinor, 925_925);
  assert.equal(result.initialPackageTotalMinor, 13_271_603);
});
