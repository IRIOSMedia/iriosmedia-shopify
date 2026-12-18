import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { authenticate } from "../shopify.server";
import { loadCustomer, rememberAnswer } from "../irios/customers.server";
import { shopFeed } from "../irios/feed/access.server";
import { sendStockNotice, stockNotice } from "../irios/feed/stock.server";
import { uids } from "../irios/identity";
import { prismaRevocations, recordRevocation } from "../irios/revocations.server";
import { loadStorefront } from "../irios/store.server";

interface OrderPayload {
  created_at?: string;
  customer?: { id?: number | string } | null;
  note_attributes?: { name?: string; value?: string }[];
  line_items?: { product_id?: number | string | null }[];
}

/**
 * An order was placed (orders/create):
 * - the stock notice with its products goes to the IRIOS Media sync service (with or without consent: it carries
 *   catalog data, not the shopper's);
 * - buying counts as the customer's answer (CON-1): the consent kept on the order by the storefront script, and none
 *   kept counts as a no. A no after a yes asks IRIOS Media to erase the customer (RET-3), as withdrawing consent on
 *   the storefront does: they were sent to IRIOS Media with their yes, for example, and now buy from another browser
 *   where they never accepted the cookies.
 * Nothing of the order is stored.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, admin, payload } = await authenticate.webhook(request);
  const order = payload as OrderPayload;

  try {
    const customerId = order.customer?.id ? String(order.customer.id) : null;
    if (customerId && /^[1-9][0-9]*$/.test(customerId)) {
      const consent = (order.note_attributes ?? []).some((a) => a.name === "_irios_consent" && a.value === "1");
      const at = order.created_at ? new Date(order.created_at) : new Date();
      const replaced = await rememberAnswer(db, shop, customerId, consent, Number.isNaN(at.getTime()) ? new Date() : at);
      if (!consent && replaced === true) {
        // Their hashed email and phone too, so IRIOS Media finds everything it holds about them; without the Admin
        // API (or if Shopify no longer has the customer), only their customer ID. No browser ID: without consent the
        // order has none
        try {
          const customer = admin ? await loadCustomer(admin, db, shop, customerId).catch(() => null) : null;
          await recordRevocation(
            prismaRevocations(db),
            shop,
            { id: customerId, uids: customer?.uids ?? uids(customerId, null, null), previousAnswer: true },
            null,
          );
        } catch (error) {
          console.error(`IRIOS Media: the consent withdrawal of an order could not be recorded: ${(error as Error).message}`);
        }
      }
    }
  } catch (error) {
    console.error(`IRIOS Media: the customer's answer of an order could not be stored: ${(error as Error).message}`);
  }

  const body = stockNotice((order.line_items ?? []).map((l) => l.product_id));
  if (body && admin) {
    try {
      const config = await loadStorefront(admin, shop);
      if (config) {
        const feed = await shopFeed(db, shop);
        await sendStockNotice(`https://${config.jsDomain}/v1/webhooks/shopify/${config.storeId}`, feed.webhookSecret, body);
      }
    } catch (error) {
      console.warn(`IRIOS Media: the stock notice could not be prepared: ${(error as Error).message}`);
    }
  }
  return new Response();
};
