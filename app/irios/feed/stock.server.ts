import { createHmac } from "node:crypto";

/**
 * Stock notice (DAT-7): when an order is placed, the IRIOS Media sync service is told which products it took stock
 * from, so a product that runs out stops being advertised within seconds instead of at the next periodic read. Only
 * product ids, never data of the order. Signed with the shop's secret (X-Irios-Signature: HMAC-SHA256 of the body,
 * base64), which the service reads in /sync. At most 2 seconds: if it fails, the periodic read still catches it.
 */
export const TIMEOUT_MS = 2000;
export const MAX_PRODUCTS = 100;

export function stockNotice(productIds: unknown[]): string | null {
  const ids = [...new Set(productIds.map((id) => String(id)).filter((id) => /^[1-9][0-9]*$/.test(id)))].slice(0, MAX_PRODUCTS);
  return ids.length > 0 ? JSON.stringify({ product_ids: ids }) : null;
}

export function sign(secret: string, body: string): string {
  return createHmac("sha256", secret).update(body, "utf8").digest("base64");
}

export async function sendStockNotice(url: string, secret: string, body: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  try {
    const response = await fetcher(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Irios-Signature": sign(secret, body) },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      console.warn(`IRIOS Media: the stock notice was answered with ${response.status}`);
    }
    return response.ok;
  } catch (error) {
    console.warn(`IRIOS Media: the stock notice could not be sent: ${(error as Error).message}`);
    return false;
  }
}
