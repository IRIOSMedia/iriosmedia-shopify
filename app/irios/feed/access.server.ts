import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { PrismaClient } from "@prisma/client";

/**
 * Access of the IRIOS Media sync service to a shop's feed: a key per shop, generated in the app's admin page and shown
 * once (the app keeps only its hash). The retailer gives it to IRIOS Media, as with the API key of the other
 * integrations. Also the secret that signs the stock notices, which the service reads in /sync (nobody copies it).
 */
export const KEY_PREFIX = "irs_";

const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

export const isShopDomain = (shop: string) => /^[a-z0-9][a-z0-9-]*\.myshopify\.com$/.test(shop);

/** The shop's row, created with its webhook secret the first time. */
export async function shopFeed(db: PrismaClient, shop: string) {
  return db.shopFeed.upsert({
    where: { shop },
    create: { shop, webhookSecret: randomBytes(32).toString("base64url") },
    update: {},
  });
}

/** A new key for the shop; the previous one stops working. Returned once: only its hash is kept. */
export async function newKey(db: PrismaClient, shop: string): Promise<string> {
  await shopFeed(db, shop);
  const key = KEY_PREFIX + randomBytes(32).toString("base64url");
  await db.shopFeed.update({ where: { shop }, data: { keyHash: sha256(key), keyCreatedAt: new Date() } });
  return key;
}

/** Whether the Authorization header carries the shop's key. */
export function keyMatches(keyHash: string | null | undefined, authorization: string | null): boolean {
  const match = /^Bearer\s+(\S+)$/i.exec(authorization ?? "");
  if (!keyHash || !match) {
    return false;
  }
  const given = Buffer.from(sha256(match[1]), "hex");
  const expected = Buffer.from(keyHash, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}
