import assert from "node:assert/strict";
import test from "node:test";
import {
  isInNigeria,
  isValidCoordinates,
  normalizeLocationQuery,
  parseNominatimSuggestions,
  parsePhotonSuggestions,
} from "../src/location.ts";

test("coordinate and Nigeria bounds validation rejects unsafe values", () => {
  assert.equal(isValidCoordinates({ lat: 6.45, lng: 3.39 }), true);
  assert.equal(isValidCoordinates({ lat: 91, lng: 3.39 }), false);
  assert.equal(isValidCoordinates({ lat: Number.NaN, lng: 3.39 }), false);
  assert.equal(isInNigeria({ lat: 6.45, lng: 3.39 }), true);
  assert.equal(isInNigeria({ lat: 51.5, lng: -0.12 }), false);
});

test("query normalization trims and bounds user input", () => {
  assert.equal(normalizeLocationQuery("  Lekki   Phase 1  "), "Lekki Phase 1");
  assert.equal(normalizeLocationQuery("x".repeat(300)).length, 200);
});

test("Photon parser keeps only valid Nigerian results and deduplicates them", () => {
  const suggestions = parsePhotonSuggestions({
    features: [
      {
        geometry: { coordinates: [3.394, 6.447] },
        properties: { name: "Admiralty Way", street: "Admiralty Way", city: "Lekki", state: "Lagos", country: "Nigeria" },
      },
      {
        geometry: { coordinates: [3.394, 6.447] },
        properties: { name: "Admiralty Way", street: "Admiralty Way", city: "Lekki", state: "Lagos", country: "Nigeria" },
      },
      {
        geometry: { coordinates: [-0.12, 51.5] },
        properties: { name: "London", country: "United Kingdom" },
      },
      {
        geometry: { coordinates: [3.4, 6.5] },
        properties: { name: "Bad country field", country: "Ghana" },
      },
    ],
  });
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].provider, "photon");
  assert.equal(suggestions[0].point.lat, 6.447);
  assert.match(suggestions[0].address, /Admiralty Way/);
});

test("Nominatim parser validates coordinates and strings", () => {
  const suggestions = parseNominatimSuggestions([
    { lat: "6.4478", lon: "3.3941", display_name: "Admiralty Way, Lekki, Lagos, Nigeria" },
    { lat: "51.5", lon: "-0.12", display_name: "London, UK" },
    { lat: "bad", lon: "3.3941", display_name: "Broken" },
    { lat: "6.5", lon: "3.5", display_name: "" },
  ]);
  assert.equal(suggestions.length, 1);
  assert.equal(suggestions[0].provider, "nominatim");
  assert.equal(suggestions[0].address, "Admiralty Way, Lekki, Lagos, Nigeria");
});
