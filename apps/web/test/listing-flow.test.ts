import test from "node:test";
import assert from "node:assert/strict";
import { hasPublicContactDetails } from "@truestay/types";
import {
  MEDIA_SLOT_COUNT,
  MAX_IMAGE_SIZE_BYTES,
  AMENITY_GROUPS,
  ADDITIONAL_FEE_TYPES,
  LISTING_DECLARATION_TEXT,
  LISTING_DECLARATION_VERSION,
  LISTING_STEPS,
  additionalFeeAmountMinor,
  additionalFeeValidationError,
  createAdditionalFeeDraft,
  formatMinorUnits,
  listingFinancialBreakdown,
  percentageToBasisPoints,
  publicLocationMapUrl,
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

test("step 1 covers location, classification and the private address", () => {
  const draft = createEmptyListingDraft();
  assert.equal(isStepValid(1, draft), false);
  assert.match(stepValidationMessage(1, draft), /Choose the city/);

  draft.city = NIGERIAN_CITIES[0].value;
  assert.equal(isStepValid(1, draft), false);
  assert.match(stepValidationMessage(1, draft), /property type/);

  draft.propertyCategory = "residential";
  assert.match(stepValidationMessage(1, draft), /ad type/);
  draft.adType = "rent";
  assert.match(stepValidationMessage(1, draft), /exact address/i);
  assert.equal(isStepValid(1, draft), false);

  draft.exactAddress = "12 Example Street";
  assert.equal(isStepValid(1, draft), true);
  assert.equal(resolveCityName(draft), "Lagos");
  assert.equal(resolveStateName(draft), "Lagos State");

  draft.city = OTHER_CITY_VALUE;
  assert.equal(isStepValid(1, draft), false);
  draft.otherCity = "Asaba";
  assert.equal(isStepValid(1, draft), false);
  draft.otherState = NIGERIAN_STATES[9];
  assert.equal(isStepValid(1, draft), true);
  assert.equal(resolveCityName(draft), "Asaba");
  assert.equal(resolveStateName(draft), "Delta State");
});

test("step 2 requires home details and rejects public contact details", () => {
  const draft = createEmptyListingDraft();
  assert.equal(isStepValid(2, draft), false);
  assert.match(stepValidationMessage(2, draft), /home type/i);

  draft.homeType = "apartment";
  draft.bhk = "2";
  draft.bathrooms = "1";
  draft.toilets = "1";
  assert.equal(isStepValid(2, draft), true);

  draft.apartmentName = "Call 08012345678";
  assert.equal(isStepValid(2, draft), false);
  assert.match(stepValidationMessage(2, draft), /Remove phone numbers/);
  draft.apartmentName = "Harmony Court";
  assert.equal(isStepValid(2, draft), true);
});

test("step 3 requires the main price and valid additional property fees", () => {
  const draft = createEmptyListingDraft();
  assert.equal(isStepValid(3, draft), false);
  assert.match(stepValidationMessage(3, draft), /expected rent/i);

  draft.expectedRent = "2500000";
  assert.equal(isStepValid(3, draft), true);
  assert.match(stepValidationMessage(3, draft), /^$/);
  assert.equal("deposit" in draft, false);

  draft.maintenance = "50000";
  assert.equal(isStepValid(3, draft), true);

  draft.additionalFees = [createAdditionalFeeDraft({ amount: "" })];
  assert.equal(isStepValid(3, draft), false);
  assert.match(stepValidationMessage(3, draft), /fixed fee amount/);

  draft.additionalFees = [
    createAdditionalFeeDraft({ type: "other", customLabel: "E", amount: "1000" }),
  ];
  assert.equal(isStepValid(3, draft), false);
  assert.match(stepValidationMessage(3, draft), /name for the custom fee/);

  draft.additionalFees = [
    createAdditionalFeeDraft({
      type: "other",
      customLabel: "Estate security levy",
      amount: "1000",
    }),
  ];
  assert.equal(isStepValid(3, draft), true);
});

test("steps 4 and 5 expose the Nigerian amenity catalog and publication declaration", () => {
  const draft = createEmptyListingDraft();
  assert.equal(isStepValid(4, draft), true);
  assert.equal(isStepValid(5, draft), true);
  assert.deepEqual(
    LISTING_STEPS.map((step) => step.label),
    ["Location & type", "Details", "Pricing", "Amenities", "Photos & review"],
  );
  assert.equal(draft.declarationAccepted, false);
  assert.equal(LISTING_DECLARATION_VERSION, "2026-12-23-v1");
  assert.match(LISTING_DECLARATION_TEXT, /accurate and complete/);
  assert.match(LISTING_DECLARATION_TEXT, /legal authority/);
  assert.match(LISTING_DECLARATION_TEXT, /does not verify my identity or property authorization/);
  assert.ok(AMENITY_GROUPS.some((group) => /Water & internet/i.test(group.label)));
});

test("additional fees use integer minor units and percentage basis points", () => {
  assert.equal(percentageToBasisPoints("7.5"), 750);
  assert.equal(percentageToBasisPoints("10"), 1000);
  assert.equal(percentageToBasisPoints("0"), null);
  assert.equal(percentageToBasisPoints("100.01"), null);

  const fixed = createAdditionalFeeDraft({ type: "agency", amount: "150000" });
  assert.equal(additionalFeeValidationError(fixed), null);
  assert.equal(additionalFeeAmountMinor(fixed, 250_000_000), 15_000_000);

  const percentage = createAdditionalFeeDraft({
    type: "agreement_legal",
    basis: "percentage",
    amount: "7.5",
  });
  assert.equal(additionalFeeAmountMinor(percentage, 25_000_000), 1_875_000);

  const draft = createEmptyListingDraft();
  draft.expectedRent = "250000";
  draft.maintenance = "50000";
  draft.additionalFees = [fixed, percentage];
  const breakdown = listingFinancialBreakdown(draft);
  assert.equal(breakdown.priceMinor, 25_000_000);
  assert.equal(breakdown.maintenanceFeeMinor, 5_000_000);
  assert.equal(breakdown.additionalFeesTotalMinor, 15_000_000 + 1_875_000);
  assert.equal(breakdown.hasInvalidFees, false);
  assert.equal(formatMinorUnits(16_875_000), "₦168,750");
  assert.ok(ADDITIONAL_FEE_TYPES.some((type) => type.value === "security_deposit"));
});

test("public location map links use only public location fields", () => {
  const url = publicLocationMapUrl({
    area: "Lekki Phase 1",
    city: "Lagos",
    state: "Lagos State",
  });
  assert.equal(
    url,
    "https://www.google.com/maps/search/?api=1&query=Lekki%20Phase%201%2C%20Lagos%2C%20Lagos%20State",
  );
  assert.doesNotMatch(url, /12%20Example|@/);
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

test("inspection fee is included in the initial package total and validated", () => {
  const draft = createEmptyListingDraft();
  draft.expectedRent = "5000000";
  draft.inspectionFeeAvailable = true;
  draft.inspectionFee = "6000";

  const withInspectionFee = listingFinancialBreakdown(draft);
  assert.equal(withInspectionFee.inspectionFeeMinor, 600_000);
  assert.equal(withInspectionFee.initialPackageTotalMinor, 500_600_000);
  assert.equal(withInspectionFee.hasInvalidFees, false);
  assert.equal(isStepValid(3, draft), true);

  draft.inspectionFee = "";
  assert.equal(isStepValid(3, draft), false);
  assert.match(stepValidationMessage(3, draft), /inspection fee/i);

  draft.inspectionFee = "0";
  assert.equal(isStepValid(3, draft), false);

  draft.inspectionFeeAvailable = false;
  const withoutInspectionFee = listingFinancialBreakdown(draft);
  assert.equal(withoutInspectionFee.inspectionFeeMinor, 0);
  assert.equal(withoutInspectionFee.initialPackageTotalMinor, 500_000_000);
  assert.equal(isStepValid(3, draft), true);
});

test("public listing text rejects contact details but allows ordinary Nigerian locations", () => {
  assert.equal(hasPublicContactDetails("Call 08012345678"), true);
  assert.equal(hasPublicContactDetails("agent@example.com"), true);
  assert.equal(hasPublicContactDetails("https://example.com"), true);
  assert.equal(hasPublicContactDetails("Lekki Phase 1"), false);
});
