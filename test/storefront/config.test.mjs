// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildConfig, defaultVariant, liveSearchUnits, normalizeLanguage, productCategory } from "../../storefront/src/config.mjs";
import { STORE } from "./harness.mjs";

const page = (extra) => ({ type: "", shopifyType: "page", language: "en", currency: "EUR", ...extra });

describe("buildConfig", () => {
  it("is null without the IRIOS Media domain or the Store ID", () => {
    expect(buildConfig(null, page())).toBeNull();
    expect(buildConfig({ ...STORE, storeId: "" }, page())).toBeNull();
    expect(buildConfig({ ...STORE, jsDomain: "" }, page())).toBeNull();
  });

  it("gives a collection of the category tree its path, and sends category-view", () => {
    const cfg = buildConfig(STORE, page({ type: "CATEGORY", collection: 11 }));
    expect(cfg.page).toEqual({ pageType: "CATEGORY", category: ["Sports", "Hockey"] });
    expect(cfg.events).toEqual([{ id: "category-view", value: "Sports > Hockey" }]);
    expect(cfg.sensitive.page).toBe(false);
  });

  it("treats a collection outside the tree as a listing (MERCHANDISING)", () => {
    const cfg = buildConfig(STORE, page({ type: "CATEGORY", collection: 99 }));
    expect(cfg.page).toEqual({ pageType: "MERCHANDISING" });
    expect(cfg.events).toEqual([]);
  });

  it("marks a collection under a sensitive one as sensitive", () => {
    expect(buildConfig(STORE, page({ type: "CATEGORY", collection: 2 })).sensitive.page).toBe(true);
  });

  it("gives a product the deepest of its collections and sends product-view of its default variant", () => {
    const cfg = buildConfig(
      STORE,
      page({
        type: "PRODUCT_DETAIL",
        shopifyType: "product",
        product: {
          id: 5,
          collections: [10, 11, 99],
          selectedVariant: 51,
          variants: [
            { id: 51, price: 1990, available: false },
            { id: 52, price: 2490, available: true },
          ],
        },
      }),
    );
    expect(cfg.page).toEqual({ pageType: "PRODUCT_DETAIL", category: ["Sports", "Hockey"] });
    expect(cfg.events).toEqual([{ id: "product-view", products: [{ id: "52", price: 24.9, quantity: 1 }] }]);
    expect(cfg.variants).toEqual([
      { id: 51, price: 19.9, available: false, sensitive: false },
      { id: 52, price: 24.9, available: true, sensitive: false },
    ]);
  });

  it("asks for no ads on a product without a category, and marks a product in a sensitive collection", () => {
    const noCategory = buildConfig(STORE, page({ type: "PRODUCT_DETAIL", product: { collections: [99], variants: [] } }));
    expect(noCategory.page).toEqual({ pageType: "" });
    const sensitive = buildConfig(
      STORE,
      page({ type: "PRODUCT_DETAIL", product: { collections: [10, 1], variants: [{ id: 7, price: 100, available: true }] } }),
    );
    expect(sensitive.sensitive.page).toBe(true);
    expect(sensitive.variants[0].sensitive).toBe(true);
  });

  it("sends the search trimmed, and no ads for an empty one", () => {
    const cfg = buildConfig(STORE, page({ type: "SEARCH", search: "  stick  " }));
    expect(cfg.page).toEqual({ pageType: "SEARCH", searchQuery: "stick" });
    expect(cfg.events).toEqual([{ id: "search", value: "stick" }]);
    expect(buildConfig(STORE, page({ type: "SEARCH", search: " " })).page).toEqual({ pageType: "" });
  });

  it("uses the store's Sponsored label, or the translated default", () => {
    expect(buildConfig(STORE, page(), { sponsored: "Patrocinado" }).sponsoredLabel).toBe("Patrocinado");
    expect(buildConfig({ ...STORE, sponsoredLabel: "Ad" }, page(), { sponsored: "Patrocinado" }).sponsoredLabel).toBe("Ad");
  });
});

describe("helpers", () => {
  it("normalizes the language for the loader", () => {
    expect(normalizeLanguage("pt-br")).toBe("pt-BR");
    expect(normalizeLanguage("es")).toBe("es");
    expect(normalizeLanguage("")).toBeNull();
  });

  it("breaks ties between categories with the lowest id", () => {
    expect(productCategory(STORE.categories, [11, 2])).toEqual(STORE.categories["2"]);
  });

  it("takes the dropdown's ad unit from the lowest search position, for one ad", () => {
    expect(liveSearchUnits([{ adUnit: 8, auth: "b", positions: [3] }, { adUnit: 7, auth: "a", positions: [2, 1] }])).toEqual([
      { adUnit: 7, auth: "a", positions: [1] },
    ]);
    expect(liveSearchUnits([])).toBeNull();
  });

  it("falls back to the first variant when none has stock", () => {
    expect(defaultVariant({ variants: [{ id: 1, available: false }], selectedVariant: 9 })).toEqual({ id: 1, available: false });
  });
});
