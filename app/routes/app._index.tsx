import { useEffect, useMemo, useRef, useState } from "react";
import type { ActionFunctionArgs, HeadersFunction, LoaderFunctionArgs } from "react-router";
import { useFetcher, useLoaderData } from "react-router";
import { useAppBridge } from "@shopify/app-bridge-react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import { authenticate } from "../shopify.server";
import { SensitiveCategories } from "../components/SensitiveCategories";
import { SyncKey } from "../components/SyncKey";
import db from "../db.server";
import {
  AD_UNIT_NAMES,
  CONSENT_ALWAYS,
  CONSENT_EXTERNAL,
  CONSENT_GOOGLE,
  CONSENT_SHOPIFY,
  PUSH_AFTER_PAGES,
  PUSH_AFTER_PURCHASE,
  validateSettings,
  type Settings,
  type SettingsInput,
} from "../irios/settings";
import {
  APP_VERSION,
  loadCategoryTree,
  loadSettings,
  refreshStorefront,
  saveSettings,
  treeIds,
} from "../irios/store.server";
import { ensureWebPixel } from "../irios/pixel.server";

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const { admin, session } = await authenticate.admin(request);
  const [{ settings }, tree, feed] = await Promise.all([
    loadSettings(admin),
    loadCategoryTree(admin),
    db.shopFeed.findUnique({ where: { shop: session.shop } }),
    // Opening the app brings a changed menu to the storefront at once
    refreshStorefront(admin, session.shop),
    ensureWebPixel(admin, session.shop, session.scope),
  ]);
  return {
    settings,
    tree,
    version: APP_VERSION,
    shop: session.shop,
    keyCreatedAt: feed?.keyCreatedAt?.toISOString() ?? null,
    appUrl: (process.env.SHOPIFY_APP_URL ?? "").replace(/\/+$/, ""),
  };
};

export const action = async ({ request }: ActionFunctionArgs) => {
  const { admin } = await authenticate.admin(request);
  const input = (await request.json()) as SettingsInput;
  const [{ installationId }, tree] = await Promise.all([loadSettings(admin), loadCategoryTree(admin)]);
  const { settings, errors } = validateSettings(input, treeIds(tree));
  if (errors.length > 0) {
    return { ok: false, errors, settings: null };
  }
  await saveSettings(admin, installationId, settings, tree);
  return { ok: true, errors: [] as string[], settings };
};

/** Form state: every value as text, as typed, until it is validated on save. */
interface Row {
  key: number;
  [field: string]: string | number;
}

interface FormState {
  enabled: boolean;
  domain: string;
  storeId: string;
  consentMode: string;
  sensitiveCategories: number[];
  sensitiveSearches: boolean;
  sponsoredEnabled: boolean;
  sponsoredPositions: Row[];
  sponsoredLabel: string;
  displayEnabled: boolean;
  placements: Row[];
  gridAfter: string;
  pushEnabled: boolean;
  pushAdUnit: string;
  pushAuth: string;
  pushTrigger: string;
  pushAfterPages: string;
  pushRepeatDays: string;
}

let nextKey = 1;

function toForm(settings: Settings): FormState {
  return {
    enabled: settings.enabled,
    domain: settings.domain,
    storeId: settings.storeId === null ? "" : String(settings.storeId),
    consentMode: settings.consentMode,
    sensitiveCategories: settings.sensitiveCategories,
    sensitiveSearches: settings.sensitiveSearches,
    sponsoredEnabled: settings.sponsoredEnabled,
    sponsoredPositions: settings.sponsoredPositions.map((p) => ({
      key: nextKey++,
      position: String(p.position),
      id: String(p.id),
      auth: p.auth,
    })),
    sponsoredLabel: settings.sponsoredLabel,
    displayEnabled: settings.displayEnabled,
    placements: settings.placements.map((p) => ({
      key: nextKey++,
      tag: p.tag,
      format: p.format,
      device: p.device,
      id: String(p.id),
      auth: p.auth,
      position: p.position,
    })),
    gridAfter: String(settings.gridAfter),
    pushEnabled: settings.pushEnabled,
    pushAdUnit: settings.pushAdUnit === null ? "" : String(settings.pushAdUnit),
    pushAuth: settings.pushAuth,
    pushTrigger: settings.pushTrigger,
    pushAfterPages: String(settings.pushAfterPages),
    pushRepeatDays: String(settings.pushRepeatDays),
  };
}

