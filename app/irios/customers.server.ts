import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { e164, uids, type Uid } from "./identity";

/**
 * A customer's latest consent answer lives in app-owned metafields of the customer ($app:irios.consent and
 * consent_at): only this app can write them, and Shopify deletes them with the customer.
 */
export const CONSENT_NAMESPACE = "$app:irios";

export interface CustomerIdentity {
  id: string;
  uids: Uid[];
  /** The last answer stored, or null if the customer never answered. */
  answer: boolean | null;
}

const gid = (id: string) => `gid://shopify/Customer/${id}`;

async function graphql<T>(admin: AdminApiContext, query: string, variables: Record<string, unknown>): Promise<T> {
  const response = await admin.graphql(query, { variables });
  const body = (await response.json()) as { data?: T; errors?: unknown };
  if (!body.data) {
    throw new Error(`Shopify Admin API error: ${JSON.stringify(body.errors ?? "no data")}`);
  }
  return body.data;
}

/** The customer's uids (hashed here: no email or phone leaves this function) and last answer; null if not found. */
export async function loadCustomer(admin: AdminApiContext, customerId: string): Promise<CustomerIdentity | null> {
  if (!/^[1-9][0-9]*$/.test(customerId)) {
    return null;
  }
  const data = await graphql<{
    shop: { billingAddress: { countryCodeV2: string | null } | null };
    customer: {
      defaultEmailAddress: { emailAddress: string | null } | null;
      defaultPhoneNumber: { phoneNumber: string | null } | null;
      defaultAddress: { phone: string | null; countryCodeV2: string | null } | null;
      consent: { jsonValue: unknown } | null;
    } | null;
  }>(
    admin,
    `#graphql
    query IriosCustomer($id: ID!) {
      shop { billingAddress { countryCodeV2 } }
      customer(id: $id) {
        defaultEmailAddress { emailAddress }
        defaultPhoneNumber { phoneNumber }
        defaultAddress { phone countryCodeV2 }
        consent: metafield(namespace: "${CONSENT_NAMESPACE}", key: "consent") { jsonValue }
      }
    }`,
    { id: gid(customerId) },
  );
  const customer = data.customer;
  if (!customer) {
    return null;
  }
  const country = customer.defaultAddress?.countryCodeV2 ?? data.shop.billingAddress?.countryCodeV2 ?? null;
  const phone = e164(customer.defaultPhoneNumber?.phoneNumber ?? customer.defaultAddress?.phone ?? null, country);
  const answer = customer.consent?.jsonValue;
  return {
    id: customerId,
    uids: uids(customerId, customer.defaultEmailAddress?.emailAddress ?? null, phone),
    answer: typeof answer === "boolean" ? answer : null,
  };
}

/** Stores the customer's latest answer, with when it changed. */
export async function rememberAnswer(admin: AdminApiContext, customerId: string, consent: boolean, at = new Date()) {
  const data = await graphql<{ metafieldsSet: { userErrors: { message: string }[] } }>(
    admin,
    `#graphql
    mutation IriosRememberConsent($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) { userErrors { message } }
    }`,
    {
      metafields: [
        { ownerId: gid(customerId), namespace: CONSENT_NAMESPACE, key: "consent", type: "boolean", value: String(consent) },
        { ownerId: gid(customerId), namespace: CONSENT_NAMESPACE, key: "consent_at", type: "date_time", value: at.toISOString() },
      ],
    },
  );
  if (data.metafieldsSet.userErrors.length > 0) {
    throw new Error(`Could not store the consent answer: ${data.metafieldsSet.userErrors.map((e) => e.message).join("; ")}`);
  }
}
