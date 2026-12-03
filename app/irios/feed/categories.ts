import type { StorefrontCategory } from "../storefront";

/**
 * The category tree for the sync service: each collection of the main menu with its path from the root, parents
 * first. A collection linked at several places keeps its deepest one, as on the storefront.
 */
export function categoryList(categories: Record<string, StorefrontCategory>): { id: string; path: string[] }[] {
  return Object.entries(categories)
    .map(([id, c]) => ({ id, path: c.path.split(" > "), depth: c.depth }))
    .sort((a, b) => a.depth - b.depth || Number(a.id) - Number(b.id))
    .map(({ id, path }) => ({ id, path }));
}
