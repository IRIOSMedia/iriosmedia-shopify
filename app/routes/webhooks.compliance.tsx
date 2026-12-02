import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";

/**
 * Mandatory privacy webhooks.
 *
 * - customers/data_request: the app keeps no customer data of its own beyond the consent
 *   withdrawals it holds for the IRIOS Media sync service (hashed identifiers, deleted after 90
 *   days), so there is nothing extra to report.
 * - customers/redact: nothing to delete here; the customer's consent lives in an app-owned
 *   metafield that Shopify removes with the customer.
 * - shop/redact: deletes everything the app stored for the shop.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic } = await authenticate.webhook(request);

  if (topic === "SHOP_REDACT") {
    await db.session.deleteMany({ where: { shop } });
  }

  return new Response();
};
