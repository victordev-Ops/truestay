import test from "node:test";
import assert from "node:assert/strict";
import {
  MEDIA_SLOT_COUNT,
  NIGERIAN_CITIES,
  OTHER_CITY_VALUE,
  createEmptyListingDraft,
  digitsOnly,
  formatNaira,
  formatNairaInput,
  isPositiveNaira,
  isStepValid,
  resolveCityName,
  stepValidationMessage,
} from "../src/lib/listing-flow.ts";

test("media flow exposes a six-card upload grid", () => {
  assert.equal(MEDIA_SLOT_COUNT, 6);
});

test("digitsOnly and Naira formatting avoid floating-point arithmetic", () => {
  assert.equal(digitsOnly("₦2,500,000"), "2500000");
  assert.equal(digitsOnly("00045"), "45");
  assert.equal(digitsOnly("12a3"), "123");
  assert.equal(digitsOnly("123456789012345"), "123456789012");
  assert.equal(formatNairaInput("2500000"), "2,500,000");
  assert.equal(formatNaira("0000"), "₦0");
  assert.equal(formatNaira("123456789012"), "₦123,456,789,012");
  assert.equal(isPositiveNaira("2500000"), true);
  assert.equal(isPositiveNaira("0"), false);
  assert.equal(isPositiveNaira(""), false);
});

test("step 1 requires a valid city and supports an other-city entry", () => {
  const draft = createEmptyListingDraft();
  assert.equal(isStepValid(1, draft), false);
  assert.match(stepValidationMessage(1, draft), /Choose the city/);

  draft.city = NIGERIAN_CITIES[0].value;
  assert.equal(isStepValid(1, draft), true);
  assert.equal(resolveCityName(draft), "Lagos");

  draft.city = OTHER_CITY_VALUE;
  assert.equal(isStepValid(1, draft), false);
  draft.otherCity = "Asaba";
  assert.equal(isStepValid(1, draft), true);
  assert.equal(resolveCityName(draft), "Asaba");
});

test("step 2 requires both property type and ad type", () => {
  const draft = createEmptyListingDraft();
  assert.equal(isStepValid(2, draft), false);
  assert.match(stepValidationMessage(2, draft), /property type/);

  draft.propertyCategory = "residential";
  assert.equal(isStepValid(2, draft), false);
  assert.match(stepValidationMessage(2, draft), /ad type/);

  draft.adType = "flatmates";
  assert.equal(isStepValid(2, draft), true);
});

test("step 3 validates home type, BHK, rent and maintenance without a deposit field", () => {
  const draft = createEmptyListingDraft();
  assert.equal(isStepValid(3, draft), false);

  draft.homeType = "apartment";
  draft.bhk = "2";
  draft.expectedRent = "2500000";
  assert.equal(isStepValid(3, draft), true);

  draft.expectedRent = "0";
  assert.equal(isStepValid(3, draft), false);
  assert.match(stepValidationMessage(3, draft), /expected rent/i);

  draft.expectedRent = "2500000";
  draft.maintenance = "50000";
  assert.equal(isStepValid(3, draft), true);
  assert.equal("deposit" in draft, false);
});

test("step 4 is always reachable once the listing essentials are complete", () => {
  const draft = createEmptyListingDraft();
  assert.equal(isStepValid(4, draft), true);
});
