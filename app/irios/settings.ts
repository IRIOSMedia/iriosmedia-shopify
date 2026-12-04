/**
 * The IRIOS Media settings of a shop: their defaults, the validation that runs before saving, and the configuration
 * the storefront receives.
 *
 * Every rule here is shared with the other IRIOS Media integrations (WooCommerce, Magento, Salesforce B2C Commerce):
 * same names, same values, same limits.
 */

export const CONSENT_SHOPIFY = "shopify_privacy";
export const CONSENT_EXTERNAL = "external";
export const CONSENT_GOOGLE = "google_consent_mode";
export const CONSENT_ALWAYS = "always";
export const CONSENT_MODES = [CONSENT_SHOPIFY, CONSENT_EXTERNAL, CONSENT_GOOGLE, CONSENT_ALWAYS] as const;
export type ConsentMode = (typeof CONSENT_MODES)[number];

export const POSITION_NONE = "";
export const POSITIONS = [
  POSITION_NONE,
  "category_before_products",
  "category_in_grid",
  "category_after_products",
  "category_sidebar",
  "product_before_description",
  "product_before_related",
] as const;
export type Position = (typeof POSITIONS)[number];

/** Name of the IRIOS Media ad unit of each position (the common catalog of positions). */
export const AD_UNIT_NAMES: Record<Exclude<Position, "">, string> = {
  category_before_products: "plp-top",
  category_in_grid: "plp-in-grid",
  category_after_products: "plp-bottom",
  category_sidebar: "plp-sidebar",
  product_before_description: "pdp-main",
  product_before_related: "pdp-secondary",
};

/** Positions of placements saved before the home page lost its automatic positions: read as "Manual only". */
const FORMER_HOME_POSITIONS = ["home_main", "home_secondary"];

export const FORMATS = { image: "banner", video: "video" } as const;
export type Format = keyof typeof FORMATS;

export const DEVICES = ["all", "desktop", "mobile"] as const;
export type Device = (typeof DEVICES)[number];

export const PUSH_AFTER_PURCHASE = "after_purchase";
export const PUSH_AFTER_PAGES = "after_pages";
export const PUSH_TRIGGERS = [PUSH_AFTER_PURCHASE, PUSH_AFTER_PAGES] as const;
export type PushTrigger = (typeof PUSH_TRIGGERS)[number];

export const MAX_SPONSORED_POSITIONS = 50;

export interface SponsoredPosition {
  position: number;
  id: number;
  auth: string;
}

export interface Placement {
  tag: string;
  format: Format;
  device: Device;
  id: number;
  auth: string;
  position: Position;
}

export interface Settings {
  enabled: boolean;
  domain: string;
  storeId: number | null;
  consentMode: ConsentMode;
  /** Numeric ids of the collections marked as sensitive (their descendants in the menu are sensitive too). */
  sensitiveCategories: number[];
  sensitiveSearches: boolean;
  sponsoredEnabled: boolean;
  sponsoredPositions: SponsoredPosition[];
  /** Empty: "Sponsored" in the store's language. */
  sponsoredLabel: string;
  displayEnabled: boolean;
  placements: Placement[];
  gridAfter: number;
  pushEnabled: boolean;
  pushAdUnit: number | null;
  pushAuth: string;
  pushTrigger: PushTrigger;
  pushAfterPages: number;
  pushRepeatDays: number;
}

export const DEFAULTS: Settings = {
  enabled: false,
  domain: "",
  storeId: null,
  consentMode: CONSENT_SHOPIFY,
  sensitiveCategories: [],
  sensitiveSearches: false,
  sponsoredEnabled: false,
  sponsoredPositions: [],
  sponsoredLabel: "",
  displayEnabled: false,
  placements: [],
  gridAfter: 6,
  pushEnabled: false,
  pushAdUnit: null,
  pushAuth: "",
  pushTrigger: PUSH_AFTER_PURCHASE,
  pushAfterPages: 2,
  pushRepeatDays: 30,
};

/** What the admin form sends: every value as text, as typed. */
export interface SettingsInput {
  enabled?: unknown;
  domain?: unknown;
  storeId?: unknown;
  consentMode?: unknown;
  sensitiveCategories?: unknown;
  sensitiveSearches?: unknown;
  sponsoredEnabled?: unknown;
  sponsoredPositions?: unknown;
  sponsoredLabel?: unknown;
  displayEnabled?: unknown;
  placements?: unknown;
  gridAfter?: unknown;
  pushEnabled?: unknown;
  pushAdUnit?: unknown;
  pushAuth?: unknown;
  pushTrigger?: unknown;
  pushAfterPages?: unknown;
  pushRepeatDays?: unknown;
}

export interface ValidationResult {
  settings: Settings;
  /** What to fix, in English. With any error nothing is saved. */
  errors: string[];
}

