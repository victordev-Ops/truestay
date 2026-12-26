import assert from "node:assert/strict";
import test from "node:test";
import {
  formatLocalDateTimeInput,
  inspectionDateTimeToIso,
  localDateTimeInputToIso,
  parseLocalDateTimeInput,
  validateInspectionProposal,
  validateTenantInspectionWindow,
} from "../src/inspection-time.ts";

function localInput(date: Date): string {
  return formatLocalDateTimeInput(date);
}

test("datetime-local values are interpreted as local time, not UTC", () => {
  const parsed = parseLocalDateTimeInput("2026-12-26T14:30");
  assert.ok(parsed);
  assert.equal(parsed.getFullYear(), 2026);
  assert.equal(parsed.getMonth(), 11);
  assert.equal(parsed.getDate(), 26);
  assert.equal(parsed.getHours(), 14);
  assert.equal(parsed.getMinutes(), 30);
  assert.equal(
    localDateTimeInputToIso("2026-12-26T14:30"),
    new Date(2026, 11, 26, 14, 30).toISOString(),
  );
});

test("invalid or impossible local dates are rejected", () => {
  assert.equal(parseLocalDateTimeInput("2026-02-30T10:00"), null);
  assert.equal(parseLocalDateTimeInput("not-a-date"), null);
  assert.equal(inspectionDateTimeToIso("2026-12-26T10:00:00Z"), "2026-12-26T10:00:00.000Z");
});

test("tenant inspection window must start in the future and end after the start", () => {
  const now = new Date();
  const start = new Date(now.getTime() + 2 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);

  const valid = validateTenantInspectionWindow({
    availableFrom: localInput(start),
    availableUntil: localInput(end),
    now: now.getTime(),
  });
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(
      valid.availableFromIso,
      new Date(
        start.getFullYear(),
        start.getMonth(),
        start.getDate(),
        start.getHours(),
        start.getMinutes(),
      ).toISOString(),
    );
  }

  const expired = validateTenantInspectionWindow({
    availableFrom: localInput(new Date(now.getTime() - 60_000)),
    availableUntil: localInput(end),
    now: now.getTime(),
  });
  assert.equal(expired.ok, false);
  if (!expired.ok) assert.match(expired.message, /future/i);

  const reversed = validateTenantInspectionWindow({
    availableFrom: localInput(end),
    availableUntil: localInput(start),
    now: now.getTime(),
  });
  assert.equal(reversed.ok, false);
  if (!reversed.ok) assert.match(reversed.message, /after the start/i);

  const tooFar = validateTenantInspectionWindow({
    availableFrom: localInput(start),
    availableUntil: localInput(new Date(now.getTime() + 91 * 24 * 60 * 60 * 1000)),
    now: now.getTime(),
  });
  assert.equal(tooFar.ok, false);
});

test("alternative inspection proposal must be a valid future time", () => {
  const now = Date.now();
  const future = validateInspectionProposal(localInput(new Date(now + 24 * 60 * 60 * 1000)), now);
  assert.equal(future.ok, true);
  const past = validateInspectionProposal(localInput(new Date(now - 60_000)), now);
  assert.equal(past.ok, false);
  const invalid = validateInspectionProposal("", now);
  assert.equal(invalid.ok, false);
});
