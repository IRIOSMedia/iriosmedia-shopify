import type { PrismaClient } from "@prisma/client";
import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { loadProfiles } from "../customers.server";
import type { Uid } from "../identity";
import { purgeRevocations, prismaRevocations } from "../revocations.server";
import { encodeCursor, InvalidRequest, type Position } from "./cursor";
import type { FeedUids } from "./orders.server";

const KEYS: Record<Uid["namespace"], keyof FeedUids> = { CRM: "crm", EMAIL_SHA_256: "email_sha256", PHONE_SHA_256: "phone_sha256" };

export function keyed(uids: Uid[]): FeedUids {
  const result: FeedUids = {};
  for (const uid of uids) {
    result[KEYS[uid.namespace]] = uid.uid;
  }
  return result;
}

/** "after" of the app's own tables: the date and id of the last row read. */
function rowAfter(position: Position): { at: Date; id: string } | null {
  if (!position.after) {
    return null;
  }
  const [at, id] = position.after.split("|");
  const date = new Date(at);
  if (!id || Number.isNaN(date.getTime())) {
    throw new InvalidRequest("Invalid cursor.");
  }
  return { at: date, id };
}

/**
 * Customers whose latest answer is yes, with or without orders, changed since a date: the moment the answer turned
 * yes counts as a change, and so does an edit of their account (customers/update webhook).
 */
export async function listCustomers(
  db: PrismaClient,
  admin: AdminApiContext,
  shop: string,
  position: Position,
  limit: number,
) {
  const after = rowAfter(position);
  const since = position.since ? new Date(position.since) : null;
  const rows = await db.customerConsent.findMany({
    where: {
      shop,
      consent: true,
      ...(after
        ? { OR: [{ changedAt: { gt: after.at } }, { changedAt: after.at, customerId: { gt: after.id } }] }
        : since
          ? { changedAt: { gte: since } }
          : {}),
    },
    orderBy: [{ changedAt: "asc" }, { customerId: "asc" }],
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const profiles = new Map((await loadProfiles(admin, page.map((r) => r.customerId))).map((p) => [p.id, p]));
  const last = page[page.length - 1];
  return {
    data: page
      .filter((row) => profiles.has(row.customerId))
      .map((row) => {
        const profile = profiles.get(row.customerId)!;
        return {
          id: row.customerId,
          created_at: profile.createdAt,
          updated_at: row.changedAt.toISOString(),
          uids: keyed(profile.uids),
          address: profile.address,
        };
      }),
    next_cursor:
      rows.length > limit && last
        ? encodeCursor({ since: position.since, after: `${last.changedAt.toISOString()}|${last.customerId}` })
        : null,
  };
}

/** Consent withdrawals, oldest first: {id, revoked_at, uids: {crm, email_sha256, phone_sha256, browser_id}}. */
export async function listRevocations(db: PrismaClient, shop: string, position: Position, limit: number) {
  // The table is a mailbox: what was not sent again for 90 days goes (the service read it long before)
  await purgeRevocations(prismaRevocations(db));
  const after = rowAfter(position);
  const since = position.since ? new Date(position.since) : null;
  const rows = await db.revocation.findMany({
    where: {
      shop,
      ...(after
        ? { OR: [{ createdAt: { gt: after.at } }, { createdAt: after.at, id: { gt: Number(after.id) } }] }
        : since
          ? { createdAt: { gte: since } }
          : {}),
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: limit + 1,
  });
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return {
    data: page.map((row) => {
      const uids: FeedUids = {};
      if (row.crm) uids.crm = row.crm;
      if (row.emailSha256) uids.email_sha256 = row.emailSha256;
      if (row.phoneSha256) uids.phone_sha256 = row.phoneSha256;
      if (row.browserId) uids.browser_id = row.browserId;
      return { id: String(row.id), revoked_at: row.createdAt.toISOString(), uids };
    }),
    next_cursor:
      rows.length > limit && last ? encodeCursor({ since: position.since, after: `${last.createdAt.toISOString()}|${last.id}` }) : null,
  };
}
