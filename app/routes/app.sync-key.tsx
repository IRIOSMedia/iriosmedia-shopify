import type { ActionFunctionArgs } from "react-router";
import db from "../db.server";
import { authenticate } from "../shopify.server";
import { newKey } from "../irios/feed/access.server";

/** POST /app/sync-key → {key, createdAt}: a new key of the sync service for this shop, shown once. */
export const action = async ({ request }: ActionFunctionArgs) => {
  const { session } = await authenticate.admin(request);
  const key = await newKey(db, session.shop);
  return { key, createdAt: new Date().toISOString() };
};
