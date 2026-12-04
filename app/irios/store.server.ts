import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { readSettings, type Settings } from "./settings";
import { storefrontConfig, type CategoryNode, type StorefrontConfig } from "./storefront";

/**
 * Where the settings live: two app-data metafields on the app installation, hidden from the Shopify admin and
 * readable only by this app and its theme extension (Liquid `app.metafields.irios.*`).
 * - irios.settings: what the merchant saved, as the admin form shows it.
 * - irios.storefront: the configuration the storefront receives (storefront.ts), so Liquid only prints it.
 */
export const NAMESPACE = "irios";
export const SETTINGS_KEY = "settings";
export const STOREFRONT_KEY = "storefront";

/** Handle of the store menu whose collections form the category tree. */
export const CATEGORY_MENU = "main-menu";

export const APP_VERSION = process.env.npm_package_version ?? "0.1.0";

type Admin = AdminApiContext;

async function graphql<T>(admin: Admin, query: string, variables?: Record<string, unknown>): Promise<T> {
  const response = await admin.graphql(query, variables ? { variables } : undefined);
  const body = (await response.json()) as { data?: T; errors?: unknown };
  if (!body.data) {
    throw new Error(`Shopify Admin API error: ${JSON.stringify(body.errors ?? "no data")}`);
  }
  return body.data;
}

export async function loadSettings(admin: Admin): Promise<{ installationId: string; settings: Settings }> {
  const data = await graphql<{
    currentAppInstallation: { id: string; settings: { jsonValue: unknown } | null };
  }>(
    admin,
    `#graphql
    query IriosSettings {
      currentAppInstallation {
        id
        settings: metafield(namespace: "${NAMESPACE}", key: "${SETTINGS_KEY}") { jsonValue }
      }
    }`,
  );
  return {
    installationId: data.currentAppInstallation.id,
    settings: readSettings(data.currentAppInstallation.settings?.jsonValue),
  };
}

const CACHE_MS = 60_000;
const storefrontCache = new Map<string, { at: number; config: StorefrontConfig | null }>();

/**
 * The storefront configuration of a shop, as the app embed prints it; null while IRIOS Media is disabled or not
 * configured. Kept for a minute per shop: the storefront endpoints need it on every request.
 */
export async function loadStorefront(admin: Admin, shop: string): Promise<StorefrontConfig | null> {
  const cached = storefrontCache.get(shop);
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return cached.config;
  }
  const data = await graphql<{ currentAppInstallation: { storefront: { jsonValue: unknown } | null } }>(
    admin,
    `#graphql
    query IriosStorefront {
      currentAppInstallation {
        storefront: metafield(namespace: "${NAMESPACE}", key: "${STOREFRONT_KEY}") { jsonValue }
      }
    }`,
  );
  const value = data.currentAppInstallation.storefront?.jsonValue as Partial<StorefrontConfig> | undefined;
  const config = value && value.jsDomain && value.storeId ? (value as StorefrontConfig) : null;
  storefrontCache.set(shop, { at: Date.now(), config });
  return config;
}

// Liquid cannot read null from a json metafield: {"enabled": false} keeps the store without the app.
const storefrontValue = (config: StorefrontConfig | null) => config ?? { enabled: false };

async function setMetafields(
  admin: Admin,
  installationId: string,
  values: Record<string, unknown>,
): Promise<void> {
  const data = await graphql<{
    metafieldsSet: { userErrors: { field: string[] | null; message: string }[] };
  }>(
    admin,
    `#graphql
    mutation IriosSaveSettings($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) {
        userErrors { field message }
      }
    }`,
    {
      metafields: Object.entries(values).map(([key, value]) => ({
        ownerId: installationId,
        namespace: NAMESPACE,
        key,
        type: "json",
        value: JSON.stringify(value),
      })),
    },
  );
  // This instance sees the new settings at once; others within a minute
  storefrontCache.clear();
  const errors = data.metafieldsSet.userErrors;
  if (errors.length > 0) {
    throw new Error(`Could not save the settings: ${errors.map((e) => e.message).join("; ")}`);
  }
}

