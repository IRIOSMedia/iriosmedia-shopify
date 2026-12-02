import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import db from "../../db.server";
import { unauthenticated } from "../../shopify.server";
import { loadStorefront } from "../store.server";
import type { StorefrontConfig } from "../storefront";
import { isShopDomain, keyMatches } from "./access.server";
import { InvalidRequest } from "./cursor";

/**
 * A request of the IRIOS Media sync service to the feed of one shop (/api/v1/shops/<shop>/...): read only, with the
 * shop's key as a Bearer token. Every answer is JSON and never cached.
 */
export const NO_STORE = { "Cache-Control": "no-store, private, max-age=0" };

export const json = (data: unknown, status = 200) => Response.json(data, { status, headers: NO_STORE });

export interface FeedContext {
  shop: string;
  admin: AdminApiContext;
  config: StorefrontConfig | null;
}

/** Runs handler for an authorized request; 401 without the shop's key, 400 for an invalid cursor or date. */
export async function feedRequest(
  request: Request,
  shopParam: string | undefined,
  handler: (context: FeedContext, url: URL) => Promise<Response>,
): Promise<Response> {
  const shop = (shopParam ?? "").toLowerCase();
  if (!isShopDomain(shop)) {
    return json({ error: "Unknown shop." }, 404);
  }
  const feed = await db.shopFeed.findUnique({ where: { shop } });
  if (!keyMatches(feed?.keyHash, request.headers.get("Authorization"))) {
    return json({ error: "Missing or wrong key." }, 401);
  }
  try {
    const { admin } = await unauthenticated.admin(shop);
    const config = await loadStorefront(admin, shop);
    return await handler({ shop, admin, config }, new URL(request.url));
  } catch (error) {
    if (error instanceof InvalidRequest) {
      return json({ error: error.message }, 400);
    }
    console.error(`IRIOS Media feed error for ${shop}: ${(error as Error).message}`);
    return json({ error: "The shop could not be read. Try again later." }, 503);
  }
}

/** Lists that depend on the sensitive categories are only given while IRIOS Media is configured. */
export const notConfigured = () => json({ error: "IRIOS Media is not set up in this shop." }, 409);
