import test from "node:test";
import assert from "node:assert/strict";
import {
  SERVICE_CATEGORY_COPY,
  findServiceCategoryCopy,
  matchesRecentPropertySearch,
  readRecentPropertySearches,
  readSavedPropertyIds,
  recordRecentPropertySearch,
  recordRecentPropertySearchFromParams,
  writeSavedPropertyIds,
} from "../../../packages/types/src/index.ts";
import {
  destinationFromHref,
  propertyParamsFromQuery,
} from "../src/navigation.ts";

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

test("recent searches use the shared storage key and deduplicate", () => {
  const values = installLocalStorage();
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
  assert.ok(values.has("truestay.property.recent-searches"));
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
    purpose: "rent" as const,
    property_type: "apartment",
    bedrooms: 2,
    price_minor: 200_000_000,
  };

  assert.equal(matchesRecentPropertySearch(property, search), true);
  assert.equal(matchesRecentPropertySearch({ ...property, purpose: "sale" }, search), false);
  assert.equal(matchesRecentPropertySearch({ ...property, bedrooms: 1 }, search), false);
  assert.equal(matchesRecentPropertySearch({ ...property, price_minor: 300_000_000 }, search), false);
  assert.equal(
    matchesRecentPropertySearch(
      { ...property, area: "Ikeja", city: "Ikeja", description: "Ikeja" },
      search,
    ),
    false,
  );
});

test("saved property ids are deduplicated", () => {
  installLocalStorage();
  writeSavedPropertyIds(["property-a", "property-a", "property-b"]);
  assert.deepEqual(readSavedPropertyIds(), ["property-a", "property-b"]);
});

test("property search URLs resolve to mobile destinations and params", () => {
  const destination = destinationFromHref("/properties?q=Lekki&purpose=rent&bedrooms=2");
  assert.deepEqual(destination, {
    view: "properties",
    params: {
      query: "Lekki",
      mode: "rent",
      propertyType: undefined,
      bedrooms: "2",
      maxPrice: undefined,
      featured: undefined,
      focusSearch: undefined,
    },
  });
  assert.deepEqual(destinationFromHref("/properties/2-bed-lekki"), {
    view: "property",
    slug: "2-bed-lekki",
  });
  assert.deepEqual(destinationFromHref("/properties?type=commercial"), {
    view: "properties",
    params: {
      query: undefined,
      mode: "commercial",
      propertyType: "commercial",
      bedrooms: undefined,
      maxPrice: undefined,
      featured: undefined,
      focusSearch: undefined,
    },
  });
  assert.deepEqual(destinationFromHref("/#home-services"), {
    view: "home",
    section: "home-services",
  });
  assert.deepEqual(destinationFromHref("/services/plumbing"), {
    view: "service",
    id: "plumbing",
  });
  assert.deepEqual(destinationFromHref("/account/roles"), {
    view: "account",
    screen: "roles",
  });
  assert.deepEqual(destinationFromHref("/bills"), { view: "bills" });
});

test("URL query filters parse featured and search focus flags", () => {
  assert.deepEqual(propertyParamsFromQuery("view=featured&search_focus=1&max_price=5000000"), {
    query: undefined,
    mode: "all",
    propertyType: undefined,
    bedrooms: undefined,
    maxPrice: "5000000",
    featured: true,
    focusSearch: true,
  });
});

test("recording from URL params requires explicit search filters", () => {
  installLocalStorage();
  recordRecentPropertySearchFromParams(new URLSearchParams("purpose=rent"));
  assert.equal(readRecentPropertySearches().length, 0);
  recordRecentPropertySearchFromParams(new URLSearchParams("purpose=sale&type=duplex&bedrooms=3"));
  const searches = readRecentPropertySearches();
  assert.equal(searches.length, 1);
  assert.equal(searches[0].mode, "sale");
  assert.equal(searches[0].propertyType, "duplex");
  assert.equal(searches[0].href, "/properties?purpose=sale&type=duplex&bedrooms=3");
});

test("service catalog copy exposes the stable web category ids", () => {
  assert.deepEqual(
    SERVICE_CATEGORY_COPY.map((category) => category.id),
    ["plumbing", "electrical", "cleaning", "painting", "ac-repairs", "carpentry", "interiors", "other"],
  );
  assert.equal(findServiceCategoryCopy("ac-repairs")?.label, "AC repairs");
  assert.equal(findServiceCategoryCopy("missing"), undefined);
});
