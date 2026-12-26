import assert from "node:assert/strict";
import test from "node:test";
import {
  AGENT_WORKSPACE_SECTIONS,
  buildMonthCalendar,
  localDateKeyFromDateTime,
  parseWholeNairaToMinor,
  whatsappPhoneHref,
} from "../src/workspace.ts";

test("agent workspace section order keeps listings last", () => {
  assert.deepEqual(
    AGENT_WORKSPACE_SECTIONS.map((section) => section.id),
    ["dashboard", "clients", "inspections", "interactions", "listings"],
  );
});

test("WhatsApp links normalize Nigerian local numbers safely", () => {
  assert.equal(whatsappPhoneHref("08012345678"), "https://wa.me/2348012345678");
  assert.equal(whatsappPhoneHref("+234 801 234 5678"), "https://wa.me/2348012345678");
  assert.equal(whatsappPhoneHref("2348012345678"), "https://wa.me/2348012345678");
  assert.equal(whatsappPhoneHref(""), null);
  assert.equal(whatsappPhoneHref("123"), null);
});

test("calendar grid covers six weeks and marks local date keys", () => {
  const cells = buildMonthCalendar(2026, 11);
  assert.equal(cells.length, 42);
  assert.equal(cells[0].key, "2026-11-29");
  assert.equal(cells.filter((cell) => cell.inMonth).length, 31);
  const date = new Date(2026, 11, 26, 9, 30);
  assert.equal(localDateKeyFromDateTime(date.toISOString()), "2026-12-26");
});

test("whole naira money parsing rejects fractions and unsafe input", () => {
  assert.equal(parseWholeNairaToMinor("1,500"), 150000);
  assert.equal(parseWholeNairaToMinor("0"), 0);
  assert.equal(parseWholeNairaToMinor("12.5"), null);
  assert.equal(parseWholeNairaToMinor("-10"), null);
  assert.equal(parseWholeNairaToMinor("1e6"), null);
});
