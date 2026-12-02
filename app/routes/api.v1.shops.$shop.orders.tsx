import type { LoaderFunctionArgs } from "react-router";
import { readPosition } from "../irios/feed/cursor";
import { listOrders } from "../irios/feed/orders.server";
import { feedRequest, json, notConfigured } from "../irios/feed/request.server";

/** GET /api/v1/shops/<shop>/orders?updatedSince=&cursor=&limit= → {data, next_cursor}: paid orders, by update time. */
export const loader = ({ request, params }: LoaderFunctionArgs) =>
  feedRequest(request, params.shop, async ({ admin, config }, url) => {
    if (!config) {
      return notConfigured();
    }
    const { position, limit } = readPosition(url);
    return json(await listOrders(admin, position, limit, config.categories ?? {}));
  });
