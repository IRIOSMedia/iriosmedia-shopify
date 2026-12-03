import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { browserUid, e164, uids as hashUids } from "../identity";
import type { StorefrontCategory } from "../storefront";
import { orderAmounts, type LineAmounts, type OrderAmounts } from "./amounts";
import { encodeCursor, type Position } from "./cursor";

/**
 * Paid orders for the IRIOS Media sync service (GET /api/v1/shops/<shop>/orders), with the same fields as the other
 * integrations. Only with consent: the hashed identifiers, the IRIOS browser id and the billing country, region and
 * postcode. Never an order with a product of a sensitive category (SEN-3).
 */

/** Orders per page: each one brings its lines, so pages are smaller than the other lists. */
export const MAX_ORDERS = 50;

export interface FeedUids {
  crm?: string;
  email_sha256?: string;
  phone_sha256?: string;
  browser_id?: string;
}

export interface FeedOrder extends OrderAmounts {
  id: string;
  number: string;
  created_at: string;
  updated_at: string;
  state: string;
  consent: boolean;
  customer_id: string | null;
  uids: FeedUids | null;
  address: { country: string | null; region: string | null; postcode: string | null } | null;
  currency: string;
  payment_method: string | null;
  shipping_method: string | null;
  /** Whether the shop keeps prices with tax: the lines' price follows the catalog's, as shoppers see it. */
  taxes_included: boolean;
  items: (LineAmounts & { product_id: string; parent_id: string | null; sku: string; quantity: number })[];
}

const amount = (set: { shopMoney: { amount: string } } | null | undefined) => Number(set?.shopMoney.amount ?? 0);
const numeric = (gid: string | null | undefined) => (gid ? gid.slice(gid.lastIndexOf("/") + 1) : null);

interface MoneySet {
  shopMoney: { amount: string; currencyCode?: string };
}

export interface OrderNode {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  cancelledAt: string | null;
  displayFinancialStatus: string | null;
  taxesIncluded: boolean;
  email: string | null;
  phone: string | null;
  customer: { id: string } | null;
  customAttributes: { key: string; value: string | null }[];
  billingAddress: { countryCodeV2: string | null; provinceCode: string | null; zip: string | null; phone: string | null } | null;
  totalPriceSet: MoneySet;
  totalTaxSet: MoneySet | null;
  originalTotalDutiesSet: MoneySet | null;
  originalTotalAdditionalFeesSet: MoneySet | null;
  totalTipReceivedSet: MoneySet | null;
  paymentGatewayNames: string[];
  shippingLines: { nodes: { title: string | null; discountedPriceSet: MoneySet; taxLines: { priceSet: MoneySet }[] }[] };
  lineItems: {
    nodes: {
      quantity: number;
      sku: string | null;
      variant: { id: string; product: { id: string } | null } | null;
      originalUnitPriceSet: MoneySet;
      discountAllocations: { allocatedAmountSet: MoneySet }[];
      taxLines: { rate: number | null; priceSet: MoneySet }[];
    }[];
  };
}

export const ORDER_FIELDS = `#graphql
  fragment IriosOrder on Order {
    id name createdAt updatedAt cancelledAt displayFinancialStatus taxesIncluded
    email phone
    customer { id }
    customAttributes { key value }
    billingAddress { countryCodeV2 provinceCode zip phone }
    totalPriceSet { shopMoney { amount currencyCode } }
    totalTaxSet { shopMoney { amount } }
    originalTotalDutiesSet { shopMoney { amount } }
    originalTotalAdditionalFeesSet { shopMoney { amount } }
    totalTipReceivedSet { shopMoney { amount } }
    paymentGatewayNames
    shippingLines(first: 5) {
      nodes { title discountedPriceSet { shopMoney { amount } } taxLines { priceSet { shopMoney { amount } } } }
    }
    lineItems(first: 100) {
      nodes {
        quantity sku
        variant { id product { id } }
        originalUnitPriceSet { shopMoney { amount } }
        discountAllocations { allocatedAmountSet { shopMoney { amount } } }
        taxLines { rate priceSet { shopMoney { amount } } }
      }
    }
  }
`;

/** Paid (or partly refunded) and not cancelled: the orders IRIOS Media counts as purchases (COM-1). */
export const PAID = ["PAID", "PARTIALLY_REFUNDED"];

