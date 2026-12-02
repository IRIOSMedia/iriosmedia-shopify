import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { loadStorefront } from "./store.server";
import type { StorefrontConfig } from "./storefront";

/**
 * The app's storefront endpoints (/apps/irios/<path>, through Shopify's app proxy). Shopify signs each request, adds
 * the shop and the logged-in customer (logged_in_customer_id), and strips cookies. Nothing they answer may be cached.
 */
export interface ProxyRequest {
  shop: string;
  admin: AdminApiContext;
  customerId: string | null;
  config: StorefrontConfig;
  body: Record<string, unknown>;
}

export const NO_STORE = { "Cache-Control": "no-store, private, max-age=0" };

export function answer(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: NO_STORE });
}

/** Secret of the browser id signatures: the app's own secret. */
export function signingSecret(): string {
  const secret = process.env.SHOPIFY_API_SECRET ?? "";
  if (secret === "") {
    throw new Error("SHOPIFY_API_SECRET is not set");
  }
  return secret;
}

/**
 * Checks Shopify's signature and reads the request. null when the shop has not installed the app or IRIOS Media is
 * not configured there: then the endpoint gives nothing (END-2).
 */
export async function proxyRequest(request: Request): Promise<ProxyRequest | null> {
  const { session, admin } = await authenticate.public.appProxy(request);
  if (!session || !admin) {
    return null;
  }
  const config = await loadStorefront(admin, session.shop);
  if (!config) {
    return null;
  }
  const customer = new URL(request.url).searchParams.get("logged_in_customer_id") ?? "";
  let body: Record<string, unknown> = {};
  try {
    const parsed = await request.json();
    body = parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    body = {};
  }
  return { shop: session.shop, admin, customerId: /^[1-9][0-9]*$/.test(customer) ? customer : null, config, body };
}
