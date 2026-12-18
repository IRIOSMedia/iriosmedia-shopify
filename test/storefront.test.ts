import { describe, expect, it } from "vitest";
import { DEFAULTS, type Settings } from "../app/irios/settings";
import { flattenCategories, storefrontConfig, type CategoryNode } from "../app/irios/storefront";
import { collectionId, menuToTree, treeIds } from "../app/irios/store.server";

const tree: CategoryNode[] = [
  {
    id: 1,
    title: "Health",
    children: [{ id: 2, title: "Vitamins", children: [{ id: 3, title: "Kids", children: [] }] }],
  },
  { id: 4, title: "Beauty", children: [{ id: 3, title: "Kids", children: [] }] },
];

const configured: Settings = { ...DEFAULTS, enabled: true, domain: "shop.iriosmedia.online", storeId: 42 };

describe("flattenCategories", () => {
  it("gives each collection its path, depth and sensitivity", () => {
    expect(flattenCategories(tree, [1])).toEqual({
      "1": { path: "Health", depth: 1, sensitive: true },
      "2": { path: "Health > Vitamins", depth: 2, sensitive: true },
      "3": { path: "Health > Vitamins > Kids", depth: 3, sensitive: true },
      "4": { path: "Beauty", depth: 1, sensitive: false },
    });
  });

  it("keeps a collection sensitive when only its shallower place is", () => {
    expect(flattenCategories(tree, [4])["3"]).toEqual({ path: "Health > Vitamins > Kids", depth: 3, sensitive: true });
  });
});

describe("storefrontConfig", () => {
  it("is null while disabled or not configured", () => {
    expect(storefrontConfig(DEFAULTS, tree, "1.0.0")).toBeNull();
    expect(storefrontConfig({ ...configured, storeId: null }, tree, "1.0.0")).toBeNull();
    expect(storefrontConfig({ ...configured, enabled: false }, tree, "1.0.0")).toBeNull();
  });

  it("groups the search positions by ad unit and gives each placement its ad unit type", () => {
    const config = storefrontConfig(
      {
        ...configured,
        sponsoredEnabled: true,
        sponsoredPositions: [
          { position: 1, id: 7, auth: "a" },
          { position: 2, id: 8, auth: "b" },
          { position: 5, id: 7, auth: "a" },
        ],
        displayEnabled: true,
        placements: [{ tag: "v", format: "video", device: "mobile", id: 5, auth: "x", position: "" }],
      },
      tree,
      "1.0.0",
    );
    expect(config?.sponsored).toEqual([
      { adUnit: 7, auth: "a", positions: [1, 5] },
      { adUnit: 8, auth: "b", positions: [2] },
    ]);
    expect(config?.display).toEqual({
      gridAfter: 6,
      placements: [{ tag: "v", type: "video", device: "mobile", adUnit: 5, auth: "x", position: "" }],
    });
    expect(config).toMatchObject({ version: "1.0.0", jsDomain: "shop.iriosmedia.online", storeId: "42" });
  });

  it("leaves disabled sections out", () => {
    const config = storefrontConfig({ ...configured, pushEnabled: false, pushAdUnit: 9, pushAuth: "p" }, tree, "1.0.0");
    expect(config).toMatchObject({ sponsored: null, display: null, push: null });
  });

  it("includes push with its ad unit, authorization and trigger", () => {
    const config = storefrontConfig({ ...configured, pushEnabled: true, pushAdUnit: 9, pushAuth: "p" }, tree, "1.0.0");
    expect(config?.push).toMatchObject({ adUnit: 9, auth: "p", trigger: "after_purchase", afterPages: 2, repeatDays: 30 });
    // Without its ad unit or authorization, nothing
    expect(storefrontConfig({ ...configured, pushEnabled: true, pushAdUnit: null, pushAuth: "p" }, tree, "1.0.0")?.push).toBeNull();
  });
});

describe("menuToTree", () => {
  it("keeps the collections and lifts those under other links", () => {
    expect(
      menuToTree([
        {
          title: " Health ",
          type: "COLLECTION",
          resourceId: "gid://shopify/Collection/1",
          items: [{ title: "About", type: "PAGE", resourceId: "gid://shopify/Page/9" }],
        },
        {
          title: "Shop",
          type: "CATALOG",
          resourceId: null,
          items: [{ title: "Beauty", type: "COLLECTION", resourceId: "gid://shopify/Collection/4", items: [] }],
        },
      ]),
    ).toEqual([
      { id: 1, title: "Health", children: [] },
      { id: 4, title: "Beauty", children: [] },
    ]);
  });

  it("reads numeric collection ids only", () => {
    expect(collectionId("gid://shopify/Collection/12")).toBe(12);
    expect(collectionId("gid://shopify/Product/12")).toBeNull();
    expect(collectionId(null)).toBeNull();
  });

  it("lists every id of the tree", () => {
    expect([...treeIds(tree)].sort()).toEqual([1, 2, 3, 4]);
  });
});
