import { FORMATS, type Settings } from "./settings";

/**
 * A collection of the store's category tree: the main menu, where links to collections nested under other links
 * form the categories IRIOS Media sees.
 */
export interface CategoryNode {
  /** Numeric collection id. */
  id: number;
  title: string;
  children: CategoryNode[];
}

export interface StorefrontCategory {
  /** Names from the root, joined with " > ", as the category-view event and the auctions send it. */
  path: string;
  /** Depth from the root (1 = top level), to pick the deepest category of a product. */
  depth: number;
  /** Marked as sensitive, or under a collection that is. */
  sensitive: boolean;
}

/**
 * What the storefront JavaScript receives, printed in the page by the app embed block. It goes in HTML that Shopify
 * may cache, so it is only about the store, never about the visitor (that comes from /apps/irios/context).
 * null when IRIOS Media is disabled or not configured: the store then stays exactly as without the app.
 */
export interface StorefrontConfig {
  version: string;
  jsDomain: string;
  storeId: string;
  consentMode: Settings["consentMode"];
  sensitiveSearches: boolean;
  sponsoredLabel: string;
  sponsored: { adUnit: number; auth: string; positions: number[] }[] | null;
  display: {
    gridAfter: number;
    placements: {
      tag: string;
      type: (typeof FORMATS)[keyof typeof FORMATS];
      device: string;
      adUnit: number;
      auth: string;
      position: string;
    }[];
  } | null;
  push: { adUnit: number; auth: string; trigger: string; afterPages: number; repeatDays: number } | null;
  /** Category tree by numeric collection id. */
  categories: Record<string, StorefrontCategory>;
}

/** Every collection of the tree with its path and whether it is sensitive (a marked one covers its descendants). */
export function flattenCategories(
  tree: CategoryNode[],
  sensitiveIds: readonly number[],
): Record<string, StorefrontCategory> {
  const marked = new Set(sensitiveIds);
  const result: Record<string, StorefrontCategory> = {};
  const visit = (nodes: CategoryNode[], parents: string[], inherited: boolean) => {
    for (const node of nodes) {
      const names = [...parents, node.title];
      const sensitive = inherited || marked.has(node.id);
      const key = String(node.id);
      const existing = result[key];
      // A collection linked twice in the menu keeps its deepest path; it is sensitive if any of its places is.
      if (!existing || existing.depth < names.length) {
        result[key] = { path: names.join(" > "), depth: names.length, sensitive: sensitive || !!existing?.sensitive };
      } else if (sensitive) {
        existing.sensitive = true;
      }
      visit(node.children, names, sensitive);
    }
  };
  visit(tree, [], false);
  return result;
}

/**
 * Push notifications stay off on Shopify for now: the service worker can only be served under /apps/irios/, so it
 * does not control the store's pages, and the IRIOS Media loader needs one that does.
 */
export const PUSH_AVAILABLE = false;

export function storefrontConfig(
  settings: Settings,
  tree: CategoryNode[],
  version: string,
): StorefrontConfig | null {
  if (!settings.enabled || settings.domain === "" || settings.storeId === null) {
    return null;
  }

  const units = new Map<number, { adUnit: number; auth: string; positions: number[] }>();
  for (const slot of settings.sponsoredPositions) {
    const unit = units.get(slot.id) ?? { adUnit: slot.id, auth: slot.auth, positions: [] };
    unit.positions.push(slot.position);
    units.set(slot.id, unit);
  }

  return {
    version,
    jsDomain: settings.domain,
    storeId: String(settings.storeId),
    consentMode: settings.consentMode,
    sensitiveSearches: settings.sensitiveSearches,
    sponsoredLabel: settings.sponsoredLabel,
    sponsored: settings.sponsoredEnabled && units.size > 0 ? [...units.values()] : null,
    display:
      settings.displayEnabled && settings.placements.length > 0
        ? {
            gridAfter: settings.gridAfter,
            placements: settings.placements.map((p) => ({
              tag: p.tag,
              type: FORMATS[p.format],
              device: p.device,
              adUnit: p.id,
              auth: p.auth,
              position: p.position,
            })),
          }
        : null,
    push:
      PUSH_AVAILABLE && settings.pushEnabled && settings.pushAdUnit !== null && settings.pushAuth !== ""
        ? {
            adUnit: settings.pushAdUnit,
            auth: settings.pushAuth,
            trigger: settings.pushTrigger,
            afterPages: settings.pushAfterPages,
            repeatDays: settings.pushRepeatDays,
          }
        : null,
    categories: flattenCategories(tree, settings.sensitiveCategories),
  };
}
