import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import type { PrismaClient } from "@prisma/client";
import { e164, uids, type Uid } from "./identity";

/**
 * Customers as IRIOS Media sees them: their uids (hashed here, so no email or phone leaves the app) and their latest
 * answer about consent, kept in the app's own table (CustomerConsent) with the Shopify customer id only.
 */
export interface CustomerIdentity {
  id: string;
  uids: Uid[];
  /** The last answer stored, or null if the customer never answered. */
  answer: boolean | null;
}

export interface CustomerProfile {
  id: string;
  uids: Uid[];
  createdAt: string | null;
  address: { country: string | null; region: string | null; postcode: string | null } | null;
}

export const customerGid = (id: string) => `gid://shopify/Customer/${id}`;
export const numericId = (gid: string) => gid.slice(gid.lastIndexOf("/") + 1);

async function graphql<T>(admin: AdminApiContext, query: string, variables: Record<string, unknown>): Promise<T> {
  const response = await admin.graphql(query, { variables });
  const body = (await response.json()) as { data?: T; errors?: unknown };
  if (!body.data) {
    throw new Error(`Shopify Admin API error: ${JSON.stringify(body.errors ?? "no data")}`);
  }
  return body.data;
}

const CUSTOMER_FIELDS = `
  id
  createdAt
  defaultEmailAddress { emailAddress }
  defaultPhoneNumber { phoneNumber }
  defaultAddress { phone countryCodeV2 provinceCode zip }
`;

interface CustomerNode {
  id: string;
  createdAt: string | null;
  defaultEmailAddress: { emailAddress: string | null } | null;
  defaultPhoneNumber: { phoneNumber: string | null } | null;
  defaultAddress: { phone: string | null; countryCodeV2: string | null; provinceCode: string | null; zip: string | null } | null;
}

/** uids and traits of a customer: phone in E.164 with the country of their address, else the shop's. */
export function profileOf(node: CustomerNode, shopCountry: string | null): CustomerProfile {
  const id = numericId(node.id);
  const address = node.defaultAddress;
  const phone = e164(node.defaultPhoneNumber?.phoneNumber ?? address?.phone ?? null, address?.countryCodeV2 ?? shopCountry);
  return {
    id,
    uids: uids(id, node.defaultEmailAddress?.emailAddress ?? null, phone),
    createdAt: node.createdAt,
    address: address
      ? { country: address.countryCodeV2 ?? null, region: address.provinceCode ?? null, postcode: address.zip ?? null }
      : null,
  };
}

/** Profiles of these customers (at most 250 at a time); a customer Shopify no longer has is left out. */
export async function loadProfiles(admin: AdminApiContext, ids: string[]): Promise<CustomerProfile[]> {
  if (ids.length === 0) {
    return [];
  }
  const data = await graphql<{
    shop: { billingAddress: { countryCodeV2: string | null } | null };
    nodes: (CustomerNode | null)[];
  }>(
    admin,
    `#graphql
    query IriosCustomers($ids: [ID!]!) {
      shop { billingAddress { countryCodeV2 } }
      nodes(ids: $ids) { ... on Customer { ${CUSTOMER_FIELDS} } }
    }`,
    { ids: ids.map(customerGid) },
  );
  const country = data.shop.billingAddress?.countryCodeV2 ?? null;
  return data.nodes.filter((n): n is CustomerNode => !!n && !!n.id).map((n) => profileOf(n, country));
}

/** The customer's uids and last answer; null if Shopify does not have them. */
export async function loadCustomer(
  admin: AdminApiContext,
  db: PrismaClient,
  shop: string,
  customerId: string,
): Promise<CustomerIdentity | null> {
  if (!/^[1-9][0-9]*$/.test(customerId)) {
    return null;
  }
  const [profile] = await loadProfiles(admin, [customerId]);
  if (!profile) {
    return null;
  }
  return { id: customerId, uids: profile.uids, answer: await answerOf(db, shop, customerId) };
}

export async function answerOf(db: PrismaClient, shop: string, customerId: string): Promise<boolean | null> {
  const row = await db.customerConsent.findUnique({ where: { shop_customerId: { shop, customerId } } });
  return row ? row.consent : null;
}

/**
 * Stores the customer's latest answer. at: when they gave it (an order's answer counts only if it is newer than the
 * one stored). A change moves changedAt, so the sync service reads the customer again.
 *
 * @returns the answer it replaced (null: none) when the stored answer changed; undefined when it did not
 */
export async function rememberAnswer(
  db: PrismaClient,
  shop: string,
  customerId: string,
  consent: boolean,
  at = new Date(),
): Promise<boolean | null | undefined> {
  const current = await db.customerConsent.findUnique({ where: { shop_customerId: { shop, customerId } } });
  if (current && current.answeredAt > at) {
    return undefined;
  }
  if (current && current.consent === consent) {
    await db.customerConsent.update({ where: { shop_customerId: { shop, customerId } }, data: { answeredAt: at } });
    return undefined;
  }
  await db.customerConsent.upsert({
    where: { shop_customerId: { shop, customerId } },
    create: { shop, customerId, consent, answeredAt: at, changedAt: new Date() },
    update: { consent, answeredAt: at, changedAt: new Date() },
  });
  return current ? current.consent : null;
}

/** The customer's account changed: a customer who said yes is read again by the sync service. */
export async function touchCustomer(db: PrismaClient, shop: string, customerId: string) {
  await db.customerConsent.updateMany({ where: { shop, customerId, consent: true }, data: { changedAt: new Date() } });
}
