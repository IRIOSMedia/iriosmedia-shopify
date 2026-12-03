// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { openPage, tick } from "./harness.mjs";

const category = { type: "CATEGORY", shopifyType: "collection", collection: 11 };

describe("consent", () => {
  it("does nothing without the configuration", async () => {
    const { api, requests } = await openPage({ store: { storeId: "" }, consent: true });
    expect(api).toBeUndefined();
    expect(requests).toEqual([]);
  });

  it("with Shopify's marketing consent, loads the tracker and sends the page events", async () => {
    const { sent } = await openPage({ page: category, consent: true, url: "/collections/hockey" });
    expect(sent.map((e) => e.id)).toEqual(["page-view", "category-view"]);
    expect(sent[0]).toMatchObject({ value: "/collections/hockey", storeId: "42", uids: [], consent: { gdpr: true } });
    expect(sent[1].value).toBe("Sports > Hockey");
  });

  it("without consent, sends nothing and loads no tracker", async () => {
    const { sent } = await openPage({ page: category, consent: false });
    expect(sent).toEqual([]);
    expect(document.querySelector('script[src*="irios-tracker"]')).toBeNull();
  });

  it("sends no page event on a sensitive page", async () => {
    const { sent } = await openPage({ page: { ...category, collection: 2 }, consent: true });
    expect(sent).toEqual([]);
  });

  it("external mode: applies a setConsent() made before the script loaded", async () => {
    const { sent } = await openPage({
      store: { consentMode: "external" },
      page: category,
      before: () => {
        const queue = [["setConsent", [true]]];
        window.IriosShopify = { _queued: true, _queue: queue };
      },
    });
    expect(document.cookie).toContain("irios_consent=1");
    expect(sent.map((e) => e.id)).toEqual(["page-view", "category-view"]);
  });

  it("always mode: consent without asking anyone", async () => {
    const { sent } = await openPage({ store: { consentMode: "always" }, page: category });
    expect(sent).toHaveLength(2);
  });

  it("asks the app for the uids of a logged-in customer and sends them", async () => {
    const uids = [{ id: "CRM", value: "7" }];
    const { sent, requests } = await openPage({
      page: { ...category, customer: true },
      consent: true,
      routes: { "/apps/irios/context": () => ({ uids }) },
    });
    expect(requests.find((r) => r.path === "/apps/irios/context")).toMatchObject({ method: "POST", body: { consent: true } });
    expect(sent[0].uids).toEqual(uids);
  });

  it("records the no of a logged-in customer, and asks nothing for an anonymous shopper", async () => {
    const logged = await openPage({ page: { ...category, customer: true }, consent: false });
    expect(logged.requests.find((r) => r.path === "/apps/irios/context").body).toEqual({ consent: false, browserId: null });
    const anonymous = await openPage({ page: category, consent: false });
    expect(anonymous.requests.some((r) => r.path === "/apps/irios/context")).toBe(false);
  });

  it("gets a signature for the browser id once, and withdraws with it", async () => {
    const { requests } = await openPage({
      page: category,
      consent: true,
      before: () => {
        document.cookie = "irs1P=browser-1; path=/";
      },
      routes: {
        "/apps/irios/context": () => ({ uids: [], browserSignature: "sig-1" }),
        "/apps/irios/revocations": () => ({}),
      },
    });
    expect(requests.find((r) => r.path === "/apps/irios/context").body).toEqual({ consent: true, browserId: "browser-1" });
    window.__consent = false;
    document.dispatchEvent(new Event("visitorConsentCollected"));
    await tick();
    expect(requests.find((r) => r.path === "/apps/irios/revocations").body).toEqual({ browserId: "browser-1", signature: "sig-1" });
    expect(document.cookie).not.toContain("irs1P");
  });
});

