import { useFetcher } from "react-router";
import type { action } from "../routes/app.sync-key";

interface Props {
  shop: string;
  createdAt: string | null;
  appUrl: string;
}

/**
 * The key the IRIOS Media sync service reads the shop's purchases and customers with. Shown once when created: the
 * app keeps only its hash. A new key replaces the previous one.
 */
export function SyncKey({ shop, createdAt, appUrl }: Props) {
  const fetcher = useFetcher<typeof action>();
  const key = fetcher.data?.key ?? null;
  const created = fetcher.data?.createdAt ?? createdAt;

  return (
    <s-section heading="Sync service">
      <s-stack direction="block" gap="base">
        <s-paragraph>
          IRIOS Media reads your paid orders, the customers who accepted its cookies and their consent withdrawals with
          this key, through the app. Emails and phones are hashed in the app before IRIOS Media reads them, and orders
          with products of sensitive categories are never given. Send the key and your shop address ({shop}) to IRIOS
          Media.
        </s-paragraph>
        <s-text>
          {created ? `Current key created on ${new Date(created).toLocaleString("en")}.` : "No key yet."}
        </s-text>
        {key ? (
          <s-banner tone="warning" heading="Copy the key now">
            <s-stack direction="block" gap="small-200">
              <s-paragraph>It is shown only this once. If you lose it, create a new one.</s-paragraph>
              <s-text type="strong">{key}</s-text>
              <s-text>Feed address: {`${appUrl}/api/v1/shops/${shop}/`}</s-text>
            </s-stack>
          </s-banner>
        ) : null}
        <s-button
          variant="secondary"
          {...(fetcher.state !== "idle" ? { loading: true } : {})}
          onClick={() => fetcher.submit({}, { method: "post", action: "/app/sync-key" })}
        >
          {created ? "Create a new key (the current one stops working)" : "Create the key"}
        </s-button>
      </s-stack>
    </s-section>
  );
}
