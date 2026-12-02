/**
 * Pagination of the feed lists, the same as the other IRIOS Media integrations: by update time, from updatedSince,
 * and then with the opaque next_cursor of each page (the cursor wins over updatedSince).
 */
export const MAX_LIMIT = 250;
export const DEFAULT_LIMIT = 100;

export interface Position {
  /** ISO date the list starts from, or null for the beginning. */
  since: string | null;
  /** Where the previous page ended: Shopify's cursor, or the last row of the app's table. */
  after: string | null;
}

export class InvalidRequest extends Error {}

export function encodeCursor(position: Position): string {
  return Buffer.from(JSON.stringify(position)).toString("base64url");
}

export function readPosition(url: URL): { position: Position; limit: number } {
  const limitText = url.searchParams.get("limit");
  const limit = limitText && /^[1-9][0-9]*$/.test(limitText) ? Math.min(MAX_LIMIT, Number(limitText)) : DEFAULT_LIMIT;
  const cursor = url.searchParams.get("cursor");
  if (cursor) {
    try {
      const parsed = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as Position;
      if (typeof parsed === "object" && parsed !== null && "after" in parsed) {
        return { position: { since: parsed.since ?? null, after: parsed.after ?? null }, limit };
      }
    } catch {
      // falls through
    }
    throw new InvalidRequest("Invalid cursor.");
  }
  const since = url.searchParams.get("updatedSince");
  if (since) {
    const date = new Date(since);
    if (Number.isNaN(date.getTime())) {
      throw new InvalidRequest("Invalid updatedSince: use ISO 8601.");
    }
    return { position: { since: date.toISOString(), after: null }, limit };
  }
  return { position: { since: null, after: null }, limit };
}