describe("cart", () => {
  const cartWith = (items, attributes = {}) => ({
    item_count: items.reduce((n, i) => n + i.quantity, 0),
    items,
    attributes,
  });

  it("sends add-to-cart and remove-from-cart with the difference, and cart-view on the cart page", async () => {
    let cart = cartWith([{ variant_id: 1, quantity: 1, final_price: 1000 }]);
    const { sent, api } = await openPage({
      page: { type: "CHECKOUT", shopifyType: "cart" },
      consent: true,
      routes: { "/cart.js": () => cart, "/cart/update.js": () => ({}), "/apps/irios/sensitive": () => ({ sensitive: [] }) },
    });
    expect(sent.find((e) => e.id === "cart-view").products).toEqual([{ id: "1", quantity: 1, price: 10 }]);
    cart = cartWith([
      { variant_id: 1, quantity: 3, final_price: 1000 },
      { variant_id: 2, quantity: 1, final_price: 550 },
    ]);
    await api._internal.syncCart();
    await tick();
    expect(sent.find((e) => e.id === "add-to-cart").products).toEqual([
      { id: "1", quantity: 2, price: 10 },
      { id: "2", quantity: 1, price: 5.5 },
    ]);
    cart = cartWith([{ variant_id: 2, quantity: 1, final_price: 550 }]);
    await api._internal.syncCart();
    await tick();
    expect(sent.find((e) => e.id === "remove-from-cart").products).toEqual([{ id: "1", quantity: 3, price: 10 }]);
  });

  it("leaves out the products the app cannot check (in doubt, sensitive)", async () => {
    let cart = cartWith([]);
    const { sent, api } = await openPage({ page: category, consent: true, routes: { "/cart.js": () => cart } });
    cart = cartWith([{ variant_id: 1, quantity: 1, final_price: 1000 }]);
    await api._internal.syncCart();
    await tick();
    expect(sent.some((e) => e.id === "add-to-cart")).toBe(false);
  });

  it("leaves the sensitive products out of the cart events", async () => {
    let cart = cartWith([]);
    const { sent, api } = await openPage({
      page: category,
      consent: true,
      routes: {
        "/cart.js": () => cart,
        "/cart/update.js": () => ({}),
        "/apps/irios/sensitive": () => ({ sensitive: ["2"] }),
      },
    });
    cart = cartWith([
      { variant_id: 1, quantity: 1, final_price: 1000 },
      { variant_id: 2, quantity: 1, final_price: 500 },
    ]);
    await api._internal.syncCart();
    await tick();
    expect(sent.find((e) => e.id === "add-to-cart").products.map((p) => p.id)).toEqual(["1"]);
  });

  it("keeps the answer and, with a yes, the IRIOS browser id on the order", async () => {
    const { requests } = await openPage({
      page: category,
      consent: true,
      before: () => {
        document.cookie = "irs1P=browser-1; path=/";
        window.localStorage.setItem("irios_browser_signature", JSON.stringify({ id: "browser-1", signature: "s" }));
      },
      routes: {
        "/cart.js": () => cartWith([{ variant_id: 1, quantity: 1, final_price: 1000 }]),
        "/cart/update.js": () => ({}),
      },
    });
    expect(requests.find((r) => r.path === "/cart/update.js").body).toEqual({
      attributes: { _irios_consent: "1", _irios_uid: "browser-1" },
    });
  });

  it("without consent, the order keeps the no and no id", async () => {
    const { requests } = await openPage({
      page: category,
      consent: false,
      routes: {
        "/cart.js": () => cartWith([{ variant_id: 1, quantity: 1, final_price: 1000 }], { _irios_consent: "1", _irios_uid: "x" }),
        "/cart/update.js": () => ({}),
      },
    });
    expect(requests.find((r) => r.path === "/cart/update.js").body).toEqual({
      attributes: { _irios_consent: "0", _irios_uid: "" },
    });
  });
});

describe("checkout-step", () => {
  it("is sent when the shopper goes to the checkout, also from a sensitive page, and only with consent", async () => {
    const html = '<form action="/cart" method="post"><button type="submit" name="checkout">Check out</button></form>';
    const consented = await openPage({ page: { ...category, collection: 2 }, consent: true, html });
    document.querySelector('[name="checkout"]').addEventListener("click", (e) => e.preventDefault());
    document.querySelector('[name="checkout"]').click();
    await tick();
    expect(consented.sent.filter((e) => e.id === "checkout-step").map((e) => e.value)).toEqual(["checkout"]);

    const declined = await openPage({ page: category, consent: false, html });
    document.querySelector('[name="checkout"]').addEventListener("click", (e) => e.preventDefault());
    document.querySelector('[name="checkout"]').click();
    await tick();
    expect(declined.sent).toEqual([]);
  });
});

describe("product page", () => {
  it("sends product-view of the variant the shopper chooses", async () => {
    const { sent } = await openPage({
      page: {
        type: "PRODUCT_DETAIL",
        shopifyType: "product",
        product: {
          id: 5,
          collections: [11],
          selectedVariant: 51,
          variants: [
            { id: 51, price: 1000, available: true },
            { id: 52, price: 1200, available: true },
          ],
        },
      },
      html: '<form action="/cart/add"><select name="id"><option value="51">S</option><option value="52">M</option></select></form>',
      consent: true,
    });
    const select = document.querySelector('[name="id"]');
    select.value = "52";
    select.dispatchEvent(new Event("change", { bubbles: true }));
    await tick();
    expect(sent.filter((e) => e.id === "product-view").map((e) => e.products[0])).toEqual([
      { id: "51", price: 10, quantity: 1 },
      { id: "52", price: 12, quantity: 1 },
    ]);
  });
});