/** Saves the settings and the storefront configuration built from them, both at once. */
export async function saveSettings(
  admin: Admin,
  installationId: string,
  settings: Settings,
  tree: CategoryNode[],
): Promise<void> {
  await setMetafields(admin, installationId, {
    [SETTINGS_KEY]: settings,
    [STOREFRONT_KEY]: storefrontValue(storefrontConfig(settings, tree, APP_VERSION)),
  });
}

/** JSON with its object keys sorted, to compare two values whatever the order Shopify returns them in. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

/**
 * Rebuilds the storefront configuration from the saved settings and the current main menu, and saves it when it
 * changed: the merchant edited the menu or the title of a collection in it, or a new version of the app is running.
 * Shopify has no webhook for menu changes, so this runs whenever the merchant opens the app and on every call of the
 * IRIOS Media sync service to /sync (at least once an hour, and whenever it reads changed products): a menu change
 * reaches the storefront within an hour at most, without saving the settings again. Returns the current configuration (null while IRIOS Media is disabled or not set up).
 */
export async function refreshStorefront(admin: Admin, shop: string): Promise<StorefrontConfig | null> {
  const [data, tree] = await Promise.all([
    graphql<{
      currentAppInstallation: {
        id: string;
        settings: { jsonValue: unknown } | null;
        storefront: { jsonValue: unknown } | null;
      };
    }>(
      admin,
      `#graphql
      query IriosRefresh {
        currentAppInstallation {
          id
          settings: metafield(namespace: "${NAMESPACE}", key: "${SETTINGS_KEY}") { jsonValue }
          storefront: metafield(namespace: "${NAMESPACE}", key: "${STOREFRONT_KEY}") { jsonValue }
        }
      }`,
    ),
    loadCategoryTree(admin),
  ]);
  const installation = data.currentAppInstallation;
  // Never saved: the store stays as without the app until the merchant saves the settings
  if (!installation.settings) {
    return null;
  }
  const config = storefrontConfig(readSettings(installation.settings.jsonValue), tree, APP_VERSION);
  const value = storefrontValue(config);
  if (canonical(installation.storefront?.jsonValue ?? null) !== canonical(value)) {
    await setMetafields(admin, installation.id, { [STOREFRONT_KEY]: value });
    console.info(`IRIOS Media storefront configuration refreshed for ${shop}`);
  }
  storefrontCache.set(shop, { at: Date.now(), config });
  return config;
}

interface MenuItem {
  title: string;
  type: string;
  resourceId: string | null;
  items?: MenuItem[];
}

/** Numeric id of a collection global id: gid://shopify/Collection/123 → 123. */
export function collectionId(gid: string | null): number | null {
  const match = gid ? /^gid:\/\/shopify\/Collection\/([1-9][0-9]*)$/.exec(gid) : null;
  return match ? Number(match[1]) : null;
}

/**
 * The category tree from the menu items: links to collections are categories; any other link (a page, a URL, the
 * catalog) is skipped, and the collections under it move up to its level.
 */
export function menuToTree(items: MenuItem[]): CategoryNode[] {
  const nodes: CategoryNode[] = [];
  for (const item of items) {
    const children = menuToTree(item.items ?? []);
    const id = item.type === "COLLECTION" ? collectionId(item.resourceId) : null;
    if (id === null) {
      nodes.push(...children);
      continue;
    }
    nodes.push({ id, title: item.title.trim(), children });
  }
  return nodes;
}

/** The store's category tree: the collections of its main menu (up to the three levels Shopify allows). */
export async function loadCategoryTree(admin: Admin): Promise<CategoryNode[]> {
  const item = "title type resourceId";
  const data = await graphql<{ menus: { nodes: { handle: string; items: MenuItem[] }[] } }>(
    admin,
    `#graphql
    query IriosCategoryMenu {
      menus(first: 50) {
        nodes {
          handle
          items { ${item} items { ${item} items { ${item} } } }
        }
      }
    }`,
  );
  const menu = data.menus.nodes.find((node) => node.handle === CATEGORY_MENU);
  return menu ? menuToTree(menu.items) : [];
}

/** Every collection id of the tree, to validate the sensitive categories. */
export function treeIds(tree: CategoryNode[]): Set<number> {
  const ids = new Set<number>();
  const visit = (nodes: CategoryNode[]) => {
    for (const node of nodes) {
      ids.add(node.id);
      visit(node.children);
    }
  };
  visit(tree);
  return ids;
}