const text = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";

const flag = (value: unknown): boolean =>
  value === true || value === "true" || value === "on" || value === "1";

export const isPositiveInt = (value: string): boolean => /^[1-9][0-9]*$/.test(value);

/** Domain without scheme or path: `example.iriosmedia.online`. Returns "" if it is not a valid host name. */
export function normalizeDomain(value: string): string {
  const domain = value.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");
  return /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/.test(domain) ? domain : "";
}

const rows = (value: unknown): Record<string, unknown>[] => {
  if (typeof value === "string") {
    try {
      return rows(JSON.parse(value));
    } catch {
      return [];
    }
  }
  return Array.isArray(value)
    ? value.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null)
    : [];
};

/** Search results positions: 1 to 50, each once, with a numeric ad unit id and its auth. Sorted by position. */
export function validateSponsoredPositions(value: unknown): { positions: SponsoredPosition[]; errors: string[] } {
  const positions = new Map<number, SponsoredPosition>();
  const errors: string[] = [];
  for (const row of rows(value)) {
    const position = text(row.position);
    const id = text(row.id);
    const auth = text(row.auth);
    if (position === "" && id === "" && auth === "") {
      continue;
    }
    if (!isPositiveInt(position) || Number(position) > MAX_SPONSORED_POSITIONS) {
      errors.push(`Invalid position "${position}": a number from 1 to ${MAX_SPONSORED_POSITIONS}`);
      continue;
    }
    if (positions.has(Number(position))) {
      errors.push(`Duplicate position ${Number(position)}`);
      continue;
    }
    if (!isPositiveInt(id) || auth === "") {
      errors.push(`Position ${Number(position)}: the numeric ad unit id or its auth is missing`);
      continue;
    }
    positions.set(Number(position), { position: Number(position), id: Number(id), auth });
  }
  return {
    positions: [...positions.values()].sort((a, b) => a.position - b.position),
    errors,
  };
}

/** Display placements: unique tag, known format, device and position, and the ad unit with its auth. */
export function validatePlacements(value: unknown): { placements: Placement[]; errors: string[] } {
  const placements = new Map<string, Placement>();
  const errors: string[] = [];
  for (const row of rows(value)) {
    const tag = text(row.tag).toLowerCase();
    const id = text(row.id);
    const auth = text(row.auth);
    let position = text(row.position);
    position = FORMER_HOME_POSITIONS.includes(position) ? POSITION_NONE : position;
    const format = text(row.format) || "image";
    const device = text(row.device) || "all";
    if (tag === "" && id === "" && auth === "") {
      continue;
    }
    if (!/^[a-z0-9_-]{1,40}$/.test(tag)) {
      errors.push(`Invalid tag "${tag}": use lowercase letters, numbers, - or _`);
      continue;
    }
    if (placements.has(tag)) {
      errors.push(`Duplicate tag "${tag}"`);
      continue;
    }
    if (!(format in FORMATS)) {
      errors.push(`Placement "${tag}": unknown format "${format}"`);
      continue;
    }
    if (!(DEVICES as readonly string[]).includes(device)) {
      errors.push(`Placement "${tag}": unknown device "${device}"`);
      continue;
    }
    if (!isPositiveInt(id) || auth === "") {
      errors.push(`Placement "${tag}": the numeric ad unit id or its auth is missing`);
      continue;
    }
    if (!(POSITIONS as readonly string[]).includes(position)) {
      errors.push(`Placement "${tag}": unknown position "${position}"`);
      continue;
    }
    if (position === "category_sidebar" && device !== "desktop") {
      errors.push(`Placement "${tag}": the category sidebar is only shown on desktop, set its device to Desktop`);
      continue;
    }
    placements.set(tag, {
      tag,
      format: format as Format,
      device: device as Device,
      id: Number(id),
      auth,
      position: position as Position,
    });
  }
  return { placements: [...placements.values()], errors };
}

/**
 * Sensitive categories: numeric ids of collections that exist in the store's category tree ($existing). Accepts an
 * array or a comma-separated list.
 */
export function validateSensitiveCategories(
  value: unknown,
  existing: ReadonlySet<number>,
): { ids: number[]; errors: string[] } {
  const values = Array.isArray(value) ? value : text(value).split(",");
  const ids = new Set<number>();
  const errors: string[] = [];
  for (const raw of values) {
    const id = text(raw);
    if (id === "") {
      continue;
    }
    if (!isPositiveInt(id) || !existing.has(Number(id))) {
      errors.push(`Sensitive categories: there is no category with id "${id}"`);
      continue;
    }
    ids.add(Number(id));
  }
  return { ids: [...ids], errors };
}

/**
 * Validates everything the admin form sends. $categories: ids of the collections in the store's category tree.
 * A section cannot be enabled without what it needs.
 */
