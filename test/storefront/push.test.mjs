// @vitest-environment jsdom
// Push notifications: when the permission is asked (after a purchase or after N pages, not again for N days), only
// with consent, with the app's service worker under /apps/irios/, and the subscription cancelled when consent is
// withdrawn.
import { beforeEach, describe, expect, it } from "vitest";
import { openPage, tick } from "./harness.mjs";

const PUSH = { adUnit: 11, auth: "z", trigger: "after_purchase", afterPages: 2, repeatDays: 30 };
const DAY = 24 * 3600 * 1000;

let browser;

beforeEach(() => {
  browser = { registered: [], unsubscribed: 0, looked: [] };
  window.PushManager = function () {};
  window.Notification = { permission: "default" };
  Object.defineProperty(window.navigator, "serviceWorker", {
    configurable: true,
    value: {
      register: (url, options) => {
        browser.registered.push([url, options]);
        return Promise.resolve({});
      },
      getRegistration: (url) => {
        browser.looked.push(url);
        return Promise.resolve({
          pushManager: { getSubscription: () => Promise.resolve({ unsubscribe: () => ((browser.unsubscribed += 1), Promise.resolve(true)) }) },
        });
      },
    },
  });
});

const pushAuctions = (page) => page.auctions.filter((a) => a.adUnits.some((u) => u.type === "push"));
const bought = () => {
  document.cookie = "irios_purchase=1; path=/";
};

describe("Push notifications", () => {
  it("after a purchase: registers the app's service worker under /apps/irios/ and the loader subscribes", async () => {
    const page = await openPage({ store: { push: PUSH }, consent: true, before: bought });
    await tick(20);

    expect(browser.registered).toEqual([["/apps/irios/irios-sw.js", { scope: "/apps/irios/" }]]);
    expect(pushAuctions(page)).toHaveLength(1);
    expect(pushAuctions(page)[0]).toMatchObject({ adUnits: [{ id: 11, auth: "z", type: "push" }], consent: { gdpr: true } });
    // jsdom runs no inline script: the one that renders the push ad unit is in the page
    const render = [...document.querySelectorAll("script")].map((s) => s.text).filter((t) => t.includes("render("));
    expect(render).toEqual(["window.__iriosShopifyPush && window.__iriosShopifyPush.render(11);"]);
    window.__iriosShopifyPush.render(11);
    expect(page.rendered).toEqual([11]);
    expect(document.cookie).not.toContain("irios_purchase"); // shown once
    expect(window.localStorage.getItem("irios_push_asked")).toBeNull(); // invited, not answered yet
  });

  it("remembers only an answer («NO» in the invitation, or the browser's prompt)", async () => {
    window.Notification = { permission: "default", requestPermission: () => Promise.resolve("default") };
    await openPage({ store: { push: PUSH }, consent: true, before: bought });
    await tick(20);
    expect(browser.registered).toHaveLength(1);
    expect(window.localStorage.getItem("irios_push_asked")).toBeNull();

    // The IRIOS loader opens the browser's prompt (after «YES»)
    await window.Notification.requestPermission();
    expect(Number(window.localStorage.getItem("irios_push_asked"))).toBeGreaterThan(0);

    // «NO» in the IRIOS invitation
    window.localStorage.clear();
    const popup = document.createElement("div");
    popup.innerHTML = '<div class="push-notification-popup__button push-notification-popup__button_no">NO</div>';
    document.body.appendChild(popup);
    popup.firstChild.click();
    expect(Number(window.localStorage.getItem("irios_push_asked"))).toBeGreaterThan(0);
  });

  it("not without a purchase (after-purchase trigger), nor without consent, nor with push off", async () => {
    await openPage({ store: { push: PUSH }, consent: true });
    await tick(20);
    await openPage({ store: { push: PUSH }, consent: false, before: bought });
    await tick(20);
    await openPage({ store: { push: null }, consent: true, before: bought });
    await tick(20);
    expect(browser.registered).toEqual([]);
  });

  it("not on a sensitive page: it waits for the next page", async () => {
    const page = await openPage({
      store: { push: { ...PUSH, trigger: "after_pages", afterPages: 1 } },
      page: { type: "CATEGORY", shopifyType: "collection", collection: 2 },
      consent: true,
    });
    await tick(20);
    expect(browser.registered).toEqual([]);
    expect(pushAuctions(page)).toEqual([]);
    expect(window.sessionStorage.getItem("irios_push_visit")).toBeNull();
  });

  it("after N pages of the visit, once per visit", async () => {
    const store = { push: { ...PUSH, trigger: "after_pages", afterPages: 2 } };
    await openPage({ store, consent: true });
    await tick(20);
    expect(browser.registered).toEqual([]); // first page
    expect(window.sessionStorage.getItem("irios_push_pages")).toBe("1");

    // The harness opens each page as a new visit: the counters of this one are set again
    await openPage({ store, consent: true, before: () => window.sessionStorage.setItem("irios_push_pages", "1") });
    await tick(20);
    expect(browser.registered).toHaveLength(1);

    await openPage({
      store,
      consent: true,
      before: () => {
        window.sessionStorage.setItem("irios_push_pages", "2");
        window.sessionStorage.setItem("irios_push_visit", "1");
      },
    });
    await tick(20);
    expect(browser.registered).toHaveLength(1); // already asked in this visit
  });

  it("not again for repeatDays if the shopper said no; never when the browser blocks it", async () => {
    await openPage({
      store: { push: PUSH },
      consent: true,
      before: () => {
        bought();
        window.localStorage.setItem("irios_push_asked", String(Date.now() - 2 * DAY));
      },
    });
    await tick(20);
    expect(browser.registered).toEqual([]);

    window.Notification = { permission: "denied" };
    await openPage({ store: { push: PUSH }, consent: true, before: bought });
    await tick(20);
    expect(browser.registered).toEqual([]);
  });

  it("withdrawing consent cancels the push subscription of the browser", async () => {
    const { api } = await openPage({ store: { push: PUSH, consentMode: "external" } });
    api.setConsent(true);
    await tick(20);
    api.setConsent(false);
    await tick(20);
    expect(browser.looked).toEqual(["/apps/irios/irios-sw.js"]);
    expect(browser.unsubscribed).toBe(1);
  });
});
