import test from "node:test";
import assert from "node:assert/strict";
import {
  listPublishedPropertyImages,
  publishPropertyListing,
  type PublishPropertyListingInput,
  type TrueStaySupabaseClient,
} from "../src/client.ts";

type MockOptions = {
  failUploadAt?: number;
  failMediaInsert?: boolean;
  failRemove?: boolean;
};

function listingInput(photos: File[]): PublishPropertyListingInput {
  return {
    ownerName: "Property owner",
    ownerIsCurrentUser: false,
    creatorRole: "agent",
    purpose: "rent",
    propertyType: "apartment",
    title: "Two bedroom apartment for rent in Lagos",
    description: "Two bedroom apartment for rent in Lagos. Located in Lekki, Lagos State.",
    priceMinor: 25_000_000,
    maintenanceFeeMinor: null,
    bedrooms: 2,
    bathrooms: 1,
    toilets: 1,
    state: "Lagos State",
    city: "Lagos",
    area: "Lekki",
    exactAddress: "12 Example Road",
    amenitySlugs: ["parking"],
    declarationAccepted: true,
    photos,
    storageEnv: {
      url: "https://project.supabase.co",
      publishableKey: "test-publishable-key",
    },
  };
}

function createMockClient(options: MockOptions = {}) {
  const events: string[] = [];
  const uploadPaths: string[] = [];
  const removeCalls: string[][] = [];
  const insertedMediaRows: Array<Record<string, unknown>> = [];
  const insertedFeeRows: Array<Record<string, unknown>> = [];
  const insertedDeclarations: Array<Record<string, unknown>> = [];
  const uploadUrls: string[] = [];
  let uploadCount = 0;
  const bucket = "property-media";

  class MockXMLHttpRequest {
    status = 0;
    responseText = "";
    upload: { onprogress?: (event: { lengthComputable: boolean; loaded: number; total: number }) => void } = {};
    onerror: (() => void) | null = null;
    onabort: (() => void) | null = null;
    onload: (() => void) | null = null;
    url = "";

    open(_method: string, url: string) {
      this.url = url;
      uploadUrls.push(url);
    }

    setRequestHeader() {
      // Headers are asserted indirectly through the stored upload URL.
    }

    send() {
      const marker = `/${bucket}/`;
      const encodedPath = this.url.split(marker)[1] ?? "";
      const path = encodedPath
        .split("/")
        .map((segment) => decodeURIComponent(segment))
        .join("/");
      events.push(`${bucket}.upload`);
      uploadCount += 1;
      uploadPaths.push(path);
      this.upload.onprogress?.({
        lengthComputable: true,
        loaded: 1,
        total: 1,
      });
      if (options.failUploadAt === uploadCount) {
        this.status = 403;
        this.responseText = JSON.stringify({ message: "storage permission denied" });
      } else {
        this.status = 200;
        this.responseText = "{}";
      }
      this.onload?.();
    }
  }
  globalThis.XMLHttpRequest = MockXMLHttpRequest as unknown as typeof XMLHttpRequest;

  function makeQuery(table: string) {
    let result: { data: unknown; error: unknown } = {
      data:
        table === "profiles"
          ? {
              id: "agent-id",
              full_name: "Agent",
              username: null,
              primary_role: "agent",
              active_role: "agent",
              avatar_path: null,
            }
          : table === "properties"
            ? { id: "property-id", slug: "property-slug", status: "draft" }
            : null,
      error: null,
    };

    const query = {
      insert(value: unknown) {
        events.push(`${table}.insert`);
        if (table === "ownership_parties") result = { data: { id: "party-id" }, error: null };
        if (table === "properties") result = { data: { id: "property-id", slug: "property-slug" }, error: null };
        if (table === "property_fees") {
          insertedFeeRows.push(...(value as Array<Record<string, unknown>>));
          result = { data: null, error: null };
        }
        if (table === "property_publication_declarations") {
          insertedDeclarations.push(value as Record<string, unknown>);
          result = { data: null, error: null };
        }
        if (table === "property_media") {
          insertedMediaRows.push(...(value as Array<Record<string, unknown>>));
          if (options.failMediaInsert) {
            result = { data: null, error: { code: "42501", message: "permission denied" } };
          } else {
            result = { data: null, error: null };
          }
        }
        return query;
      },
      update() {
        events.push(`${table}.update`);
        result = {
          data: { id: "property-id", slug: "property-slug", status: "published" },
          error: null,
        };
        return query;
      },
      delete() {
        events.push(`${table}.delete`);
        result = { data: { id: "property-id" }, error: null };
        return query;
      },
      select() {
        return query;
      },
      eq() {
        return query;
      },
      in() {
        result = { data: [{ id: "parking-id", slug: "parking" }], error: null };
        return query;
      },
      single() {
        return Promise.resolve(result);
      },
      maybeSingle() {
        return Promise.resolve(result);
      },
      then(
        onFulfilled: (value: { data: unknown; error: unknown }) => unknown,
        onRejected?: (reason: unknown) => unknown,
      ) {
        return Promise.resolve(result).then(onFulfilled, onRejected);
      },
    };

    return query;
  }

  const client = {
    auth: {
      getUser: async () => ({ data: { user: { id: "agent-id" } }, error: null }),
      getSession: async () => ({
        data: { session: { access_token: "access-token" } },
        error: null,
      }),
    },
    from: makeQuery,
    rpc: async (functionName: string, args: Record<string, unknown>) => {
      events.push(`rpc.${functionName}`);

      if (functionName !== "set_property_inspection_fee_config") {
        return {
          data: null,
          error: { message: `Unexpected RPC: ${functionName}` },
        };
      }

      if (
        args._property_id !== "property-id" ||
        typeof args._available !== "boolean" ||
        typeof args._fee_minor !== "number"
      ) {
        return {
          data: null,
          error: { message: "Invalid inspection fee RPC arguments" },
        };
      }

      return { data: null, error: null };
    },
    storage: {
      from(bucket: string) {
        return {
          upload: async (path: string) => {
            events.push(`${bucket}.upload`);
            uploadCount += 1;
            uploadPaths.push(path);
            if (options.failUploadAt === uploadCount) {
              return {
                data: null,
                error: { statusCode: "403", message: "storage permission denied" },
              };
            }
            return { data: { path }, error: null };
          },
          remove: async (paths: string[]) => {
            events.push(`${bucket}.remove`);
            removeCalls.push(paths);
            if (options.failRemove) {
              return { data: null, error: { statusCode: "403", message: "delete denied" } };
            }
            return { data: paths.map((name) => ({ name })), error: null };
          },
        };
      },
    },
  } as unknown as TrueStaySupabaseClient;

  return {
    client,
    events,
    uploadPaths,
    removeCalls,
    insertedMediaRows,
    insertedFeeRows,
    insertedDeclarations,
    uploadUrls,
  };
}