export function validateSettings(input: SettingsInput, categories: ReadonlySet<number>): ValidationResult {
  const errors: string[] = [];

  const domainText = text(input.domain);
  const domain = normalizeDomain(domainText);
  if (domainText !== "" && domain === "") {
    errors.push(`IRIOS Media domain "${domainText}" is not valid: write only the domain, for example shop.iriosmedia.online`);
  }

  const storeText = text(input.storeId);
  if (storeText !== "" && !isPositiveInt(storeText)) {
    errors.push("Store ID must be a positive whole number");
  }
  const storeId = isPositiveInt(storeText) ? Number(storeText) : null;

  const consentText = text(input.consentMode) || CONSENT_SHOPIFY;
  if (!(CONSENT_MODES as readonly string[]).includes(consentText)) {
    errors.push(`Unknown consent mode "${consentText}"`);
  }
  const consentMode = (CONSENT_MODES as readonly string[]).includes(consentText)
    ? (consentText as ConsentMode)
    : CONSENT_SHOPIFY;

  const enabled = flag(input.enabled);
  if (enabled && (domain === "" || storeId === null)) {
    errors.push("To enable IRIOS Media, fill in the IRIOS Media domain and the Store ID");
  }

  const sensitive = validateSensitiveCategories(input.sensitiveCategories, categories);
  errors.push(...sensitive.errors);

  const sponsored = validateSponsoredPositions(input.sponsoredPositions);
  errors.push(...sponsored.errors);
  const sponsoredEnabled = flag(input.sponsoredEnabled);
  if (sponsoredEnabled && sponsored.positions.length === 0) {
    errors.push("To enable Sponsored Products, add at least one search results position");
  }

  const display = validatePlacements(input.placements);
  errors.push(...display.errors);
  const displayEnabled = flag(input.displayEnabled);
  if (displayEnabled && display.placements.length === 0) {
    errors.push("To enable Display, add at least one placement");
  }

  const gridText = text(input.gridAfter) || String(DEFAULTS.gridAfter);
  if (!isPositiveInt(gridText)) {
    errors.push("Grid: after product must be a positive whole number");
  }

  const pushEnabled = flag(input.pushEnabled);
  const pushAdUnitText = text(input.pushAdUnit);
  const pushAuth = text(input.pushAuth);
  if (pushAdUnitText !== "" && !isPositiveInt(pushAdUnitText)) {
    errors.push("Push Notifications: Ad unit ID must be a positive whole number");
  }
  if (pushEnabled && (!isPositiveInt(pushAdUnitText) || pushAuth === "")) {
    errors.push("To enable Push Notifications, fill in the Ad unit ID and the Ad unit auth");
  }
  const triggerText = text(input.pushTrigger) || PUSH_AFTER_PURCHASE;
  if (!(PUSH_TRIGGERS as readonly string[]).includes(triggerText)) {
    errors.push(`Unknown value for When to ask for permission: "${triggerText}"`);
  }
  const pagesText = text(input.pushAfterPages) || String(DEFAULTS.pushAfterPages);
  if (!isPositiveInt(pagesText)) {
    errors.push("Number of pages must be a positive whole number");
  }
  const repeatText = text(input.pushRepeatDays) || String(DEFAULTS.pushRepeatDays);
  if (!/^(0|[1-9][0-9]*)$/.test(repeatText)) {
    errors.push("Ask again after (days) must be 0 or a positive whole number");
  }

  return {
    errors,
    settings: {
      enabled,
      domain,
      storeId,
      consentMode,
      sensitiveCategories: sensitive.ids,
      sensitiveSearches: flag(input.sensitiveSearches),
      sponsoredEnabled,
      sponsoredPositions: sponsored.positions,
      sponsoredLabel: text(input.sponsoredLabel),
      displayEnabled,
      placements: display.placements,
      gridAfter: isPositiveInt(gridText) ? Number(gridText) : DEFAULTS.gridAfter,
      pushEnabled,
      pushAdUnit: isPositiveInt(pushAdUnitText) ? Number(pushAdUnitText) : null,
      pushAuth,
      pushTrigger: (PUSH_TRIGGERS as readonly string[]).includes(triggerText)
        ? (triggerText as PushTrigger)
        : PUSH_AFTER_PURCHASE,
      pushAfterPages: isPositiveInt(pagesText) ? Number(pagesText) : DEFAULTS.pushAfterPages,
      pushRepeatDays: /^(0|[1-9][0-9]*)$/.test(repeatText) ? Number(repeatText) : DEFAULTS.pushRepeatDays,
    },
  };
}

/** Saved settings read back: anything missing or unreadable takes its default. */
export function readSettings(value: unknown): Settings {
  if (typeof value !== "object" || value === null) {
    return { ...DEFAULTS };
  }
  return { ...DEFAULTS, ...(value as Partial<Settings>) };
}
