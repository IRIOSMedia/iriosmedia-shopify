import type { LoaderFunctionArgs } from "react-router";
import db from "../db.server";
import { readPosition } from "../irios/feed/cursor";
import { listCustomers } from "../irios/feed/lists.server";
import { feedRequest, json, notConfigured } from "../irios/feed/request.server";

/** GET /api/v1/shops/<shop>/customers?updatedSince=&cursor=&limit= → {data, next_cursor}: customers who said yes. */
export const loader = ({ request, params }: LoaderFunctionArgs) =>
  feedRequest(request, params.shop, async ({ shop, admin, config }, url) => {
    if (!config) {
      return notConfigured();
    }
    const { position, limit } = readPosition(url);
    return json(await listCustomers(db, admin, shop, position, Math.min(limit, 250)));
  });
