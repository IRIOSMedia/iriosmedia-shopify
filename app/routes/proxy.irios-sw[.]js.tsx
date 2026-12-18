import type { LoaderFunctionArgs } from "react-router";
import source from "../irios/irios-sw.js?raw";
import { proxyRequest } from "../irios/proxy.server";

/**
 * GET /apps/irios/irios-sw.js → the IRIOS Media push service worker (app/irios/irios-sw.js), with the store's name for
 * notifications without a title. Its scope is /apps/irios/ (Shopify strips Service-Worker-Allowed from app proxy
 * answers): it does not control the store's pages, and it does not need to. 404 when push notifications are off.
 * The browser checks it for updates: not cached for long.
 */
export const loader = async ({ request }: LoaderFunctionArgs) => {
  const proxy = await proxyRequest(request);
  if (!proxy || !proxy.config.push) {
    return new Response("", { status: 404, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
  }
  let title = "";
  try {
    const response = await proxy.admin.graphql(`#graphql
      query IriosShopName { shop { name } }`);
    const body = (await response.json()) as { data?: { shop?: { name?: string } } };
    title = body.data?.shop?.name ?? "";
  } catch (error) {
    console.error(`IRIOS Media: the shop name could not be read for the service worker: ${(error as Error).message}`);
  }
  // Escaped for a <script>-safe literal, as the other integrations do (JSON_HEX_TAG)
  const defaults = JSON.stringify({ title }).replace(/</g, "\\u003c").replace(/>/g, "\\u003e");
  return new Response(`self.IRIOS_DEFAULTS = ${defaults};\n${source}`, {
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, max-age=0",
      "X-Content-Type-Options": "nosniff",
    },
  });
};
