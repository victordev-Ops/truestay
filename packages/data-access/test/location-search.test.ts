import assert from "node:assert/strict";
import test from "node:test";
import { searchNigeriaAddresses } from "../src/client.ts";

test("address search falls back to Nominatim when Photon fails", async () => {
  const originalFetch = globalThis.fetch;
  const requestedUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.includes("photon.komoot.io")) {
      return new Response("unavailable", { status: 503 });
    }
    return new Response(
      JSON.stringify([
        {
          lat: "6.4478",
          lon: "3.3941",
          display_name: "Admiralty Way, Lekki, Lagos, Nigeria",
        },
      ]),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const result = await searchNigeriaAddresses("Lekki Phase 1");
    assert.equal(result.provider, "nominatim");
    assert.equal(result.suggestions.length, 1);
    assert.equal(result.suggestions[0].address, "Admiralty Way, Lekki, Lagos, Nigeria");
    assert.ok(requestedUrls.some((url) => url.includes("countrycodes=ng")));
  } finally {
    globalThis.fetch = originalFetch;
  }
});
