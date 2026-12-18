// @vitest-environment jsdom
// "Google Consent Mode v2" mode: the store's cookie banner sets Google Consent Mode, and the storefront reads its
// consent commands from window.dataLayer. Yes = ad_storage granted, neither ad_user_data nor ad_personalization denied.
// Only an "update" (the shopper's answer) can withdraw a stored answer.
import { describe, expect, it } from "vitest";
import { openPage, tick } from "./harness.mjs";

const category = { type: "CATEGORY", shopifyType: "collection", collection: 11 };
const store = { consentMode: "google_consent_mode" };

/** gtag() as Google's snippet defines it: pushes its arguments object to dataLayer */
function gtag(...args) {
  window.dataLayer = window.dataLayer || [];
  (function () {
    window.dataLayer.push(arguments);
  }).apply(null, args);
}

const waitForWatch = async () => {
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await tick();
};

describe("Google Consent Mode v2", () => {
  it("no consent command: no consent", async () => {
    delete window.dataLayer;
    const { sent } = await openPage({ store, page: category });
    expect(sent).toEqual([]);
    expect(document.cookie).not.toContain("irios_consent");
  });

  it("the shopper's update granting is stored and the page events are sent", async () => {
    delete window.dataLayer;
    const { sent } = await openPage({ store, page: category, before: () => gtag("consent", "default", { ad_storage: "denied" }) });
    expect(sent).toEqual([]);

    gtag("consent", "update", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" });
    await waitForWatch();

    expect(document.cookie).toContain("irios_consent=1");
    expect(sent.map((e) => e.id)).toEqual(["page-view", "category-view"]);
  });

  it("ad_user_data denied is a no", async () => {
    delete window.dataLayer;
    const { sent } = await openPage({
      store,
      page: category,
      before: () => gtag("consent", "update", { ad_storage: "granted", ad_user_data: "denied" }),
    });
    expect(document.cookie).toContain("irios_consent=0");
    expect(sent).toEqual([]);
  });

  it("a default that denies, set again on every page, is not a withdrawal of a stored yes", async () => {
    delete window.dataLayer;
    const { sent, requests } = await openPage({
      store,
      page: category,
      before: () => {
        document.cookie = "irios_consent=1; path=/";
        gtag("consent", "default", { ad_storage: "denied" });
      },
    });
    expect(document.cookie).toContain("irios_consent=1");
    expect(sent).toHaveLength(2);
    expect(requests.filter((r) => r.path === "/apps/irios/revocations")).toEqual([]);
  });

  it("an update denying after a yes withdraws", async () => {
    delete window.dataLayer;
    const { requests } = await openPage({
      store,
      page: category,
      before: () => (document.cookie = "irios_consent=1; path=/"),
    });
    document.cookie = "irs1P=fc:3f2b1c9e-8a7d-4e6f-9b0a-1c2d3e4f5a6b; path=/";

    gtag("consent", "update", { ad_storage: "denied" });
    await waitForWatch();

    expect(document.cookie).toContain("irios_consent=0");
    expect(requests.filter((r) => r.path === "/apps/irios/revocations")).toHaveLength(1);
    expect(document.cookie).not.toContain("irs1P");
  });

  it("an answer another tab stored is never overwritten with this page's older one: this page follows it", async () => {
    delete window.dataLayer;
    const { sent, requests, api } = await openPage({
      store,
      page: category,
      before: () => gtag("consent", "update", { ad_storage: "granted", ad_user_data: "granted", ad_personalization: "granted" }),
    });
    expect(document.cookie).toContain("irios_consent=1");
    expect(sent).toHaveLength(2);

    // Another tab of the same browser: the shopper rejected there (the cookie is shared)
    document.cookie = "irios_consent=0; path=/";
    await waitForWatch();
    await waitForWatch();

    expect(document.cookie).toContain("irios_consent=0");
    expect(api._internal.state.consent).toBe(false);
    const revocations = requests.filter((r) => r.path === "/apps/irios/revocations").length;
    expect(revocations).toBeLessThanOrEqual(1);

    await waitForWatch();
    expect(document.cookie).toContain("irios_consent=0");
    expect(requests.filter((r) => r.path === "/apps/irios/revocations")).toHaveLength(revocations);
    expect(sent).toHaveLength(2);
  });

  it("a yes another tab stored starts this page too", async () => {
    delete window.dataLayer;
    const { sent, api } = await openPage({ store, page: category, before: () => gtag("consent", "default", { ad_storage: "denied" }) });
    expect(sent).toEqual([]);

    document.cookie = "irios_consent=1; path=/";
    await waitForWatch();

    expect(api._internal.state.consent).toBe(true);
    expect(sent.map((e) => e.id)).toEqual(["page-view", "category-view"]);
  });

  it("a default that grants is a yes when there is no answer yet; a regional deny wins", async () => {
    delete window.dataLayer;
    await openPage({ store, page: category, before: () => gtag("consent", "default", { ad_storage: "granted" }) });
    expect(document.cookie).toContain("irios_consent=1");

    delete window.dataLayer;
    await openPage({
      store,
      page: category,
      before: () => {
        gtag("consent", "default", { ad_storage: "denied", region: ["ES"] });
        gtag("consent", "default", { ad_storage: "granted" });
      },
    });
    expect(document.cookie).not.toContain("irios_consent=1");
  });

  it("setConsent does nothing in this mode", async () => {
    delete window.dataLayer;
    const { api } = await openPage({ store, page: category });
    api.setConsent(true);
    expect(document.cookie).not.toContain("irios_consent");
  });
});
