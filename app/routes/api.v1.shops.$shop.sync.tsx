import type { LoaderFunctionArgs } from "react-router";
import db from "../db.server";
import { shopFeed } from "../irios/feed/access.server";
import { feedRequest, json } from "../irios/feed/request.server";
import { storefrontToken } from "../irios/feed/storefront-token.server";
import { categoryList } from "../irios/feed/categories";

/**
 * GET /api/v1/shops/<shop>/sync → {webhook_url, webhook_secret, storefront_token}
 *
 * - Where the app sends the shop's stock notices and the secret it signs them with (X-Irios-Signature): null while
 *   IRIOS Media is not set up in the shop.
 * - The Storefront API token the service reads the catalog with: it can read published products and their stock,
 *   nothing else (never orders or customers).
 * - The category tree (the collections of the main menu, D-4): each collection with the names of its path from the
 *   root, as the storefront uses them. Empty while IRIOS Media is not set up.
 */
export const loader = ({ request, params }: LoaderFunctionArgs) =>
  feedRequest(request, params.shop, async ({ shop, admin, config }) => {
    const feed = await shopFeed(db, shop);
    return json({
      webhook_url: config ? `https://${config.jsDomain}/v1/webhooks/shopify/${config.storeId}` : null,
      webhook_secret: config ? feed.webhookSecret : null,
      storefront_token: await storefrontToken(db, admin, shop),
      categories: config ? categoryList(config.categories ?? {}) : [],
    });
  });