function image(name: string): File {
  return new File(["image data"], name, { type: "image/jpeg" });
}

test("publishing uploads every image before saving media paths and publishing", async () => {
  const photos = Array.from({ length: 6 }, (_, index) => image(`photo-${index + 1}.jpg`));
  const mock = createMockClient();

  const result = await publishPropertyListing(mock.client, listingInput(photos));

  assert.deepEqual(result, { id: "property-id", slug: "property-slug" });
  assert.equal(mock.uploadPaths.length, 6);
  assert.equal(mock.insertedMediaRows.length, 6);
  assert.ok(mock.uploadPaths.every((path) => path.startsWith("property-id/")));
  assert.ok(
    mock.uploadUrls.every((uploadUrl) =>
      uploadUrl.startsWith(
        "https://project.supabase.co/storage/v1/object/property-media/property-id/",
      ),
    ),
  );
  assert.equal(new Set(mock.uploadPaths).size, 6);
  assert.deepEqual(
    mock.insertedMediaRows.map((row) => row.storage_path),
    mock.uploadPaths,
  );
  assert.ok(
    mock.events.indexOf("property_media.insert") <
      mock.events.indexOf("properties.update"),
  );
  assert.ok(
    mock.events.lastIndexOf("property-media.upload") <
      mock.events.indexOf("property_media.insert"),
  );
});


