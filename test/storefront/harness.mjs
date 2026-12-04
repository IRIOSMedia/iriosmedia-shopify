// Runs the storefront JS (storefront/src) in jsdom, on a page with the given configuration, markup, consent and
// answers of the store, and records what it sends: events, auctions, ad trackers and requests to the store.
import { afterAll, afterEach, vi } from "vitest";

export const STORE = {
  version: "0.1.0",
  jsDomain: "shop.iriosmedia.example",
  storeId: "42",
  consentMode: "shopify_privacy",
  sensitiveSearches: false,
  sponsoredLabel: "",
  sponsored: null,
  display: null,
  push: null,
  categories: {
    "1": { path: "Health", depth: 1, sensitive: true },
    "2": { path: "Health > Vitamins", depth: 2, sensitive: true },
    "10": { path: "Sports", depth: 1, sensitive: false },
    "11": { path: "Sports > Hockey", depth: 2, sensitive: false },
  },
  proxyPath: "/apps/irios",
};

// Node's own (empty) Web Storage globals hide jsdom's in some Node versions: an in-memory Storage takes their place
class MemoryStorage {
  #items = new Map();
  getItem(key) {
    return this.#items.has(key) ? this.#items.get(key) : null;
  }
  setItem(key, value) {
    this.#items.set(key, String(value));
  }
  removeItem(key) {
    this.#items.delete(key);
  }
  clear() {
    this.#items.clear();
  }
}
for (const name of ["localStorage", "sessionStorage"]) {
  if (!window[name]) {
    Object.defineProperty(window, name, { value: new MemoryStorage(), configurable: true });
  }
}

// Observers of a page (search dropdown, Display labels) must not act on the next one nor after jsdom is closed
const observers = [];
const NativeObserver = window.MutationObserver;
window.MutationObserver = class extends NativeObserver {
  constructor(callback) {
    super(callback);
    observers.push(this);
  }
};
const disconnect = () => observers.splice(0).forEach((o) => o.disconnect());
afterEach(disconnect);
afterAll(disconnect);

// Timers of a page (Google Consent Mode's watch) must not act on the next one
const intervals = [];
const nativeSetInterval = window.setInterval.bind(window);
window.setInterval = (...args) => {
  const id = nativeSetInterval(...args);
  intervals.push(id);
  return id;
};
const clearIntervals = () => intervals.splice(0).forEach((id) => window.clearInterval(id));
afterEach(clearIntervals);

export const tick = async (times = 10) => {
  for (let i = 0; i < times; i++) {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
};

const json = (body, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: () => Promise.resolve(body) });

/**
 * Opens a page. Options:
 * - store: overrides of the store configuration; page: window.iriosShopifyPage; html: the body
 * - consent: Shopify's marketing consent (true, false, or undefined for no Customer Privacy API)
 * - routes: { "/path": (body, options) => answer } for the store's endpoints (fetch)
 * - ads: (request) => responses of each auction
 * - before: runs before the script (cookies, early calls)
 */
export async function openPage(options = {}) {
  const sent = [];
  const auctions = [];
  const trackers = [];
  const requests = [];
  const rendered = [];

  document.head.innerHTML = "";
  document.body.innerHTML = options.html || "";
  document.documentElement.className = "";
  for (const cookie of document.cookie.split(";")) {
    const name = cookie.split("=")[0].trim();
    if (name) {
      document.cookie = `${name}=; Max-Age=0; path=/`;
    }
  }
  window.sessionStorage.clear();
  window.localStorage.clear();
  window.history.replaceState({}, "", options.url || "/");
  delete window.IriosShopify;
  delete window.IriosEvent;
  delete window.IriosLoader;
  delete window.IriosTracker;
  delete window.__iriosShopifyDisplay;

  window.iriosShopifyConfig = { ...STORE, ...(options.store || {}) };
  window.iriosShopifyPage = { type: "", shopifyType: "page", language: "en", currency: "EUR", customer: false, ...(options.page || {}) };
  window.iriosShopifyTexts = { sponsored: "Sponsored", adInfo: { button: "Information about this ad", reasons: {} } };
  window.Shopify =
    options.consent === undefined
      ? {}
      : { customerPrivacy: { marketingAllowed: () => window.__consent } };
  window.__consent = options.consent;

  const routes = options.routes || {};
  window.fetch = vi.fn((url, init = {}) => {
    const path = String(url).split("?")[0];
    const body = init.body ? JSON.parse(init.body) : null;
    requests.push({ path, method: init.method || "GET", body });
    const route = routes[path];
    if (route) {
      const answer = route(body, init);
      return answer && typeof answer.then === "function" ? answer : json(answer);
    }
    if (path === "/cart.js") {
      return json({ item_count: 0, items: [], attributes: {} });
    }
    return json({}, 404);
  });

  // jsdom does not load external scripts: the IRIOS tracker and loader "load" at once
  const append = document.head.appendChild.bind(document.head);
  document.head.appendChild = (node) => {
    const result = append(node);
    if (node.tagName === "SCRIPT" && /irios-tracker\.js$/.test(node.src)) {
      window.IriosEvent = function (events) {
        sent.push(...events);
      };
      setTimeout(() => node.onload && node.onload(), 0);
    }
    if (node.tagName === "SCRIPT" && /irios-loader\.js$/.test(node.src)) {
      window.IriosLoader = function (request) {
        auctions.push(request);
        const responses = options.ads ? options.ads(request) : [];
        this.getAds = (id) => Promise.resolve(responses.filter((r) => Number(r.adUnitId) === Number(id)));
        this.render = (id) => rendered.push(id);
      };
      window.IriosTracker = function (units) {
        trackers.push(...units);
      };
      setTimeout(() => node.onload && node.onload(), 0);
    }
    return result;
  };

  if (options.before) {
    options.before();
  }
  vi.resetModules();
  await import("../../storefront/src/index.mjs");
  await tick();
  return { sent, auctions, trackers, requests, rendered, api: window.IriosShopify };
}
