import { afterAll, beforeEach, describe, expect, test, vi } from "vitest";

import { MESSY_FILES, MESSY_MAPPING } from "../../../test/import-fixtures";
import { IMPORT_API_WORKSPACE_ID } from "../../../test/workspaces";
import { replaceWorkspaceData } from "@/modules/ingestion/seed";
import { closeDb } from "@/server/db/client";
import { GET as status } from "./[id]/route";
import { POST as start } from "./[id]/start/route";
import { GET as list, POST as upload } from "./route";

// Must equal IMPORT_API_WORKSPACE_ID (vi.mock factories are hoisted above imports, so it is repeated here).
const state = vi.hoisted(() => ({ role: "admin" as "admin" | "member", after: [] as Promise<unknown>[] }));

vi.mock("@/server/auth/api-guard", () => ({
  guardRequest: async () => ({
    context: { actor: { type: "api-key", keyId: "test-key" }, workspaceId: "00000000-0000-4000-8000-000000000004", role: state.role },
  }),
}));
// `after` only works inside a real request; run the callback and let the test wait for it.
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (work: () => Promise<unknown>) => {
    state.after.push(work());
  },
}));

const EMPTY = { customers: [], products: [], orders: [], orderItems: [] };

function uploadForm(overrides: Record<string, string | null> = {}): FormData {
  const form = new FormData();
  for (const [entity, text] of Object.entries({ ...MESSY_FILES, ...overrides })) {
    if (text !== null) form.append(entity, new File([text], `${entity}.csv`, { type: "text/csv" }));
  }
  return form;
}

const post = (handler: (r: Request, c: never) => Promise<Response>, body: BodyInit | object, params = {}) =>
  handler(
    new Request("http://localhost/api/imports", {
      method: "POST",
      body: body instanceof FormData ? body : JSON.stringify(body),
    }),
    { params: Promise.resolve(params) } as never,
  );

const context = (id: string) => ({ params: Promise.resolve({ id }) }) as never;

beforeEach(() => {
  state.role = "admin";
  state.after = [];
});
afterAll(async () => {
  await replaceWorkspaceData(IMPORT_API_WORKSPACE_ID, EMPTY);
  await closeDb();
});

describe.skipIf(!process.env.DATABASE_URL)("import API", () => {
  test("upload returns a preview with a suggested mapping per file", async () => {
    const response = await post(upload, uploadForm());
    const body = await response.json();

    expect(response.status).toBe(201);
    expect(body.id).toMatch(/^[0-9a-f-]{36}$/);
    const orders = body.files.find((f: { entity: string }) => f.entity === "orders");
    expect(orders).toMatchObject({ rowCount: 4, headers: ["Order No", "Customer", "Placed On", "State"] });
    expect(orders.sample).toHaveLength(4);
    expect(orders.suggestedMapping).toMatchObject({ order_id: "Order No", customer_id: "Customer", status: "State" });
  });

  test("the whole flow: upload, confirm the mapping, wait for the result", async () => {
    const { id } = await (await post(upload, uploadForm())).json();

    const started = await post(start, { mapping: MESSY_MAPPING }, { id });
    expect(started.status).toBe(202);
    await Promise.all(state.after);

    const done = await (await status(new Request("http://localhost"), context(id))).json();
    expect(done).toMatchObject({ status: "completed" });
    expect(done.report.rowsOut.orders).toBe(2);
  });

  test.each([
    ["a missing file", { orders: null }, /Add a file for: Orders/],
    ["an unsupported file type", {}, /./],
  ])("rejects %s", async (_name, overrides, message) => {
    const form = uploadForm(overrides);
    if (_name === "an unsupported file type") form.set("orders", new File(["x"], "orders.pdf"));

    const response = await post(upload, form);

    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatch(message);
  });

  test("names the file that cannot be read", async () => {
    const response = await post(upload, uploadForm({ products: "just,a,header\n" }));

    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatch(/^Products: /);
  });

  test("rejects a mapping with a missing required column before queueing anything", async () => {
    const { id } = await (await post(upload, uploadForm())).json();
    const incomplete = { ...MESSY_MAPPING, orders: { ...MESSY_MAPPING.orders, status: null } };

    const response = await post(start, { mapping: incomplete }, { id });

    expect(response.status).toBe(422);
    expect((await response.json()).error).toMatch(/choose a column for "Status"/);
  });

  test("starting the same upload twice is a conflict", async () => {
    const { id } = await (await post(upload, uploadForm())).json();
    await post(start, { mapping: MESSY_MAPPING }, { id });
    await Promise.all(state.after);

    expect((await post(start, { mapping: MESSY_MAPPING }, { id })).status).toBe(409);
  });

  test("an unknown or malformed import id is a 404", async () => {
    expect((await post(start, { mapping: MESSY_MAPPING }, { id: "00000000-0000-4000-8000-0000000000ff" })).status).toBe(404);
    expect((await status(new Request("http://localhost"), context("nope"))).status).toBe(404);
  });

  test("members cannot import", async () => {
    state.role = "member";

    expect((await post(upload, uploadForm())).status).toBe(403);
    expect((await list(new Request("http://localhost"))).status).toBe(403);
  });
});
