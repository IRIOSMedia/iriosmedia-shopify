import type { LoaderFunctionArgs } from "react-router";
import db from "../db.server";
import { shopFeed } from "../irios/feed/access.server";
import { feedRequest, json } from "../irios/feed/request.server";
import { storefrontToken } from "../irios/feed/storefront-token.server";
import { categoryList } from "../irios/feed/categories";
import { refreshStorefront } from "../irios/store.server";

/**
 * GET /api/v1/shops/<shop>/sync → {webhook_url, webhook_secret, storefront_token}
 *
 * - Where the app sends the shop's stock notices and the secret it signs them with (X-Irios-Signature): null while
 *   IRIOS Media is not set up in the shop.
 * - The Storefront API token the service reads the catalog with: it can read published products and their stock,
 *   nothing else (never orders or customers).
 * - The category tree (the collections of the main menu, D-4): each collection with the names of its path from the
 *   root, as the storefront uses them. Empty while IRIOS Media is not set up.
 *
 * Each call also brings the storefront's category tree up to date with the main menu (refreshStorefront): the service
 * calls it at least once an hour, and Shopify tells apps nothing when a menu changes.
 */
export const loader = ({ request, params }: LoaderFunctionArgs) =>
  feedRequest(request, params.shop, async ({ shop, admin }) => {
    const [config, feed] = await Promise.all([refreshStorefront(admin, shop), shopFeed(db, shop)]);
    return json({
      webhook_url: config ? `https://${config.jsDomain}/v1/webhooks/shopify/${config.storeId}` : null,
      webhook_secret: config ? feed.webhookSecret : null,
      storefront_token: await storefrontToken(db, admin, shop),
      categories: config ? categoryList(config.categories ?? {}) : [],
    });
  });
