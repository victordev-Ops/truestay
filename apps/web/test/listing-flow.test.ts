import test from "node:test";
import assert from "node:assert/strict";
import { hasPublicContactDetails } from "@truestay/types";
import {
  MEDIA_SLOT_COUNT,
  MAX_IMAGE_SIZE_BYTES,
  AMENITY_GROUPS,
  NIGERIAN_CITIES,
  NIGERIAN_STATES,
  OTHER_CITY_VALUE,
  bedroomCount,
  createEmptyListingDraft,
  digitsOnly,
  listingImageValidationError,
  listingImageMimeType,
  listingDescription,
  listingTitle,
  formatNaira,
  formatNairaInput,
  isPositiveNaira,
  isStepValid,
  propertyTypeForDraft,
  purposeForDraft,
  resolveCityName,
  resolveStateName,
  roomCount,
  stepValidationMessage,
} from "../src/lib/listing-flow.ts";

test("media flow exposes a six-card upload grid", () => {
  assert.equal(MEDIA_SLOT_COUNT, 6);
});

test("listing photos accept supported formats up to 10 MB and reject other files", () => {
  assert.equal(listingImageValidationError({ type: "image/jpeg", size: 1 }), null);
  assert.equal(listingImageValidationError({ type: "image/png", size: 1 }), null);
  assert.equal(listingImageValidationError({ type: "image/jpg", size: 1, name: "front.jpg" }), null);
  assert.equal(listingImageMimeType({ type: "", name: "front.jpg" }), "image/jpeg");
  assert.equal(
    listingImageValidationError({ type: "image/webp", size: MAX_IMAGE_SIZE_BYTES }),
    null,
  );
  assert.match(
    listingImageValidationError({ type: "image/gif", size: 1 }) ?? "",
    /JPG, PNG or WebP/,
  );
  assert.match(
    listingImageValidationError({ type: "image/jpeg", size: MAX_IMAGE_SIZE_BYTES + 1 }) ?? "",
    /10 MB or smaller/,
  );
  assert.match(listingImageValidationError({ type: "image/jpeg", size: 0 }) ?? "", /10 MB/);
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
  assert.equal(isStepValid(1, draft), false);
  draft.otherState = NIGERIAN_STATES[9];
  assert.equal(isStepValid(1, draft), true);
  assert.equal(resolveCityName(draft), "Asaba");
  assert.equal(resolveStateName(draft), "Delta State");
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

test("step 3 requires the core listing details and private address", () => {
  const draft = createEmptyListingDraft();
  assert.equal(isStepValid(3, draft), false);

  draft.homeType = "apartment";
  draft.bhk = "2";
  draft.bathrooms = "1";
  draft.toilets = "1";
  draft.expectedRent = "2500000";
  assert.equal(isStepValid(3, draft), false);
  assert.match(stepValidationMessage(3, draft), /exact address/i);

  draft.propertyCategory = "residential";
  draft.adType = "rent";
  draft.exactAddress = "12 Example Street";
  assert.equal(isStepValid(3, draft), true);

  draft.exactAddress = "";
  assert.equal(isStepValid(3, draft), false);
  assert.match(stepValidationMessage(3, draft), /exact address/i);

  draft.exactAddress = "12 Example Street";
  draft.expectedRent = "0";
  assert.equal(isStepValid(3, draft), false);
  assert.match(stepValidationMessage(3, draft), /expected rent/i);

  draft.expectedRent = "2500000";
  assert.equal(isStepValid(3, draft), true);

  draft.maintenance = "50000";
  assert.equal(isStepValid(3, draft), true);
  assert.equal("deposit" in draft, false);
});

test("listing choices map to shared property enums and generate safe listing copy", () => {
  const draft = createEmptyListingDraft();
  draft.city = NIGERIAN_CITIES[0].value;
  draft.propertyCategory = "residential";
  draft.adType = "rent";
  draft.homeType = "self-contained";
  draft.bhk = "1";
  draft.amenities = [AMENITY_GROUPS[0].options[0].slug];
  draft.exactAddress = "12 Private Street";

  assert.equal(propertyTypeForDraft(draft), "apartment");
  assert.equal(purposeForDraft(draft), "rent");
  assert.equal(bedroomCount("5+"), 5);
  assert.equal(bedroomCount("na"), null);
  assert.equal(roomCount("0"), 0);
  assert.equal(roomCount("5+"), 5);
  assert.match(listingTitle(draft), /1-bedroom self-contained for rent in Lagos/i);
  assert.match(listingDescription(draft), /Reliable electricity/);
  assert.doesNotMatch(listingDescription(draft), /12 Private Street/);

  draft.adType = "resale";
  draft.propertyCategory = "land";
  assert.equal(propertyTypeForDraft(draft), "land");
  assert.equal(purposeForDraft(draft), "sale");
});

test("public listing text rejects contact details but allows ordinary Nigerian locations", () => {
  assert.equal(hasPublicContactDetails("Call 08012345678"), true);
  assert.equal(hasPublicContactDetails("agent@example.com"), true);
  assert.equal(hasPublicContactDetails("https://example.com"), true);
  assert.equal(hasPublicContactDetails("Lekki Phase 1"), false);
});

test("photo and review steps are reachable once the listing essentials are complete", () => {
  const draft = createEmptyListingDraft();
  assert.equal(isStepValid(4, draft), true);
  assert.equal(isStepValid(5, draft), true);
  assert.equal(stepValidationMessage(5, draft), "");
});