test("saving a draft without photos or a declaration creates a private draft and does not publish it", async () => {
  const input = listingInput([]);
  input.publish = false;
  input.declarationAccepted = false;
  const mock = createMockClient();

  const result = await publishPropertyListing(mock.client, input);

  assert.deepEqual(result, { id: "property-id", slug: "property-slug" });
  assert.equal(mock.events.includes("properties.update"), false);
  assert.equal(mock.events.includes("property_media.insert"), false);
  assert.equal(mock.events.includes("property-media.upload"), false);
  assert.equal(mock.insertedDeclarations.length, 0);
});

test("publishing requires the declaration before any backend writes", async () => {
  const input = listingInput([image("front.jpg")]);
  input.declarationAccepted = false;
  const mock = createMockClient();

  await assert.rejects(
    publishPropertyListing(mock.client, input),
    /Confirm the publication declaration before publishing your property/,
  );

  assert.equal(mock.events.length, 0);
});

test("publishing persists declarations before status update and validates fee money", async () => {
  const input = listingInput([image("front.jpg")]);
  input.additionalFees = [
    {
      id: "fee-1",
      type: "agency",
      customLabel: "",
      basis: "fixed",
      amount: "150000",
      frequency: "one_time",
      description: "Agency fee",
    },
    {
      id: "fee-2",
      type: "agreement_legal",
      customLabel: "",
      basis: "percentage",
      amount: "7.5",
      frequency: "one_time",
      description: "Legal fee",
    },
  ];
  const mock = createMockClient();

  await publishPropertyListing(mock.client, input);

  assert.equal(mock.insertedDeclarations.length, 1);
  assert.equal(mock.insertedDeclarations[0].declaration_version, "2026-12-23-v1");
  assert.equal(mock.insertedDeclarations[0].user_id, "agent-id");
  assert.equal(mock.insertedDeclarations[0].property_id, "property-id");
  assert.ok(
    mock.events.indexOf("property_publication_declarations.insert") <
      mock.events.indexOf("properties.update"),
  );
  assert.deepEqual(
    mock.insertedFeeRows.map((row) => ({
      fee_type: row.fee_type,
      amount_basis: row.amount_basis,
      amount_minor: row.amount_minor,
      percentage_basis_points: row.percentage_basis_points,
      frequency: row.frequency,
    })),
    [
      {
        fee_type: "agency",
        amount_basis: "fixed",
        amount_minor: 15_000_000,
        percentage_basis_points: null,
        frequency: "one_time",
      },
      {
        fee_type: "agreement_legal",
        amount_basis: "percentage",
        amount_minor: null,
        percentage_basis_points: 750,
        frequency: "one_time",
      },
    ],
  );
});

test("invalid additional fees are rejected before creating a property", async () => {
  const input = listingInput([image("front.jpg")]);
  input.additionalFees = [
    {
      id: "fee-1",
      type: "agency",
      customLabel: "",
      basis: "fixed",
      amount: "0",
      frequency: "one_time",
      description: "",
    },
  ];
  const mock = createMockClient();

  await assert.rejects(
    publishPropertyListing(mock.client, input),
    /Enter a fixed fee amount/,
  );
  assert.equal(mock.events.length, 0);
});