function toInput(form: FormState): SettingsInput {
  const strip = (rows: Row[]) =>
    rows.map((row) => Object.fromEntries(Object.entries(row).filter(([field]) => field !== "key")));
  return {
    ...form,
    enabled: String(form.enabled),
    sensitiveSearches: String(form.sensitiveSearches),
    sponsoredEnabled: String(form.sponsoredEnabled),
    displayEnabled: String(form.displayEnabled),
    pushEnabled: String(form.pushEnabled),
    sponsoredPositions: strip(form.sponsoredPositions),
    placements: strip(form.placements),
  };
}

const POSITION_LABELS: Record<string, string> = {
  "": "Manual only",
  category_before_products: "Category: top",
  category_in_grid: "Category: in grid",
  category_after_products: "Category: bottom",
  category_sidebar: "Category: sidebar",
  product_before_description: "Product: description",
  product_before_related: "Product: related",
};

/** Tag proposed for a position: the name of its IRIOS Media ad unit, with -mobile for a mobile row. */
function proposedTag(position: string, device: string): string {
  const name = AD_UNIT_NAMES[position as keyof typeof AD_UNIT_NAMES];
  return name ? name + (device === "mobile" ? "-mobile" : "") : "";
}

export default function SettingsPage() {
  const { settings, tree, version, shop, keyCreatedAt, appUrl } = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const shopify = useAppBridge();
  const [saved, setSaved] = useState(() => toForm(settings));
  const [form, setForm] = useState(saved);
  const changeRef = useRef<HTMLInputElement>(null);
  const saving = fetcher.state !== "idle";
  const errors = fetcher.data && !fetcher.data.ok ? fetcher.data.errors : [];

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  // The save bar watches native input events; React state changes reach it through this hidden input.
  const serialized = useMemo(() => JSON.stringify(toInput(form)), [form]);
  useEffect(() => {
    const input = changeRef.current;
    if (input && input.value !== serialized) {
      input.value = serialized;
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }
  }, [serialized]);

  // After a successful save, what was saved becomes the new starting point of the form (adjusted while rendering).
  const [handled, setHandled] = useState(fetcher.data);
  if (fetcher.state === "idle" && fetcher.data !== handled) {
    setHandled(fetcher.data);
    if (fetcher.data?.ok && fetcher.data.settings) {
      const next = toForm(fetcher.data.settings);
      setSaved(next);
      setForm(next);
    }
  }
  useEffect(() => {
    if (fetcher.state === "idle" && fetcher.data?.ok) {
      shopify.toast.show("Settings saved");
    }
  }, [fetcher.state, fetcher.data, shopify]);

  const updateRow = (key: "sponsoredPositions" | "placements", rowKey: number, field: string, value: string) =>
    setForm((f) => ({
      ...f,
      [key]: f[key].map((row) => {
        if (row.key !== rowKey) {
          return row;
        }
        const next = { ...row, [field]: value };
        // Choosing a position (or the device) proposes the ad unit name as tag, while the tag is empty or was proposed.
        if (key === "placements" && (field === "position" || field === "device")) {
          const before = proposedTag(String(row.position), String(row.device));
          if (row.tag === "" || row.tag === before) {
            next.tag = proposedTag(String(next.position), String(next.device));
          }
        }
        return next;
      }),
    }));

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    fetcher.submit(serialized, { method: "post", encType: "application/json" });
  };

  return (
    <form data-save-bar onSubmit={submit} onReset={() => setForm(saved)}>
      <input ref={changeRef} type="hidden" name="irios" defaultValue={serialized} />
      <s-page heading="IRIOS Media">
        {errors.length > 0 ? (
          <s-banner tone="critical" heading="The settings were not saved">
            <s-unordered-list>
              {errors.map((error) => (
                <s-list-item key={error}>{error}</s-list-item>
              ))}
            </s-unordered-list>
          </s-banner>
        ) : null}

        <s-section heading="General">
          <s-stack direction="block" gap="base">
            <s-text>Version {version}</s-text>
            <s-checkbox
              label="Enable IRIOS Media"
              details="Sends the shopper events to IRIOS Media (only with consent) and shows its ads. Without it, or without the IRIOS Media domain and the Store ID, the store stays exactly as without the integration."
              checked={form.enabled}
              onChange={(e) => set("enabled", e.currentTarget.checked)}
            />
            <s-text-field
              label="IRIOS Media domain"
              details="Given by IRIOS Media, without https://, for example shop.iriosmedia.online."
              value={form.domain}
              onInput={(e) => set("domain", e.currentTarget.value)}
            />
            <s-text-field
              label="Store ID"
              details="Given by IRIOS Media."
              value={form.storeId}
              onInput={(e) => set("storeId", e.currentTarget.value)}
            />
            <s-select
              label="Consent"
              value={form.consentMode}
              onChange={(e) => set("consentMode", e.currentTarget.value)}
            >
              <s-option value={CONSENT_SHOPIFY}>Shopify customer privacy (cookie banner) (recommended)</s-option>
              <s-option value={CONSENT_EXTERNAL}>
                External consent platform (it calls window.IriosShopify.setConsent(true | false))
              </s-option>
              <s-option value={CONSENT_GOOGLE}>Google Consent Mode v2 (set by your cookie banner)</s-option>
              <s-option value={CONSENT_ALWAYS}>Always (consent handled elsewhere)</s-option>
            </s-select>
          </s-stack>
        </s-section>

        <s-section heading="Privacy">
          <s-stack direction="block" gap="base">
            <s-heading>Sensitive categories</s-heading>
            <s-paragraph>
              Pages of these categories and of their products send no page events, and their ads are requested without
              identifiers. Orders with one of their products are not sent to IRIOS Media. Marking a category includes
              all the categories under it.
            </s-paragraph>
            <SensitiveCategories
              tree={tree}
              selected={form.sensitiveCategories}
              onChange={(ids) => set("sensitiveCategories", ids)}
            />
            <s-checkbox
              label="Treat all searches as sensitive"
              details="No search events, and search ads without identifiers. For example, for a pharmacy."
              checked={form.sensitiveSearches}
              onChange={(e) => set("sensitiveSearches", e.currentTarget.checked)}
            />
          </s-stack>
        </s-section>

        <s-section heading="Sponsored Products">
          <s-stack direction="block" gap="base">
            <s-checkbox
              label="Enable Sponsored Products"
              checked={form.sponsoredEnabled}
              onChange={(e) => set("sponsoredEnabled", e.currentTarget.checked)}
            />
            <s-heading>Search results positions</s-heading>
            <s-table>
              <s-table-header-row>
                <s-table-header>Position</s-table-header>
                <s-table-header>Ad unit ID</s-table-header>
                <s-table-header>Auth</s-table-header>
                <s-table-header />
              </s-table-header-row>
              <s-table-body>
                {form.sponsoredPositions.map((row) => (
                  <s-table-row key={row.key}>
                    {(["position", "id", "auth"] as const).map((field) => (
                      <s-table-cell key={field}>
                        <s-text-field
                          label={{ position: "Position", id: "Ad unit ID", auth: "Auth" }[field]}
                          labelAccessibilityVisibility="exclusive"
                          value={String(row[field] ?? "")}
                          onInput={(e) => updateRow("sponsoredPositions", row.key, field, e.currentTarget.value)}
                        />
                      </s-table-cell>
                    ))}
                    <s-table-cell>
                      <s-button
                        variant="tertiary"
                        icon="delete"
                        accessibilityLabel="Remove position"
                        onClick={() =>
                          set("sponsoredPositions", form.sponsoredPositions.filter((r) => r.key !== row.key))
                        }
                      />
                    </s-table-cell>
                  </s-table-row>
                ))}
              </s-table-body>
            </s-table>
            <s-button
              onClick={() =>
                set("sponsoredPositions", [
                  ...form.sponsoredPositions,
                  { key: nextKey++, position: "", id: "", auth: "" },
                ])
              }
            >
              Add position
            </s-button>
            <s-text-field
              label="Sponsored label"
              details="Text that tells an ad apart from the other results. Empty: Sponsored, in the store's language."
              value={form.sponsoredLabel}
              onInput={(e) => set("sponsoredLabel", e.currentTarget.value)}
            />
          </s-stack>
        </s-section>

        <s-section heading="Display (Image and Video)">
          <s-stack direction="block" gap="base">
            <s-checkbox
              label="Enable Display"
              checked={form.displayEnabled}
              onChange={(e) => set("displayEnabled", e.currentTarget.checked)}
            />
            <s-heading>Placements</s-heading>
            <s-paragraph>
              Each placement shows the ads of one IRIOS Media ad unit. Choose a position to place it automatically, or
              Manual only and add the IRIOS Media banner block with its tag in the theme editor.
            </s-paragraph>
            <s-table>
              <s-table-header-row>
                <s-table-header>Tag</s-table-header>
                <s-table-header>Format</s-table-header>
                <s-table-header>Device</s-table-header>
                <s-table-header>Ad unit ID</s-table-header>
                <s-table-header>Auth</s-table-header>
                <s-table-header>Position</s-table-header>
                <s-table-header />
              </s-table-header-row>
              <s-table-body>
                {form.placements.map((row) => (
                  <s-table-row key={row.key}>
                    <s-table-cell>
                      <s-text-field
                        label="Tag"
                        labelAccessibilityVisibility="exclusive"
                        value={String(row.tag)}
                        onInput={(e) => updateRow("placements", row.key, "tag", e.currentTarget.value)}
                      />
                    </s-table-cell>
                    <s-table-cell>
                      <s-select
                        label="Format"
                        labelAccessibilityVisibility="exclusive"
                        value={String(row.format || "image")}
                        onChange={(e) => updateRow("placements", row.key, "format", e.currentTarget.value)}
                      >
                        <s-option value="image">Image</s-option>
                        <s-option value="video">Video</s-option>
                      </s-select>
                    </s-table-cell>
                    <s-table-cell>
                      <s-select
                        label="Device"
                        labelAccessibilityVisibility="exclusive"
                        value={String(row.device || "all")}
                        onChange={(e) => updateRow("placements", row.key, "device", e.currentTarget.value)}
                      >
                        <s-option value="all">All</s-option>
                        <s-option value="desktop">Desktop</s-option>
                        <s-option value="mobile">Mobile</s-option>
                      </s-select>
                    </s-table-cell>
                    {(["id", "auth"] as const).map((field) => (
                      <s-table-cell key={field}>
                        <s-text-field
                          label={field === "id" ? "Ad unit ID" : "Auth"}
                          labelAccessibilityVisibility="exclusive"
                          value={String(row[field] ?? "")}
                          onInput={(e) => updateRow("placements", row.key, field, e.currentTarget.value)}
                        />
                      </s-table-cell>
                    ))}
                    <s-table-cell>
                      <s-select
                        label="Position"
                        labelAccessibilityVisibility="exclusive"
                        value={String(row.position)}
                        onChange={(e) => updateRow("placements", row.key, "position", e.currentTarget.value)}
                      >
                        {Object.entries(POSITION_LABELS).map(([value, label]) => (
                          <s-option key={value} value={value}>
                            {value === "" ? label : `${label} (${proposedTag(value, "all")})`}
                          </s-option>
                        ))}
                      </s-select>
                    </s-table-cell>
                    <s-table-cell>
                      <s-button
                        variant="tertiary"
                        icon="delete"
                        accessibilityLabel="Remove placement"
                        onClick={() => set("placements", form.placements.filter((r) => r.key !== row.key))}
                      />
                    </s-table-cell>
                  </s-table-row>
                ))}
              </s-table-body>
            </s-table>
            <s-button
              onClick={() =>
                set("placements", [
                  ...form.placements,
                  { key: nextKey++, tag: "", format: "image", device: "all", id: "", auth: "", position: "" },
                ])
              }
            >
              Add placement
            </s-button>
            <s-text-field
              label="Grid: after product"
              details="Product of the category listing after which the Category: in grid placements go."
              value={form.gridAfter}
              onInput={(e) => set("gridAfter", e.currentTarget.value)}
            />
          </s-stack>
        </s-section>

        <s-section heading="Push Notifications">
          <s-stack direction="block" gap="base">
            <s-paragraph>
              The app serves the notification script (service worker) at <code>/apps/irios/irios-sw.js</code> on your
              store&apos;s domain. IRIOS Media needs that path for your store.
            </s-paragraph>
            <s-checkbox
              label="Enable Push Notifications"
              checked={form.pushEnabled}
              onChange={(e) => set("pushEnabled", e.currentTarget.checked)}
            />
            <s-text-field
              label="Ad unit ID"
              value={form.pushAdUnit}
              onInput={(e) => set("pushAdUnit", e.currentTarget.value)}
            />
            <s-text-field
              label="Ad unit auth"
              value={form.pushAuth}
              onInput={(e) => set("pushAuth", e.currentTarget.value)}
            />
            <s-select
              label="When to ask for permission"
              value={form.pushTrigger}
              onChange={(e) => set("pushTrigger", e.currentTarget.value)}
            >
              <s-option value={PUSH_AFTER_PURCHASE}>After a purchase</s-option>
              <s-option value={PUSH_AFTER_PAGES}>After a number of pages</s-option>
            </s-select>
            {form.pushTrigger === PUSH_AFTER_PAGES ? (
              <s-text-field
                label="Number of pages"
                value={form.pushAfterPages}
                onInput={(e) => set("pushAfterPages", e.currentTarget.value)}
              />
            ) : null}
            <s-text-field
              label="Ask again after (days)"
              details="Only after a shopper says no. 0: on every visit."
              value={form.pushRepeatDays}
              onInput={(e) => set("pushRepeatDays", e.currentTarget.value)}
            />
          </s-stack>
        </s-section>

        <SyncKey shop={shop} createdAt={keyCreatedAt} appUrl={appUrl} />

        <s-button slot="primary-action" type="submit" variant="primary" {...(saving ? { loading: true } : {})}>
          Save
        </s-button>
      </s-page>
    </form>
  );
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
