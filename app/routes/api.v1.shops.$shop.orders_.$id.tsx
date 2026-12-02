import type { LoaderFunctionArgs } from "react-router";
import { getOrder } from "../irios/feed/orders.server";
import { feedRequest, json, notConfigured } from "../irios/feed/request.server";

/** GET /api/v1/shops/<shop>/orders/<id> → {data}: one paid order (404 if it has a sensitive product). */
export const loader = ({ request, params }: LoaderFunctionArgs) =>
  feedRequest(request, params.shop, async ({ admin, config }) => {
    if (!config) {
      return notConfigured();
    }
    const order = await getOrder(admin, params.id ?? "", config.categories ?? {});
    return order ? json({ data: order }) : json({ error: "Order not found." }, 404);
  });
