import { describe, expect, it } from "vitest";
import {
  DEFAULTS,
  normalizeDomain,
  readSettings,
  validatePlacements,
  validateSensitiveCategories,
  validateSettings,
  validateSponsoredPositions,
} from "../app/irios/settings";

const categories = new Set([10, 20, 30]);

describe("normalizeDomain", () => {
  it("keeps only the host name", () => {
    expect(normalizeDomain(" HTTPS://Shop.IriosMedia.online/ ")).toBe("shop.iriosmedia.online");
  });

  it("rejects what is not a host name", () => {
    expect(normalizeDomain("not a domain")).toBe("");
    expect(normalizeDomain("localhost")).toBe("");
    expect(normalizeDomain("shop.example.com/path")).toBe("");
  });
});

describe("validateSponsoredPositions", () => {
  it("sorts the positions and skips empty rows", () => {
    const result = validateSponsoredPositions([
      { position: "3", id: "7", auth: "b" },
      { position: "", id: "", auth: "" },
      { position: "1", id: "7", auth: "a" },
    ]);
    expect(result.errors).toEqual([]);
    expect(result.positions).toEqual([
      { position: 1, id: 7, auth: "a" },
      { position: 3, id: 7, auth: "b" },
    ]);
  });

  it("reports invalid, duplicate and incomplete rows", () => {
    const result = validateSponsoredPositions([
      { position: "51", id: "1", auth: "a" },
      { position: "2", id: "1", auth: "a" },
      { position: "2", id: "1", auth: "a" },
      { position: "4", id: "x", auth: "a" },
      { position: "5", id: "1", auth: "" },
    ]);
    expect(result.positions).toHaveLength(1);
    expect(result.errors).toEqual([
      'Invalid position "51": a number from 1 to 50',
      "Duplicate position 2",
      "Position 4: the numeric ad unit id or its auth is missing",
      "Position 5: the numeric ad unit id or its auth is missing",
    ]);
  });

  it("accepts the rows as JSON text", () => {
    expect(validateSponsoredPositions('[{"position":"1","id":"2","auth":"a"}]').positions).toHaveLength(1);
    expect(validateSponsoredPositions("not json").positions).toEqual([]);
  });
});

describe("validatePlacements", () => {
  it("fills the default format and device and lowercases the tag", () => {
    const result = validatePlacements([{ tag: "PLP-Top", id: "5", auth: "x", position: "category_before_products" }]);
    expect(result.errors).toEqual([]);
    expect(result.placements).toEqual([
      { tag: "plp-top", format: "image", device: "all", id: 5, auth: "x", position: "category_before_products" },
    ]);
  });

  it("reads a former home position as Manual only", () => {
    const result = validatePlacements([{ tag: "home-main", id: "5", auth: "x", position: "home_main" }]);
    expect(result.placements[0]?.position).toBe("");
  });

  it("reports every kind of invalid row", () => {
    const result = validatePlacements([
      { tag: "bad tag", id: "1", auth: "a" },
      { tag: "a", id: "1", auth: "a" },
      { tag: "a", id: "1", auth: "a" },
      { tag: "b", id: "1", auth: "a", format: "gif" },
      { tag: "c", id: "1", auth: "a", device: "tv" },
      { tag: "d", id: "", auth: "a" },
      { tag: "e", id: "1", auth: "a", position: "footer" },
      { tag: "f", id: "1", auth: "a", position: "category_sidebar", device: "mobile" },
    ]);
    expect(result.placements.map((p) => p.tag)).toEqual(["a"]);
    expect(result.errors).toEqual([
      'Invalid tag "bad tag": use lowercase letters, numbers, - or _',
      'Duplicate tag "a"',
      'Placement "b": unknown format "gif"',
      'Placement "c": unknown device "tv"',
      'Placement "d": the numeric ad unit id or its auth is missing',
      'Placement "e": unknown position "footer"',
      'Placement "f": the category sidebar is only shown on desktop, set its device to Desktop',
    ]);
  });
});

