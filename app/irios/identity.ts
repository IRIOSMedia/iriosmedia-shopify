import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";

/**
 * IRIOS Media uids of a customer: CRM (the Shopify customer id), EMAIL_SHA_256 (SHA-256 of the trimmed, lowercased
 * email) and PHONE_SHA_256 (SHA-256 of the phone in E.164). The same rules as every other IRIOS Media integration, so
 * the same person gives the same hashes in every store.
 */
export interface Uid {
  namespace: "CRM" | "EMAIL_SHA_256" | "PHONE_SHA_256";
  uid: string;
}

const sha256 = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");

/** Phone in E.164 (the customer's country, else the store's); null if it cannot be converted safely. */
export function e164(phone: string | null | undefined, country: string | null | undefined): string | null {
  const value = (phone ?? "").trim();
  if (value === "") {
    return null;
  }
  const region = country && /^[A-Za-z]{2}$/.test(country) ? (country.toUpperCase() as CountryCode) : undefined;
  const number = parsePhoneNumberFromString(value, region);
  return number && number.isValid() ? number.number : null;
}

/** The email is only hashed when it looks like one (it has an "@"): anything else would match no shopper. */
export function uids(customerId: string | null, email: string | null | undefined, phoneE164: string | null): Uid[] {
  const result: Uid[] = [];
  if (customerId) {
    result.push({ namespace: "CRM", uid: customerId });
  }
  const normalized = (email ?? "").trim().toLowerCase();
  if (normalized.includes("@")) {
    result.push({ namespace: "EMAIL_SHA_256", uid: sha256(normalized) });
  }
  if (phoneE164 && /^\+[1-9][0-9]{7,14}$/.test(phoneE164)) {
    result.push({ namespace: "PHONE_SHA_256", uid: sha256(phoneE164) });
  }
  return result;
}

const BROWSER_PREFIX = "fc:";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Browser uuid from the irs1P cookie ("fc:<uuid>"), lowercased and without the prefix; null if it is not one. */
export function browserUid(cookie: unknown): string | null {
  if (typeof cookie !== "string" || !cookie.startsWith(BROWSER_PREFIX)) {
    return null;
  }
  const uuid = cookie.slice(BROWSER_PREFIX.length);
  return UUID.test(uuid) ? uuid.toLowerCase() : null;
}

/**
 * Signature of a browser id for a shop. The app gives it to the browser while it has consent; a withdrawal is only
 * recorded with it, so nobody can ask to erase another browser (the app's storefront endpoints get no cookies).
 */
export function signBrowser(secret: string, shop: string, browserId: string): string {
  return createHmac("sha256", secret).update(`${shop}\n${browserId}`).digest("base64url");
}

export function verifyBrowser(secret: string, shop: string, browserId: string, signature: unknown): boolean {
  if (typeof signature !== "string" || signature === "") {
    return false;
  }
  const expected = Buffer.from(signBrowser(secret, shop, browserId));
  const given = Buffer.from(signature);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