export function isPaid(order: OrderNode): boolean {
  return !order.cancelledAt && PAID.includes(order.displayFinancialStatus ?? "");
}

export function attribute(order: OrderNode, key: string): string | null {
  return order.customAttributes.find((a) => a.key === key)?.value ?? null;
}

/** The answer the shopper had when buying: the cart attribute the storefront script keeps (no attribute: no). */
export function orderConsent(order: OrderNode): boolean {
  return attribute(order, "_irios_consent") === "1";
}

/**
 * Whether the order has a product of a sensitive category. A line whose product cannot be checked (deleted, or not
 * found) counts as sensitive. collectionsOf: product id → its collection ids.
 */
export function isSensitive(
  order: OrderNode,
  collectionsOf: Map<string, number[]>,
  categories: Record<string, StorefrontCategory>,
): boolean {
  if (!Object.values(categories).some((c) => c.sensitive)) {
    return false;
  }
  return order.lineItems.nodes.some((line) => {
    const product = numeric(line.variant?.product?.id);
    const collections = product ? collectionsOf.get(product) : undefined;
    return !collections || collections.some((c) => categories[String(c)]?.sensitive === true);
  });
}

export function toFeedOrder(order: OrderNode, shopCountry: string | null): FeedOrder {
  const consent = orderConsent(order);
  const billing = order.billingAddress;
  const shipping = order.shippingLines.nodes;
  const lines = order.lineItems.nodes.filter((l) => l.quantity > 0);
  const amounts = orderAmounts({
    taxesIncluded: order.taxesIncluded,
    total: amount(order.totalPriceSet),
    tax: amount(order.totalTaxSet),
    duties: amount(order.originalTotalDutiesSet) + amount(order.originalTotalAdditionalFeesSet),
    tips: amount(order.totalTipReceivedSet),
    shipping: shipping.reduce((sum, s) => sum + amount(s.discountedPriceSet), 0),
    shippingTax: shipping.reduce((sum, s) => sum + s.taxLines.reduce((t, l) => t + amount(l.priceSet), 0), 0),
    lines: lines.map((l) => ({
      quantity: l.quantity,
      unitPrice: amount(l.originalUnitPriceSet),
      discount: l.discountAllocations.reduce((sum, d) => sum + amount(d.allocatedAmountSet), 0),
      tax: l.taxLines.reduce((sum, t) => sum + amount(t.priceSet), 0),
      rate: l.taxLines.length > 0 && l.taxLines.every((t) => typeof t.rate === "number")
        ? l.taxLines.reduce((sum, t) => sum + (t.rate as number), 0)
        : null,
    })),
  });
  let uids: FeedUids | null = null;
  if (consent) {
    const customerId = numeric(order.customer?.id);
    const phone = e164(billing?.phone ?? order.phone, billing?.countryCodeV2 ?? shopCountry);
    uids = {};
    for (const uid of hashUids(customerId, order.email, phone)) {
      const key = { CRM: "crm", EMAIL_SHA_256: "email_sha256", PHONE_SHA_256: "phone_sha256" }[uid.namespace] as keyof FeedUids;
      uids[key] = uid.uid;
    }
    const browser = browserUid(attribute(order, "_irios_uid"));
    if (browser) {
      uids.browser_id = browser;
    }
  }
  return {
    id: numeric(order.id) ?? "",
    number: order.name,
    created_at: order.createdAt,
    updated_at: order.updatedAt,
    state: (order.displayFinancialStatus ?? "").toLowerCase(),
    consent,
    customer_id: consent ? numeric(order.customer?.id) : null,
    uids,
    address: consent && billing ? { country: billing.countryCodeV2, region: billing.provinceCode, postcode: billing.zip } : null,
    currency: order.totalPriceSet.shopMoney.currencyCode ?? "",
    ...amounts.order,
    payment_method: order.paymentGatewayNames.filter(Boolean).join(", ") || null,
    shipping_method: shipping.map((s) => s.title).filter(Boolean).join(", ") || null,
    taxes_included: order.taxesIncluded,
    items: lines.map((l, i) => ({
      product_id: numeric(l.variant?.id) ?? "",
      parent_id: numeric(l.variant?.product?.id),
      sku: l.sku ?? "",
      quantity: l.quantity,
      ...amounts.lines[i],
    })),
  };
}