describe("validateSensitiveCategories", () => {
  it("keeps existing categories once", () => {
    expect(validateSensitiveCategories("10, 20,10", categories)).toEqual({ ids: [10, 20], errors: [] });
  });

  it("rejects categories that are not in the tree", () => {
    expect(validateSensitiveCategories(["10", "99", "x"], categories).errors).toEqual([
      'Sensitive categories: there is no category with id "99"',
      'Sensitive categories: there is no category with id "x"',
    ]);
  });
});

describe("validateSettings", () => {
  const complete = {
    enabled: "true",
    domain: "shop.iriosmedia.online",
    storeId: "42",
    consentMode: "external",
    sponsoredEnabled: "true",
    sponsoredPositions: [{ position: "1", id: "7", auth: "a" }],
    displayEnabled: "on",
    placements: [{ tag: "plp-top", id: "5", auth: "x", position: "category_before_products" }],
    pushEnabled: "true",
    pushAdUnit: "9",
    pushAuth: "p",
    pushTrigger: "after_pages",
    pushAfterPages: "3",
    pushRepeatDays: "0",
  };

  it("accepts a complete configuration", () => {
    const { settings, errors } = validateSettings(complete, categories);
    expect(errors).toEqual([]);
    expect(settings).toMatchObject({
      enabled: true,
      domain: "shop.iriosmedia.online",
      storeId: 42,
      consentMode: "external",
      sponsoredEnabled: true,
      displayEnabled: true,
      pushEnabled: true,
      pushAdUnit: 9,
      pushTrigger: "after_pages",
      pushAfterPages: 3,
      pushRepeatDays: 0,
    });
  });

  it("gives the defaults for an empty form", () => {
    const { settings, errors } = validateSettings({}, categories);
    expect(errors).toEqual([]);
    expect(settings).toEqual(DEFAULTS);
  });

  it("does not enable a section without what it needs", () => {
    const { errors } = validateSettings(
      { enabled: "true", sponsoredEnabled: "true", displayEnabled: "true", pushEnabled: "true" },
      categories,
    );
    expect(errors).toEqual([
      "To enable IRIOS Media, fill in the IRIOS Media domain and the Store ID",
      "To enable Sponsored Products, add at least one search results position",
      "To enable Display, add at least one placement",
      "To enable Push Notifications, fill in the Ad unit ID and the Ad unit auth",
    ]);
  });

  it("accepts every consent mode of the other integrations", () => {
    for (const consentMode of ["shopify_privacy", "external", "google_consent_mode", "always"]) {
      const { errors, settings } = validateSettings({ consentMode }, categories);
      expect(errors).toEqual([]);
      expect(settings.consentMode).toBe(consentMode);
    }
  });

  it("reports invalid values", () => {
    const { errors } = validateSettings(
      {
        domain: "https://",
        storeId: "abc",
        consentMode: "cookies",
        gridAfter: "0",
        pushAdUnit: "x",
        pushTrigger: "never",
        pushAfterPages: "-1",
        pushRepeatDays: "1.5",
      },
      categories,
    );
    expect(errors).toEqual([
      'IRIOS Media domain "https://" is not valid: write only the domain, for example shop.iriosmedia.online',
      "Store ID must be a positive whole number",
      'Unknown consent mode "cookies"',
      "Grid: after product must be a positive whole number",
      "Push Notifications: Ad unit ID must be a positive whole number",
      'Unknown value for When to ask for permission: "never"',
      "Number of pages must be a positive whole number",
      "Ask again after (days) must be 0 or a positive whole number",
    ]);
  });
});

describe("readSettings", () => {
  it("fills what is missing with the defaults", () => {
    expect(readSettings({ domain: "a.example.com" })).toEqual({ ...DEFAULTS, domain: "a.example.com" });
    expect(readSettings(null)).toEqual(DEFAULTS);
  });
});
