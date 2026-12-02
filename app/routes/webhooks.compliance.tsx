import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server";
import db from "../db.server";

/**
 * Mandatory privacy webhooks.
 *
 * - customers/data_request: the app keeps no personal data of a customer: their Shopify id with their latest answer
 *   about consent, and the hashes of a consent withdrawal (deleted after 90 days). Nothing else to report.
 * - customers/redact: deletes the customer's answer. A withdrawal not yet read by IRIOS Media stays until it is: it is
 *   what erases the customer there.
 * - shop/redact: deletes everything the app stored for the shop.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, topic, payload } = await authenticate.webhook(request);

  if (topic === "CUSTOMERS_REDACT") {
    const id = String((payload as { customer?: { id?: number | string } }).customer?.id ?? "");
    if (id) {
      await db.customerConsent.deleteMany({ where: { shop, customerId: id } });
    }
  }
  if (topic === "SHOP_REDACT") {
    await db.$transaction([
      db.session.deleteMany({ where: { shop } }),
      db.customerConsent.deleteMany({ where: { shop } }),
      db.revocation.deleteMany({ where: { shop } }),
      db.shopFeed.deleteMany({ where: { shop } }),
    ]);
  }

  return new Response();
};