test("a Storage failure prevents media insertion and publishing without consuming local files", async () => {
  const photos = [image("front.jpg"), image("kitchen.jpg")];
  const input = listingInput(photos);
  const mock = createMockClient({ failUploadAt: 2 });
  const statuses: Array<{ index: number; state: string }> = [];
  input.onPhotoUploadStateChange = (index, state) => statuses.push({ index, state });

  const originalError = console.error;
  console.error = () => undefined;
  try {
    await assert.rejects(
      publishPropertyListing(mock.client, input),
      /Photo 2 could not be uploaded to property storage/,
    );
  } finally {
    console.error = originalError;
  }

  assert.equal(input.photos[0], photos[0]);
  assert.equal(input.photos[1], photos[1]);
  assert.equal(mock.events.includes("property_media.insert"), false);
  assert.equal(mock.events.includes("properties.update"), false);
  assert.deepEqual(statuses.filter((status) => status.index === 0).at(-1), {
    index: 0,
    state: "ready",
  });
  assert.deepEqual(statuses.filter((status) => status.index === 1).at(-1), {
    index: 1,
    state: "failed",
  });
  assert.equal(mock.removeCalls.length, 1);
});

test("a media database permission failure is distinct and never publishes", async () => {
  const mock = createMockClient({ failMediaInsert: true });
  const originalError = console.error;
  console.error = () => undefined;
  try {
    await assert.rejects(
      publishPropertyListing(mock.client, listingInput([image("front.jpg")])),
      /Database permission was denied while trying to save property image records/,
    );
  } finally {
    console.error = originalError;
  }

  assert.equal(mock.events.includes("property_media.insert"), true);
  assert.equal(mock.events.includes("properties.update"), false);
  assert.equal(mock.removeCalls.length, 1);
});

test("a Storage cleanup failure retains the managed draft and uploaded state", async () => {
  const mock = createMockClient({ failMediaInsert: true, failRemove: true });
  const statuses: Array<{ index: number; state: string }> = [];
  const input = listingInput([image("front.jpg")]);
  input.onPhotoUploadStateChange = (index, state) => statuses.push({ index, state });
  const originalError = console.error;
  console.error = () => undefined;
  try {
    await assert.rejects(
      publishPropertyListing(mock.client, input),
      /uploaded images could not be removed; the draft was retained/,
    );
  } finally {
    console.error = originalError;
  }

  assert.equal(mock.events.includes("properties.delete"), false);
  assert.deepEqual(statuses.at(-1), { index: 0, state: "uploaded" });
});

test("public property image reads sign stable Storage paths from the public media view", async () => {
  const paths = ["property-id/cover.webp", "property-id/kitchen.webp"];
  let signedPaths: string[] = [];
  let bucketName = "";
  const rows = paths.map((storage_path, position) => ({
    property_id: "property-id",
    storage_path,
    position,
    media_type: "image" as const,
    mime_type: "image/webp",
    alt_text: null,
  }));
  const query = {
    select() {
      return query;
    },
    in() {
      return query;
    },
    order() {
      return query;
    },
    then(onFulfilled: (value: { data: typeof rows; error: null }) => unknown) {
      return Promise.resolve({ data: rows, error: null }).then(onFulfilled);
    },
  };
  const client = {
    from(table: string) {
      assert.equal(table, "public_property_media");
      return query;
    },
    storage: {
      from(bucket: string) {
        bucketName = bucket;
        return {
          createSignedUrls: async (storagePaths: string[]) => {
            signedPaths = storagePaths;
            return {
              data: storagePaths.map((path) => ({
                path,
                signedUrl: `https://signed.invalid/${path}`,
              })),
              error: null,
            };
          },
        };
      },
    },
  } as unknown as TrueStaySupabaseClient;

  const images = await listPublishedPropertyImages(client, ["property-id"]);

  assert.equal(bucketName, "property-media");
  assert.deepEqual(signedPaths, paths);
  assert.deepEqual(
    images.map((image) => image.url),
    paths.map((path) => `https://signed.invalid/${path}`),
  );
});
