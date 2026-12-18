import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";

/**
 * The app's web pixel (extensions/irios-pixel) only runs in a shop once the app has created it there: it notes in the
 * browser that an order was placed, for the push notifications invitation "after a purchase". Created the first time
 * the merchant opens the app after approving the write_pixels scope; afterwards Shopify answers TAKEN, which is fine.
 * Checked once per shop and process.
 */
const done = new Set<string>();

export async function ensureWebPixel(admin: AdminApiContext, shop: string, scopes: string | undefined): Promise<void> {
  if (done.has(shop)) {
    return;
  }
  // A shop that has not approved the new scopes yet: Shopify asks the merchant when they open the app
  if (!(scopes ?? "").split(",").includes("write_pixels")) {
    return;
  }
  try {
    const response = await admin.graphql(
      `#graphql
      mutation IriosPixel($settings: JSON!) {
        webPixelCreate(webPixel: { settings: $settings }) {
          userErrors { code message }
          webPixel { id }
        }
      }`,
      { variables: { settings: JSON.stringify({ shop }) } },
    );
    const body = (await response.json()) as {
      data?: { webPixelCreate?: { userErrors: { code: string | null; message: string }[]; webPixel: { id: string } | null } };
    };
    const result = body.data?.webPixelCreate;
    const errors = (result?.userErrors ?? []).filter((e) => e.code !== "TAKEN");
    if (!result || errors.length > 0) {
      console.error(`IRIOS Media: the web pixel could not be created for ${shop}: ${JSON.stringify(errors)}`);
      return;
    }
    if (result.webPixel) {
      console.info(`IRIOS Media web pixel created for ${shop}`);
    }
    done.add(shop);
  } catch (error) {
    console.error(`IRIOS Media: the web pixel could not be created for ${shop}: ${(error as Error).message}`);
  }
}

/** For the tests. */
export function forgetWebPixels(): void {
  done.clear();
}
