import test from "node:test";
import assert from "node:assert/strict";
import {
  nairaToMinorUnits,
  optionalNairaToMinorUnits,
  visibleHomeTypeOptions,
} from "../src/listing-helpers.ts";

test("Naira inputs convert to integer minor units without floating-point arithmetic", () => {
  assert.equal(nairaToMinorUnits("2500000"), 250_000_000);
  assert.equal(nairaToMinorUnits("0"), 0);
  assert.equal(nairaToMinorUnits(""), null);
  assert.equal(nairaToMinorUnits("-5"), null);
  assert.equal(nairaToMinorUnits("12abc"), null);
  assert.equal(nairaToMinorUnits("999999999999999999999"), null);
});

test("optional maintenance amounts distinguish blank from invalid values", () => {
  assert.equal(optionalNairaToMinorUnits(""), null);
  assert.equal(optionalNairaToMinorUnits("   "), null);
  assert.equal(optionalNairaToMinorUnits("0"), 0);
  assert.equal(optionalNairaToMinorUnits("50000"), 5_000_000);
  assert.equal(optionalNairaToMinorUnits("abc"), undefined);
});

test("home type choices match the selected property category", () => {
  assert.deepEqual(
    visibleHomeTypeOptions("land").map((option) => option.value),
    ["land-plot", "other"],
  );
  assert.deepEqual(
    visibleHomeTypeOptions("commercial").map((option) => option.value),
    ["office-space", "shop", "warehouse", "other"],
  );
  const residential = visibleHomeTypeOptions("residential").map((option) => option.value);
  assert.ok(residential.includes("apartment"));
  assert.ok(residential.includes("duplex"));
  assert.ok(!residential.includes("land-plot"));
  assert.ok(!residential.includes("warehouse"));
});
