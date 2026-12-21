import test from "node:test";
import assert from "node:assert/strict";
import type { PublicProperty } from "@truestay/data-access";
import {
  matchesRecentPropertySearch,
  readRecentPropertySearches,
  readSavedPropertyIds,
  recordRecentPropertySearch,
  writeSavedPropertyIds,
} from "../src/lib/property-discovery.ts";

function installLocalStorage() {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      localStorage: {
        getItem: (key: string) => values.get(key) ?? null,
        setItem: (key: string, value: string) => values.set(key, value),
      },
    },
  });
  return values;
}

test("recent property searches are stored and deduplicated on the current device", () => {
  installLocalStorage();
  recordRecentPropertySearch({
    query: "Lekki",
    mode: "rent",
    propertyType: "all",
    bedrooms: "2",
    maxPrice: "2500000",
  });
  recordRecentPropertySearch({
    query: "Lekki",
    mode: "rent",
    propertyType: "all",
    bedrooms: "2",
    maxPrice: "2500000",
  });

  const searches = readRecentPropertySearches();
  assert.equal(searches.length, 1);
  assert.equal(searches[0].href, "/properties?q=Lekki&purpose=rent&bedrooms=2&max_price=2500000");
});

test("recent search matching respects purpose, location, bedroom and price filters", () => {
  installLocalStorage();
  recordRecentPropertySearch({
    query: "Lekki",
    mode: "rent",
    propertyType: "apartment",
    bedrooms: "2",
    maxPrice: "2500000",
  });
  const search = readRecentPropertySearches()[0];
  const property = {
    title: "Two bedroom apartment",
    description: "A home in Lekki Phase 1",
    city: "Lagos",
    area: "Lekki",
    state: "Lagos State",
    purpose: "rent",
    property_type: "apartment",
    bedrooms: 2,
    price_minor: 200_000_000,
  } as PublicProperty;

  assert.equal(matchesRecentPropertySearch(property, search), true);
  assert.equal(matchesRecentPropertySearch({ ...property, purpose: "sale" }, search), false);
  assert.equal(matchesRecentPropertySearch({ ...property, bedrooms: 1 }, search), false);
  assert.equal(matchesRecentPropertySearch({ ...property, price_minor: 300_000_000 }, search), false);
  assert.equal(matchesRecentPropertySearch({ ...property, area: "Ikeja", city: "Ikeja", description: "Ikeja" }, search), false);
});

test("saved property identifiers are deduplicated", () => {
  installLocalStorage();
  writeSavedPropertyIds(["property-a", "property-a", "property-b"]);
  assert.deepEqual(readSavedPropertyIds(), ["property-a", "property-b"]);
});
