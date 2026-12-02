import type { PrismaClient } from "@prisma/client";
import type { AdminApiContext } from "@shopify/shopify-app-react-router/server";

/**
 * The Storefront API token of the sync service, created once per shop. Its access is the app's unauthenticated
 * scopes: published products and their stock, nothing else. So the service reads the catalog without any access to
 * orders or customers (DAT-3).
 */
export async function storefrontToken(db: PrismaClient, admin: AdminApiContext, shop: string): Promise<string | null> {
  const feed = await db.shopFeed.findUnique({ where: { shop } });
  if (feed?.storefrontToken) {
    return feed.storefrontToken;
  }
  const response = await admin.graphql(
    `#graphql
    mutation IriosStorefrontToken($input: StorefrontAccessTokenInput!) {
      storefrontAccessTokenCreate(input: $input) {
        storefrontAccessToken { accessToken }
        userErrors { message }
      }
    }`,
    { variables: { input: { title: "IRIOS Media sync service" } } },
  );
  const body = (await response.json()) as {
    data?: { storefrontAccessTokenCreate: { storefrontAccessToken: { accessToken: string } | null; userErrors: { message: string }[] } };
  };
  const token = body.data?.storefrontAccessTokenCreate.storefrontAccessToken?.accessToken ?? null;
  if (!token) {
    console.error(`IRIOS Media: the Storefront API token could not be created for ${shop}: ${JSON.stringify(body.data?.storefrontAccessTokenCreate.userErrors ?? body)}`);
    return null;
  }
  await db.shopFeed.update({ where: { shop }, data: { storefrontToken: token } });
  return token;
}
