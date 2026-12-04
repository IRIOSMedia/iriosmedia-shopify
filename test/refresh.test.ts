import { describe, expect, it, vi } from "vitest";
import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { DEFAULTS, type Settings } from "../app/irios/settings";
import { storefrontConfig } from "../app/irios/storefront";
import { APP_VERSION, canonical, refreshStorefront } from "../app/irios/store.server";

const configured: Settings = { ...DEFAULTS, enabled: true, domain: "shop.iriosmedia.online", storeId: 42 };

const menuItem = (id: number, title: string, items: unknown[] = []) => ({
  title,
  type: "COLLECTION",
  resourceId: `gid://shopify/Collection/${id}`,
  items,
});

/** A fake Admin API: answers the app's queries by operation name and records the metafields it saves. */
function fakeAdmin(state: { settings?: unknown; storefront?: unknown; menu: unknown[] }) {
  const saved: { key: string; value: unknown }[] = [];
  const graphql = vi.fn(async (query: string, options?: { variables?: Record<string, unknown> }) => {
    let data: unknown;
    if (query.includes("IriosRefresh")) {
      data = {
        currentAppInstallation: {
          id: "gid://shopify/AppInstallation/1",
          settings: state.settings === undefined ? null : { jsonValue: state.settings },
          storefront: state.storefront === undefined ? null : { jsonValue: state.storefront },
        },
      };
    } else if (query.includes("IriosCategoryMenu")) {
      data = { menus: { nodes: [{ handle: "main-menu", items: state.menu }] } };
    } else if (query.includes("IriosSaveSettings")) {
      for (const m of options?.variables?.metafields as { key: string; value: string }[]) {
        saved.push({ key: m.key, value: JSON.parse(m.value) });
      }
      data = { metafieldsSet: { userErrors: [] } };
    } else {
      throw new Error(`Unexpected query: ${query.slice(0, 80)}`);
    }
    return { json: async () => ({ data }) } as Response;
  });
  return { admin: { graphql } as unknown as AdminApiContext, saved };
}

const tree = (title: string) => [{ id: 1, title: "Ropa", children: [{ id: 2, title, children: [] }] }];
const menu = (title: string) => [menuItem(1, "Ropa", [menuItem(2, title)])];

describe("refreshStorefront", () => {
  it("saves the new category tree when the menu changed, without touching the settings", async () => {
    const before = storefrontConfig(configured, tree("Camisetas"), APP_VERSION);
    const { admin, saved } = fakeAdmin({ settings: configured, storefront: before, menu: menu("Camisetas y polos") });

    const config = await refreshStorefront(admin, "a.myshopify.com");

    expect(config?.categories["2"]).toEqual({ path: "Ropa > Camisetas y polos", depth: 2, sensitive: false });
    expect(saved).toEqual([{ key: "storefront", value: config }]);
  });

  it("saves nothing when the menu is the same, whatever the order of the keys Shopify returns", async () => {
    const current = JSON.parse(canonical(storefrontConfig(configured, tree("Camisetas"), APP_VERSION)));
    const { admin, saved } = fakeAdmin({ settings: configured, storefront: current, menu: menu("Camisetas") });

    expect(await refreshStorefront(admin, "b.myshopify.com")).not.toBeNull();
    expect(saved).toEqual([]);
  });

  it("does nothing in a shop whose settings were never saved", async () => {
    const { admin, saved } = fakeAdmin({ menu: menu("Camisetas") });

    expect(await refreshStorefront(admin, "c.myshopify.com")).toBeNull();
    expect(saved).toEqual([]);
  });

  it("keeps the store without the app while IRIOS Media is disabled", async () => {
    const { admin, saved } = fakeAdmin({
      settings: { ...configured, enabled: false },
      storefront: { enabled: false },
      menu: menu("Camisetas"),
    });

    expect(await refreshStorefront(admin, "d.myshopify.com")).toBeNull();
    expect(saved).toEqual([]);
  });
});

describe("canonical", () => {
  it("ignores the order of object keys but not of arrays", () => {
    expect(canonical({ b: 1, a: { d: [2, 1], c: null } })).toBe(canonical({ a: { c: null, d: [2, 1] }, b: 1 }));
    expect(canonical({ a: [1, 2] })).not.toBe(canonical({ a: [2, 1] }));
  });
});
