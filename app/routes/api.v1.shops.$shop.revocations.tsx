import type { LoaderFunctionArgs } from "react-router";
import db from "../db.server";
import { readPosition } from "../irios/feed/cursor";
import { listRevocations } from "../irios/feed/lists.server";
import { feedRequest, json } from "../irios/feed/request.server";

/**
 * GET /api/v1/shops/<shop>/revocations?updatedSince=&cursor=&limit= → {data, next_cursor}: consent withdrawals, oldest
 * first. Given also while IRIOS Media is disabled: what was withdrawn must still be erased.
 */
export const loader = ({ request, params }: LoaderFunctionArgs) =>
  feedRequest(request, params.shop, async ({ shop }, url) => {
    const { position, limit } = readPosition(url);
    return json(await listRevocations(db, shop, position, limit));
  });