async function graphql<T>(admin: AdminApiContext, query: string, variables: Record<string, unknown>): Promise<T> {
  const response = await admin.graphql(query, { variables });
  const body = (await response.json()) as { data?: T; errors?: unknown };
  if (!body.data) {
    throw new Error(`Shopify Admin API error: ${JSON.stringify(body.errors ?? "no data")}`);
  }
  return body.data;
}

/** Collections of these products (only asked when the shop has sensitive categories). */
async function productCollections(admin: AdminApiContext, orders: OrderNode[]): Promise<Map<string, number[]>> {
  const ids = [...new Set(orders.flatMap((o) => o.lineItems.nodes.map((l) => l.variant?.product?.id).filter(Boolean)))] as string[];
  const result = new Map<string, number[]>();
  for (let i = 0; i < ids.length; i += 50) {
    const data = await graphql<{ nodes: ({ id: string; collections: { nodes: { id: string }[] } } | null)[] }>(
      admin,
      `#graphql
      query IriosProductCollections($ids: [ID!]!) {
        nodes(ids: $ids) { ... on Product { id collections(first: 100) { nodes { id } } } }
      }`,
      { ids: ids.slice(i, i + 50) },
    );
    for (const node of data.nodes) {
      if (node?.id) {
        result.set(numeric(node.id)!, node.collections.nodes.map((c) => Number(numeric(c.id))));
      }
    }
  }
  return result;
}

async function shopCountry(admin: AdminApiContext): Promise<string | null> {
  const data = await graphql<{ shop: { billingAddress: { countryCodeV2: string | null } | null } }>(
    admin,
    `#graphql
    query IriosShopCountry { shop { billingAddress { countryCodeV2 } } }`,
    {},
  );
  return data.shop.billingAddress?.countryCodeV2 ?? null;
}

/** The orders the feed may give out of these: paid, and without sensitive products. */
async function publishable(
  admin: AdminApiContext,
  orders: OrderNode[],
  categories: Record<string, StorefrontCategory>,
): Promise<FeedOrder[]> {
  const paid = orders.filter(isPaid);
  const anySensitive = Object.values(categories).some((c) => c.sensitive);
  const collections = anySensitive ? await productCollections(admin, paid) : new Map<string, number[]>();
  const country = paid.length > 0 ? await shopCountry(admin) : null;
  return paid.filter((o) => !isSensitive(o, collections, categories)).map((o) => toFeedOrder(o, country));
}

export async function listOrders(
  admin: AdminApiContext,
  position: Position,
  limit: number,
  categories: Record<string, StorefrontCategory>,
): Promise<{ data: FeedOrder[]; next_cursor: string | null }> {
  const filters = [`financial_status:paid OR financial_status:partially_refunded`, "-status:cancelled"];
  if (position.since) {
    filters.unshift(`updated_at:>='${position.since}'`);
  }
  const data = await graphql<{ orders: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: OrderNode[] } }>(
    admin,
    `#graphql
    ${ORDER_FIELDS}
    query IriosOrders($first: Int!, $after: String, $query: String) {
      orders(first: $first, after: $after, query: $query, sortKey: UPDATED_AT) {
        pageInfo { hasNextPage endCursor }
        nodes { ...IriosOrder }
      }
    }`,
    { first: Math.min(limit, MAX_ORDERS), after: position.after, query: filters.join(" AND ") },
  );
  const page = data.orders;
  return {
    data: await publishable(admin, page.nodes, categories),
    next_cursor: page.pageInfo.hasNextPage && page.pageInfo.endCursor ? encodeCursor({ since: position.since, after: page.pageInfo.endCursor }) : null,
  };
}

/** One order; null if it is not paid, has a sensitive product or does not exist. */
export async function getOrder(
  admin: AdminApiContext,
  id: string,
  categories: Record<string, StorefrontCategory>,
): Promise<FeedOrder | null> {
  if (!/^[1-9][0-9]*$/.test(id)) {
    return null;
  }
  const data = await graphql<{ order: OrderNode | null }>(
    admin,
    `#graphql
    ${ORDER_FIELDS}
    query IriosOrder($id: ID!) { order(id: $id) { ...IriosOrder } }`,
    { id: `gid://shopify/Order/${id}` },
  );
  if (!data.order) {
    return null;
  }
  const [order] = await publishable(admin, [data.order], categories);
  return order ?? null;
}
