import type { StorefrontCategory } from "./storefront";

/** At most this many variants per request (a cart rarely has more different products). */
export const MAX_VARIANTS = 50;

/** Numeric variant ids of the request: valid and once each, at most MAX_VARIANTS. */
export function variantIds(value: unknown): string[] {
  const ids = Array.isArray(value) ? value.map((v) => String(v).trim()).filter((v) => /^[1-9][0-9]*$/.test(v)) : [];
  return [...new Set(ids)].slice(0, MAX_VARIANTS);
}

/**
 * The sensitive variants among the asked ones: those of a product in a sensitive collection of the category tree.
 * A variant Shopify did not return (removed, or not visible to the app) counts as sensitive: in doubt, sensitive.
 */
export function sensitiveVariants(
  asked: string[],
  found: Map<string, number[]>,
  categories: Record<string, StorefrontCategory>,
): string[] {
  return asked.filter((id) => {
    const collections = found.get(id);
    return !collections || collections.some((c) => categories[String(c)]?.sensitive === true);
  });
}
