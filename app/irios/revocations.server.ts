import type { PrismaClient } from "@prisma/client";
import type { Uid } from "./identity";

/** Days a revocation is kept after the storefront last sent it: the sync service reads it long before. */
export const RETENTION_DAYS = 90;

export interface RevocationRow {
  id: number;
}

/** What recording a revocation needs from the database (Prisma's Revocation model, or a fake in the tests). */
export interface RevocationStore {
  findLatest(shop: string, customerId: string | null, browserId: string | null): Promise<RevocationRow | null>;
  touch(id: number, at: Date): Promise<void>;
  create(row: {
    shop: string;
    customerId: string | null;
    crm: string | null;
    emailSha256: string | null;
    phoneSha256: string | null;
    browserId: string | null;
  }): Promise<void>;
  purge(before: Date): Promise<number>;
}

const uidOf = (uids: Uid[], namespace: Uid["namespace"]) => uids.find((u) => u.namespace === namespace)?.uid ?? null;

/**
 * Records a consent withdrawal for the sync service. customerId: a logged-in customer (with their uids);
 * browserId: the IRIOS browser id, already verified. previousAnswer: the customer's last answer before this one.
 *
 * A withdrawal sent again (the shopper left the page before the cookie was cleared, or said no again) is recorded
 * once: its row only starts its 90 days again. A customer who said yes again and withdraws again gets a new one.
 *
 * @returns whether a new revocation was recorded
 */
export async function recordRevocation(
  store: RevocationStore,
  shop: string,
  customer: { id: string; uids: Uid[]; previousAnswer: boolean | null } | null,
  browserId: string | null,
  now: Date = new Date(),
): Promise<boolean> {
  if (customer === null && browserId === null) {
    return false; // nobody to erase
  }
  // A new consent gives a new browser id (the old cookie is cleared) and makes the customer's answer "yes" again
  const repeated = customer === null || customer.previousAnswer === false;
  if (repeated) {
    const existing = await store.findLatest(shop, customer?.id ?? null, browserId);
    if (existing) {
      await store.touch(existing.id, now);
      return false;
    }
  }
  const uids = customer?.uids ?? [];
  await store.create({
    shop,
    customerId: customer?.id ?? null,
    crm: uidOf(uids, "CRM"),
    emailSha256: uidOf(uids, "EMAIL_SHA_256"),
    phoneSha256: uidOf(uids, "PHONE_SHA_256"),
    browserId,
  });
  return true;
}

/** Deletes the revocations the storefront has not sent for RETENTION_DAYS. */
export function purgeRevocations(store: RevocationStore, now: Date = new Date()): Promise<number> {
  return store.purge(new Date(now.getTime() - RETENTION_DAYS * 86_400_000));
}

/** The revocation store on the app's database. */
export function prismaRevocations(db: PrismaClient): RevocationStore {
  return {
    findLatest: (shop, customerId, browserId) =>
      db.revocation.findFirst({ where: { shop, customerId, browserId }, orderBy: { id: "desc" }, select: { id: true } }),
    touch: async (id, at) => {
      await db.revocation.update({ where: { id }, data: { lastRequestedAt: at } });
    },
    create: async (row) => {
      await db.revocation.create({ data: row });
    },
    purge: async (before) => (await db.revocation.deleteMany({ where: { lastRequestedAt: { lt: before } } })).count,
  };
}
