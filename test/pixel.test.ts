import { beforeEach, describe, expect, it, vi } from "vitest";
import { ensureWebPixel, forgetWebPixels } from "../app/irios/pixel.server";

const SHOP = "a.myshopify.com";
const SCOPES = "read_products,write_pixels,read_customer_events";
const admin = (answer: unknown) => {
  const graphql = vi.fn<(query: string, options?: unknown) => Promise<{ json: () => Promise<unknown> }>>(async () => ({
    json: async () => ({ data: { webPixelCreate: answer } }),
  }));
  return { graphql } as unknown as Parameters<typeof ensureWebPixel>[0] & { graphql: typeof graphql };
};

beforeEach(() => {
  forgetWebPixels();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

describe("ensureWebPixel", () => {
  it("creates the shop's web pixel once, with the shop as its only setting", async () => {
    const api = admin({ userErrors: [], webPixel: { id: "gid://shopify/WebPixel/1" } });
    await ensureWebPixel(api, SHOP, SCOPES);
    await ensureWebPixel(api, SHOP, SCOPES);
    expect(api.graphql).toHaveBeenCalledTimes(1);
    expect(api.graphql.mock.calls[0][1]).toEqual({ variables: { settings: JSON.stringify({ shop: SHOP }) } });
  });

  it("a pixel that already exists (TAKEN) is fine", async () => {
    const api = admin({ userErrors: [{ code: "TAKEN", message: "taken" }], webPixel: null });
    await ensureWebPixel(api, SHOP, SCOPES);
    await ensureWebPixel(api, SHOP, SCOPES);
    expect(api.graphql).toHaveBeenCalledTimes(1);
    expect(console.error).not.toHaveBeenCalled();
  });

  it("nothing without the write_pixels scope; tried again after an error", async () => {
    const none = admin({ userErrors: [], webPixel: { id: "x" } });
    await ensureWebPixel(none, SHOP, "read_products");
    expect(none.graphql).not.toHaveBeenCalled();

    const failing = admin({ userErrors: [{ code: "INVALID", message: "bad" }], webPixel: null });
    await ensureWebPixel(failing, SHOP, SCOPES);
    await ensureWebPixel(failing, SHOP, SCOPES);
    expect(failing.graphql).toHaveBeenCalledTimes(2);
    expect(console.error).toHaveBeenCalled();
  });
});
