import { describe, expect, it } from "vitest";
import { purgeRevocations, recordRevocation, type RevocationStore } from "../app/irios/revocations.server";
import { sensitiveVariants, variantIds } from "../app/irios/sensitive";

function memoryStore() {
  const rows: { id: number; shop: string; customerId: string | null; browserId: string | null; lastRequestedAt: Date; crm: string | null }[] = [];
  const store: RevocationStore = {
    findLatest: async (shop, customerId, browserId) =>
      [...rows].reverse().find((r) => r.shop === shop && r.customerId === customerId && r.browserId === browserId) ?? null,
    touch: async (id, at) => {
      rows.find((r) => r.id === id)!.lastRequestedAt = at;
    },
    create: async (row) => {
      rows.push({ id: rows.length + 1, shop: row.shop, customerId: row.customerId, browserId: row.browserId, crm: row.crm, lastRequestedAt: new Date() });
    },
    purge: async (before) => {
      const keep = rows.filter((r) => r.lastRequestedAt >= before);
      const removed = rows.length - keep.length;
      rows.splice(0, rows.length, ...keep);
      return removed;
    },
  };
  return { rows, store };
}

describe("recordRevocation", () => {
  it("records nobody without a customer or a browser", async () => {
    const { rows, store } = memoryStore();
    expect(await recordRevocation(store, "s", null, null)).toBe(false);
    expect(rows).toEqual([]);
  });

  it("records a browser once, however many times it is sent", async () => {
    const { rows, store } = memoryStore();
    expect(await recordRevocation(store, "s", null, "b1")).toBe(true);
    expect(await recordRevocation(store, "s", null, "b1")).toBe(false);
    expect(rows).toHaveLength(1);
  });

  it("records a customer again after a new yes, but not a repeated no", async () => {
    const { rows, store } = memoryStore();
    const customer = { id: "7", uids: [{ namespace: "CRM" as const, uid: "7" }], previousAnswer: true };
    expect(await recordRevocation(store, "s", customer, null)).toBe(true);
    expect(await recordRevocation(store, "s", { ...customer, previousAnswer: false }, null)).toBe(false);
    expect(await recordRevocation(store, "s", { ...customer, previousAnswer: true }, null)).toBe(true);
    expect(rows.map((r) => r.crm)).toEqual(["7", "7"]);
  });

  it("deletes what was not sent for 90 days", async () => {
    const { rows, store } = memoryStore();
    await recordRevocation(store, "s", null, "old");
    rows[0].lastRequestedAt = new Date("2026-01-01T00:00:00Z");
    await recordRevocation(store, "s", null, "new");
    expect(await purgeRevocations(store, new Date("2026-12-01T00:00:00Z"))).toBe(1);
    expect(rows.map((r) => r.browserId)).toEqual(["new"]);
  });
});

describe("sensitive variants", () => {
  const categories = {
    "1": { path: "Health", depth: 1, sensitive: true },
    "2": { path: "Sports", depth: 1, sensitive: false },
  };

  it("reads valid ids once each, at most 50", () => {
    expect(variantIds(["1", 2, "x", "1", " 3 "])).toEqual(["1", "2", "3"]);
    expect(variantIds(Array.from({ length: 60 }, (_, i) => i + 1))).toHaveLength(50);
    expect(variantIds("1,2")).toEqual([]);
  });

  it("marks the variants in a sensitive collection, and those Shopify did not return", () => {
    const found = new Map([
      ["10", [2]],
      ["11", [2, 1]],
    ]);
    expect(sensitiveVariants(["10", "11", "12"], found, categories)).toEqual(["11", "12"]);
  });
});
