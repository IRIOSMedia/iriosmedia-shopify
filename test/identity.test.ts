import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { browserUid, e164, signBrowser, uids, verifyBrowser } from "../app/irios/identity";

const sha = (v: string) => createHash("sha256").update(v).digest("hex");

describe("identity", () => {
  it("hashes the trimmed, lowercased email and the phone in E.164", () => {
    expect(uids("7", "  Ana@Example.COM ", "+34600111222")).toEqual([
      { namespace: "CRM", uid: "7" },
      { namespace: "EMAIL_SHA_256", uid: sha("ana@example.com") },
      { namespace: "PHONE_SHA_256", uid: sha("+34600111222") },
    ]);
  });

  it("leaves out what is not an email or an E.164 phone", () => {
    expect(uids(null, "not an email", "600111222")).toEqual([]);
  });

  it("converts a national phone with the customer's country, and refuses what it cannot convert", () => {
    expect(e164("600 11 12 22", "es")).toBe("+34600111222");
    expect(e164("+44 20 7946 0958", "ES")).toBe("+442079460958");
    expect(e164("12", "ES")).toBeNull();
    expect(e164("", "ES")).toBeNull();
    expect(e164("600111222", null)).toBeNull();
  });

  it("reads the browser uuid of the irs1P cookie", () => {
    expect(browserUid("fc:0E2B6B3A-1C2D-4E5F-8A9B-0C1D2E3F4A5B")).toBe("0e2b6b3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b");
    expect(browserUid("0e2b6b3a-1c2d-4e5f-8a9b-0c1d2e3f4a5b")).toBeNull();
    expect(browserUid("fc:nope")).toBeNull();
    expect(browserUid(null)).toBeNull();
  });

  it("verifies only the signature of the same browser id and shop", () => {
    const signature = signBrowser("secret", "a.myshopify.com", "id-1");
    expect(verifyBrowser("secret", "a.myshopify.com", "id-1", signature)).toBe(true);
    expect(verifyBrowser("secret", "a.myshopify.com", "id-2", signature)).toBe(false);
    expect(verifyBrowser("secret", "b.myshopify.com", "id-1", signature)).toBe(false);
    expect(verifyBrowser("other", "a.myshopify.com", "id-1", signature)).toBe(false);
    expect(verifyBrowser("secret", "a.myshopify.com", "id-1", "")).toBe(false);
    expect(verifyBrowser("secret", "a.myshopify.com", "id-1", undefined)).toBe(false);
  });
});
