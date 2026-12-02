import type { ActionFunctionArgs } from "react-router";
import { answer, proxyRequest } from "../irios/proxy.server";
import { sensitiveVariants, variantIds } from "../irios/sensitive";

/**
 * POST /apps/irios/sensitive {variants} → {sensitive}
 *
 * Which variants of the shopper's cart belong to a sensitive category, so their cart events leave them out (SEN-2b).
 * Only product data: nothing about the shopper.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const proxy = await proxyRequest(request);
  if (!proxy) {
    return answer({ sensitive: [] });
  }
  const asked = variantIds(proxy.body.variants);
  const categories = proxy.config.categories ?? {};
  const anySensitive = Object.values(categories).some((c) => c.sensitive);
  if (asked.length === 0 || !anySensitive) {
    return answer({ sensitive: [] });
  }
  try {
    const response = await proxy.admin.graphql(
      `#graphql
      query IriosVariantCollections($ids: [ID!]!) {
        nodes(ids: $ids) {
          ... on ProductVariant {
            id
            product { collections(first: 250) { nodes { id } } }
          }
        }
      }`,
      { variables: { ids: asked.map((id) => `gid://shopify/ProductVariant/${id}`) } },
    );
    const body = (await response.json()) as {
      data?: { nodes: ({ id: string; product: { collections: { nodes: { id: string }[] } } } | null)[] };
    };
    const found = new Map<string, number[]>();
    for (const node of body.data?.nodes ?? []) {
      if (node?.id) {
        found.set(
          node.id.replace("gid://shopify/ProductVariant/", ""),
          node.product.collections.nodes.map((c) => Number(c.id.replace("gid://shopify/Collection/", ""))),
        );
      }
    }
    return answer({ sensitive: sensitiveVariants(asked, found, categories) });
  } catch (error) {
    console.error(`IRIOS Media: the sensitive variants could not be checked: ${(error as Error).message}`);
    return answer({ sensitive: asked });
  }
};

export const loader = () => answer({ error: "Use POST" }, 405);
