import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { authenticate } from "../shopify.server";
import { touchCustomer } from "../irios/customers.server";

/**
 * A customer's account changed (customers/update): if their latest answer is yes, the sync service reads them again
 * (new email, phone or address). Nothing of the customer is stored.
 */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { shop, payload } = await authenticate.webhook(request);
  const id = String((payload as { id?: number | string }).id ?? "");
  if (/^[1-9][0-9]*$/.test(id)) {
    await touchCustomer(db, shop, id);
  }
  return new Response();
};
