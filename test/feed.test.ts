import { createHash, createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { keyMatches } from "../app/irios/feed/access.server";
import { lineAmounts, orderAmounts } from "../app/irios/feed/amounts";
import { encodeCursor, readPosition } from "../app/irios/feed/cursor";
import { isPaid, isSensitive, toFeedOrder, type OrderNode } from "../app/irios/feed/orders.server";
import { sendStockNotice, sign, stockNotice } from "../app/irios/feed/stock.server";

const money = (amount: number) => ({ shopMoney: { amount: amount.toFixed(2), currencyCode: "EUR" } });
const sha = (v: string) => createHash("sha256").update(v).digest("hex");

function order(extra: Partial<OrderNode> = {}): OrderNode {
  return {
    id: "gid://shopify/Order/9001",
    name: "#1001",
    createdAt: "2026-12-01T10:00:00Z",
    updatedAt: "2026-12-01T10:05:00Z",
    cancelledAt: null,
    displayFinancialStatus: "PAID",
    taxesIncluded: true,
    email: " Ana@Example.com ",
    phone: null,
    customer: { id: "gid://shopify/Customer/7" },
    customAttributes: [
      { key: "_irios_consent", value: "1" },
      { key: "_irios_uid", value: "fc:0e2b6b3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b" },
    ],
    billingAddress: { countryCodeV2: "ES", provinceCode: "M", zip: "28001", phone: "600 11 12 22" },
    // 2 × 12.10 (21 % VAT included) with 2.42 off, plus 4.84 shipping: 26.62 paid, 4.62 tax
    totalPriceSet: money(26.62),
    totalTaxSet: money(4.62),
    originalTotalDutiesSet: null,
    originalTotalAdditionalFeesSet: null,
    totalTipReceivedSet: null,
    paymentGatewayNames: ["shopify_payments"],
    shippingLines: { nodes: [{ title: "Standard", discountedPriceSet: money(4.84), taxLines: [{ priceSet: money(0.84) }] }] },
    lineItems: {
      nodes: [
        {
          quantity: 2,
          sku: "STICK-M",
          variant: { id: "gid://shopify/ProductVariant/222", product: { id: "gid://shopify/Product/22" } },
          originalUnitPriceSet: money(12.1),
          discountAllocations: [{ allocatedAmountSet: money(2.42) }],
          taxLines: [{ rate: 0.21, priceSet: money(3.78) }],
        },
      ],
    },
    ...extra,
  };
}

describe("amounts", () => {
  it("splits a line with tax included", () => {
    expect(lineAmounts({ quantity: 2, unitPrice: 12.1, discount: 2.42, tax: 3.78, rate: 0.21 }, true)).toEqual({
      price: 12.1,
      price_after_discounts: 10.89,
      price_excl_tax: 10,
      price_incl_tax: 12.1,
      row_total_excl_tax: 20,
      row_total_incl_tax: 24.2,
      row_discount_excl_tax: 2,
      row_tax: 3.78,
    });
  });

  it("splits a line with tax added on top (United States)", () => {
    expect(lineAmounts({ quantity: 1, unitPrice: 100, discount: 10, tax: 9, rate: null }, false)).toEqual({
      price: 110,
      price_after_discounts: 99,
      price_excl_tax: 100,
      price_incl_tax: 110,
      row_total_excl_tax: 100,
      row_total_incl_tax: 110,
      row_discount_excl_tax: 10,
      row_tax: 9,
    });
  });

  it("keeps subtotal − discount + shipping + tax = total", () => {
    const { order: o } = orderAmounts({
      taxesIncluded: true,
      total: 26.62,
      tax: 4.62,
      duties: 0,
      tips: 0,
      shipping: 4.84,
      shippingTax: 0.84,
      lines: [{ quantity: 2, unitPrice: 12.1, discount: 2.42, tax: 3.78, rate: 0.21 }],
    });
    expect(o).toEqual({
      total: 26.62,
      subtotal: 20,
      tax: 4.62,
      shipping: 4.84,
      discount: 2.42,
      subtotal_excl_tax: 20,
      subtotal_incl_tax: 24.2,
      shipping_excl_tax: 4,
      shipping_tax: 0.84,
      discount_excl_tax: 2,
    });
    expect(Math.round((o.subtotal_excl_tax - o.discount_excl_tax + o.shipping_excl_tax + o.tax) * 100) / 100).toBe(o.total);
  });
});

describe("amounts with duties, fees and tips", () => {
  it("counts duties and fees as tax and leaves tips out of the total, so the amounts still add up", () => {
    const { order: o } = orderAmounts({
      taxesIncluded: false,
      total: 100 + 21 + 5 + 3 + 2, // lines 100, tax 21, shipping 5, duties 3, tip 2
      tax: 21,
      duties: 3,
      tips: 2,
      shipping: 5,
      shippingTax: 0,
      lines: [{ quantity: 1, unitPrice: 100, discount: 0, tax: 21, rate: 0.21 }],
    });
    expect(o).toMatchObject({ total: 129, tax: 24, subtotal_excl_tax: 100, shipping_excl_tax: 5, discount_excl_tax: 0 });
  });

  it("uses the store's rate when a discount leaves no tax to derive it from", () => {
    expect(lineAmounts({ quantity: 1, unitPrice: 12.1, discount: 12.1, tax: 0, rate: 0.21 }, true)).toMatchObject({
      price_excl_tax: 10,
      row_discount_excl_tax: 10,
    });
  });
});

describe("orders", () => {
  it("gives a paid order with consent with its hashed identifiers, browser id and billing traits", () => {
    const feed = toFeedOrder(order(), "ES");
    expect(feed).toMatchObject({
      id: "9001",
      number: "#1001",
      state: "paid",
      consent: true,
      customer_id: "7",
      currency: "EUR",
      total: 26.62,
      payment_method: "shopify_payments",
      shipping_method: "Standard",
      taxes_included: true,
      address: { country: "ES", region: "M", postcode: "28001" },
      uids: {
        crm: "7",
        email_sha256: sha("ana@example.com"),
        phone_sha256: sha("+34600111222"),
        browser_id: "0e2b6b3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b",
      },
    });
    expect(feed.items).toEqual([
      expect.objectContaining({ product_id: "222", parent_id: "22", sku: "STICK-M", quantity: 2, price: 12.1 }),
    ]);
  });

  it("gives an order without consent anonymous", () => {
    const feed = toFeedOrder(order({ customAttributes: [{ key: "_irios_consent", value: "0" }] }), "ES");
    expect(feed).toMatchObject({ consent: false, customer_id: null, uids: null, address: null });
    expect(JSON.stringify(feed)).not.toContain("ana@example.com");
    const none = toFeedOrder(order({ customAttributes: [] }), "ES");
    expect(none.consent).toBe(false);
  });

  it("counts only paid, not cancelled orders", () => {
    expect(isPaid(order())).toBe(true);
    expect(isPaid(order({ displayFinancialStatus: "PARTIALLY_REFUNDED" }))).toBe(true);
    expect(isPaid(order({ displayFinancialStatus: "PENDING" }))).toBe(false);
    expect(isPaid(order({ displayFinancialStatus: "REFUNDED" }))).toBe(false);
    expect(isPaid(order({ cancelledAt: "2026-12-02T00:00:00Z" }))).toBe(false);
  });

  it("finds a product of a sensitive category, and treats one it cannot check as sensitive", () => {
    const categories = { "1": { path: "Health", depth: 1, sensitive: true }, "2": { path: "Sports", depth: 1, sensitive: false } };
    expect(isSensitive(order(), new Map([["22", [2]]]), categories)).toBe(false);
    expect(isSensitive(order(), new Map([["22", [2, 1]]]), categories)).toBe(true);
    expect(isSensitive(order(), new Map(), categories)).toBe(true);
    expect(isSensitive(order(), new Map(), { "2": categories["2"] })).toBe(false);
  });
});

describe("pagination", () => {
  const url = (query: string) => new URL(`https://app.example/api/v1/shops/a.myshopify.com/orders?${query}`);

  it("starts from updatedSince, and the cursor wins", () => {
    expect(readPosition(url("updatedSince=2026-12-01T00:00:00Z&limit=10"))).toEqual({
      position: { since: "2026-12-01T00:00:00.000Z", after: null },
      limit: 10,
    });
    const cursor = encodeCursor({ since: "2026-12-01T00:00:00.000Z", after: "abc" });
    expect(readPosition(url(`cursor=${cursor}&updatedSince=2020-01-01`)).position).toEqual({ since: "2026-12-01T00:00:00.000Z", after: "abc" });
  });

  it("caps the limit and refuses an invalid cursor or date", () => {
    expect(readPosition(url("limit=9999")).limit).toBe(250);
    expect(readPosition(url("")).limit).toBe(100);
    expect(() => readPosition(url("cursor=nope"))).toThrow("Invalid cursor.");
    expect(() => readPosition(url("updatedSince=yesterday"))).toThrow("Invalid updatedSince");
  });
});

describe("access", () => {
  it("accepts only the shop's key", () => {
    const hash = sha("irs_secret");
    expect(keyMatches(hash, "Bearer irs_secret")).toBe(true);
    expect(keyMatches(hash, "Bearer irs_other")).toBe(false);
    expect(keyMatches(hash, null)).toBe(false);
    expect(keyMatches(null, "Bearer irs_secret")).toBe(false);
  });
});

describe("stock notice", () => {
  it("carries the product ids once each, at most 100", () => {
    expect(stockNotice([22, "22", "23", null, "x"])).toBe('{"product_ids":["22","23"]}');
    expect(stockNotice([])).toBeNull();
    expect(JSON.parse(stockNotice(Array.from({ length: 150 }, (_, i) => i + 1))!).product_ids).toHaveLength(100);
  });

  it("is signed with the shop's secret", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 202 }));
    const body = '{"product_ids":["22"]}';
    expect(await sendStockNotice("https://shop.iriosmedia.example/v1/webhooks/shopify/42", "s3cret", body, fetcher as never)).toBe(true);
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)["X-Irios-Signature"]).toBe(createHmac("sha256", "s3cret").update(body).digest("base64"));
    expect(sign("s3cret", body)).toBe(createHmac("sha256", "s3cret").update(body).digest("base64"));
  });

  it("never fails the order when the service does not answer", async () => {
    const fetcher = vi.fn(async () => {
      throw new Error("timeout");
    });
    expect(await sendStockNotice("https://x.example", "s", "{}", fetcher as never)).toBe(false);
  });
});

describe("category tree for the sync service", async () => {
  const { categoryList } = await import("../app/irios/feed/categories");
  it("gives each collection its path, parents first", () => {
    expect(
      categoryList({
        "11": { path: "Sports > Hockey", depth: 2, sensitive: false },
        "10": { path: "Sports", depth: 1, sensitive: false },
        "1": { path: "Health", depth: 1, sensitive: true },
      }),
    ).toEqual([
      { id: "1", path: ["Health"] },
      { id: "10", path: ["Sports"] },
      { id: "11", path: ["Sports", "Hockey"] },
    ]);
  });
});
