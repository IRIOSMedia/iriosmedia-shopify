/*
 * IRIOS Media for Shopify — the storefront JS.
 *
 * DO NOT EDIT: built from storefront/src (npm run build:storefront). Each part is a module of its own in that
 * folder: config, consent, context, scripts, session, events, cart, sensitive, revoke, search-ads, live-search, ad-info
 * and display.
 */
"use strict";
(function() {
  // storefront/src/config.mjs
  var SESSION_KEY = "irios_session_id";
  var DEDUP_MS = 2e3;
  var CONSENT_COOKIE = "irios_consent";
  var LANGUAGE_FORMAT = /^[a-z]{2,3}(-[A-Z]{2,3})?$/;
  function normalizeLanguage(value) {
    if (typeof value !== "string") {
      return null;
    }
    var parts = value.trim().split(/[-_]/);
    var language = parts[0].toLowerCase();
    var tag = parts.length > 1 ? language + "-" + parts[1].toUpperCase() : language;
    if (LANGUAGE_FORMAT.test(tag)) {
      return tag;
    }
    return LANGUAGE_FORMAT.test(language) ? language : null;
  }
  function categoryOf(categories, id) {
    return id !== null && id !== void 0 ? categories[String(id)] || null : null;
  }
  function productCategory(categories, collections) {
    var best = null;
    var bestId = 0;
    (collections || []).forEach(function(id) {
      var category = categoryOf(categories, id);
      if (category && (!best || category.depth > best.depth || category.depth === best.depth && Number(id) < bestId)) {
        best = category;
        bestId = Number(id);
      }
    });
    return best;
  }
  function defaultVariant(product) {
    var variants = product.variants || [];
    var selected = variants.filter(function(v) {
      return v.id === product.selectedVariant;
    })[0];
    if (selected && selected.available) {
      return selected;
    }
    return variants.filter(function(v) {
      return v.available;
    })[0] || selected || variants[0] || null;
  }
  function fromCents(cents) {
    return typeof cents === "number" && isFinite(cents) ? Math.round(cents) / 100 : void 0;
  }
  function buildConfig(store2, page, texts) {
    if (!store2 || !store2.jsDomain || !store2.storeId) {
      return null;
    }
    page = page || {};
    texts = texts || {};
    var categories = store2.categories || {};
    var proxy = store2.proxyPath || "/apps/irios";
    var pageType = page.type || "";
    var category = null;
    var product = page.product || null;
    var sensitivePage2 = false;
    var events = [];
    if (pageType === "CATEGORY") {
      category = categoryOf(categories, page.collection);
      if (!category) {
        pageType = "MERCHANDISING";
      } else {
        sensitivePage2 = category.sensitive;
        events.push({ id: "category-view", value: category.path });
      }
    }
    if (pageType === "PRODUCT_DETAIL" && product) {
      category = productCategory(categories, product.collections);
      sensitivePage2 = (product.collections || []).some(function(id) {
        var c = categoryOf(categories, id);
        return !!(c && c.sensitive);
      });
      var variant = defaultVariant(product);
      if (variant) {
        events.push({ id: "product-view", products: [{ id: String(variant.id), price: fromCents(variant.price), quantity: 1 }] });
      }
    }
    var searchQuery = "";
    if (pageType === "SEARCH") {
      searchQuery = String(page.search || "").trim().slice(0, 255);
      if (searchQuery) {
        events.push({ id: "search", value: searchQuery });
      }
    }
    var context = { pageType: pageType };
    if (pageType === "CATEGORY" || pageType === "PRODUCT_DETAIL") {
      context = category ? { pageType: pageType, category: category.path.split(" > ") } : { pageType: "" };
    } else if (pageType === "SEARCH") {
      context = searchQuery ? { pageType: pageType, searchQuery: searchQuery } : { pageType: "" };
    }
    var label = store2.sponsoredLabel || texts.sponsored || "Sponsored";
    var display = store2.display || null;
    return {
      version: store2.version || "",
      jsDomain: store2.jsDomain,
      storeId: String(store2.storeId),
      consentMode: store2.consentMode || "shopify_privacy",
      language: normalizeLanguage(page.language),
      currency: page.currency || "",
      loggedIn: page.customer === true,
      page: context,
      shopifyType: page.shopifyType || "",
      events: events,
      variants: product ? (product.variants || []).map(function(v) {
        return { id: v.id, price: fromCents(v.price), available: !!v.available, sensitive: sensitivePage2 };
      }) : [],
      sensitive: { page: sensitivePage2, searches: !!store2.sensitiveSearches, any: hasSensitive(categories) },
      sponsored: store2.sponsored && store2.sponsored.length ? { units: store2.sponsored, label: label, liveSearch: liveSearchUnits(store2.sponsored) } : null,
      sponsoredLabel: label,
      display: display ? display.placements.map(function(p) {
        return { tag: p.tag, id: p.adUnit, auth: p.auth, type: p.type, device: p.device, position: p.position };
      }) : [],
      displayInGridAfter: display ? display.gridAfter : 6,
      push: store2.push || null,
      urls: {
        context: proxy + "/context",
        revoke: proxy + "/revocations",
        sensitive: proxy + "/sensitive",
        serviceWorker: proxy + "/irios-sw.js",
        serviceWorkerScope: proxy + "/"
      },
      selectors: page.selectors || {},
      adInfo: texts.adInfo || {}
    };
  }
  function liveSearchUnits(units) {
    var best = null;
    var lowest = Infinity;
    (units || []).forEach(function(u) {
      (u.positions || []).forEach(function(p) {
        if (p < lowest) {
          lowest = p;
          best = u;
        }
      });
    });
    return best ? [{ adUnit: best.adUnit, auth: best.auth, positions: [1] }] : null;
  }
  function hasSensitive(categories) {
    return Object.keys(categories).some(function(id) {
      return categories[id] && categories[id].sensitive;
    });
  }
  var cfg = buildConfig(window.iriosShopifyConfig, window.iriosShopifyPage, window.iriosShopifyTexts);
  function shouldRun() {
    return !!cfg && (!window.IriosShopify || window.IriosShopify._queued === true);
  }
  function selector(name, fallback) {
    var given = cfg && cfg.selectors && cfg.selectors[name];
    return typeof given === "string" && given.trim() ? given : fallback;
  }
  function auctionLanguage() {
    return cfg ? cfg.language : null;
  }
  var api = null;
  function setApi(value) {
    api = value;
  }
  function current() {
    return window.IriosShopify === api;
  }
  var state = { consent: false, uids: [], ready: false, trackerReady: false, queue: [], recent: {}, lastVariant: null, pageEventsSent: false };
  var readyCallbacks = [];

  // storefront/src/sensitive.mjs
  function sensitivePage() {
    return !!(cfg.sensitive && cfg.sensitive.page);
  }
  function sensitiveSearches() {
    return !!(cfg.sensitive && cfg.sensitive.searches);
  }
  function sensitiveAds(pageType) {
    return sensitivePage() || sensitiveSearches() && (pageType === "SEARCH" || pageType === "SEARCH_BAR");
  }
  function sensitiveIds() {
    var ids = {};
    (Array.isArray(cfg.variants) ? cfg.variants : []).forEach(function(v) {
      if (v && v.sensitive) {
        ids[String(v.id)] = true;
      }
    });
    return ids;
  }
  function allowedEvent(event) {
    if (sensitivePage() || event.id === "search" && sensitiveSearches()) {
      return null;
    }
    return withoutProducts(event, sensitiveIds());
  }
  function withoutProducts(event, ids) {
    if (!Array.isArray(event.products)) {
      return event;
    }
    var products = event.products.filter(function(p) {
      return !(p && ids[String(p.id)]);
    });
    if (!products.length) {
      return null;
    }
    return products.length === event.products.length ? event : Object.assign({}, event, { products: products });
  }

  // storefront/src/session.mjs
  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function(c) {
      var r = Math.random() * 16 | 0;
      return (c === "x" ? r : r & 3 | 8).toString(16);
    });
  }
  var pageSession = null;
  function sessionId() {
    try {
      var id = window.sessionStorage.getItem(SESSION_KEY);
      if (!id) {
        id = uuid();
        window.sessionStorage.setItem(SESSION_KEY, id);
      }
      return id;
    } catch (e) {
      pageSession = pageSession || uuid();
      return pageSession;
    }
  }
  function adUser(pageType) {
    return state.consent && !sensitiveAds(pageType) ? { uids: state.uids, sessionId: sessionId(), consent: { gdpr: true } } : { uids: [], consent: { gdpr: false } };
  }

  // storefront/src/events.mjs
  function isDuplicate(event) {
    var key = JSON.stringify([event.id, event.value, event.products]);
    var now = Date.now();
    var last = state.recent[key];
    state.recent[key] = now;
    return last !== void 0 && now - last < DEDUP_MS;
  }
  function send(event) {
    if (isDuplicate(event)) {
      return;
    }
    var payload = {};
    Object.keys(event).forEach(function(k) {
      payload[k] = event[k];
    });
    payload.storeId = String(cfg.storeId);
    payload.sessionId = sessionId();
    payload.uids = state.uids;
    payload.consent = { gdpr: true };
    try {
      new window.IriosEvent([payload]);
    } catch (e) {
    }
  }
  function flush() {
    if (!state.consent || !state.trackerReady) {
      return;
    }
    state.queue.splice(0).forEach(send);
  }
  function track(event) {
    if (event && event.id) {
      enqueue(allowedEvent(event));
    }
  }
  function enqueue(event) {
    if (!event || !event.id || state.ready && !state.consent || Array.isArray(event.products) && !event.products.length) {
      return;
    }
    state.queue.push(event);
    flush();
  }
  function pageEvents() {
    var events = [{ id: "page-view", value: window.location.pathname }];
    (cfg.events || []).forEach(function(e) {
      if (e && e.id === "product-view" && e.products && e.products[0]) {
        state.lastVariant = e.products[0].id;
      }
      events.push(e);
    });
    return events;
  }
  var VARIANT_FIELD = selector("variantField", 'form[action*="/cart/add"] [name="id"]');
  function chosenVariant() {
    var variants = cfg.variants;
    if (!Array.isArray(variants) || !variants.length) {
      return;
    }
    var field = document.querySelector(VARIANT_FIELD);
    var id = field && field.value ? field.value : (/[?&]variant=(\d+)/.exec(window.location.search) || [])[1];
    var variant = variants.filter(function(v) {
      return String(v.id) === String(id);
    })[0];
    if (!variant || String(variant.id) === String(state.lastVariant)) {
      return;
    }
    state.lastVariant = String(variant.id);
    var item = { id: String(variant.id), quantity: 1 };
    if (typeof variant.price === "number") {
      item.price = variant.price;
    }
    track({ id: "product-view", products: [item] });
  }
  if (cfg && cfg.shopifyType === "product" && Array.isArray(cfg.variants) && cfg.variants.length > 1) {
    document.addEventListener("change", function() {
      if (current()) {
        window.setTimeout(chosenVariant, 0);
      }
    }, true);
    window.setInterval(function() {
      if (current()) {
        chosenVariant();
      }
    }, 1e3);
  }

  // storefront/src/revoke.mjs
  var BROWSER_COOKIE = "irs1P";
  var SIGNATURE_KEY = "irios_browser_signature";
  var pending = null;
  function cookie(name) {
    var match = new RegExp("(?:^|;\\s*)" + name + "=([^;]*)").exec(document.cookie);
    return match ? decodeURIComponent(match[1]) : null;
  }
  function browserId() {
    return cookie(BROWSER_COOKIE);
  }
  function hasBrowserId() {
    return !!browserId();
  }
  function clearBrowserId() {
    document.cookie = BROWSER_COOKIE + "=; Max-Age=0; path=/";
  }
  function signature() {
    try {
      var stored2 = JSON.parse(window.localStorage.getItem(SIGNATURE_KEY) || "null");
      return stored2 && stored2.id === browserId() ? stored2.signature : null;
    } catch (e) {
      return null;
    }
  }
  function storeSignature(id, value) {
    try {
      window.localStorage.setItem(SIGNATURE_KEY, JSON.stringify({ id: id, signature: value }));
    } catch (e) {
    }
  }
  function forgetSignature() {
    try {
      window.localStorage.removeItem(SIGNATURE_KEY);
    } catch (e) {
    }
  }
  function revoke() {
    if (pending) {
      return pending;
    }
    var sent;
    try {
      sent = window.fetch ? window.fetch(cfg.urls.revoke, {
        method: "POST",
        credentials: "same-origin",
        keepalive: true,
        // still sent if the shopper leaves the page
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ browserId: browserId(), signature: signature() })
      }) : Promise.resolve();
    } catch (e) {
      sent = Promise.resolve();
    }
    pending = Promise.resolve(sent).catch(function() {
    }).then(function() {
      clearBrowserId();
      forgetSignature();
      pending = null;
    });
    return pending;
  }

  // storefront/src/cart.mjs
  var SNAPSHOT_KEY = "irios_cart";
  var SENSITIVE_KEY = "irios_sensitive_variants";
  var CART_REQUEST = /\/cart\/(add|change|update|clear)(\.js)?(\?|$)/;
  var cart = { timer: null, viewSent: false, attributesSent: null };
  function storage() {
    try {
      return window.sessionStorage;
    } catch (e) {
      return null;
    }
  }
  function read(key) {
    try {
      var s = storage();
      return s ? JSON.parse(s.getItem(key) || "null") : null;
    } catch (e) {
      return null;
    }
  }
  function write(key, value) {
    try {
      var s = storage();
      if (s) {
        s.setItem(key, JSON.stringify(value));
      }
    } catch (e) {
    }
  }
  function fetchCart() {
    return window.fetch("/cart.js", { credentials: "same-origin", headers: { Accept: "application/json" } }).then(function(r) {
      return r.ok ? r.json() : null;
    }).catch(function() {
      return null;
    });
  }
  function linesOf(body) {
    var lines = {};
    (body && Array.isArray(body.items) ? body.items : []).forEach(function(item) {
      var id = String(item.variant_id);
      var line = lines[id] || { quantity: 0, price: void 0 };
      line.quantity += Number(item.quantity) || 0;
      if (typeof item.final_price === "number") {
        line.price = Math.round(item.final_price) / 100;
      }
      lines[id] = line;
    });
    return lines;
  }
  function cartChanges(before, after) {
    var added = [];
    var removed = [];
    var ids = Object.keys(Object.assign({}, before, after));
    ids.forEach(function(id) {
      var was = before[id] ? before[id].quantity : 0;
      var now = after[id] ? after[id].quantity : 0;
      var price = (after[id] || before[id]).price;
      var product = { id: id, quantity: Math.abs(now - was) };
      if (price !== void 0) {
        product.price = price;
      }
      if (now > was) {
        added.push(product);
      } else if (now < was) {
        removed.push(product);
      }
    });
    var events = [];
    if (added.length) {
      events.push({ id: "add-to-cart", products: added });
    }
    if (removed.length) {
      events.push({ id: "remove-from-cart", products: removed });
    }
    return events;
  }
  function sensitiveVariants(ids) {
    if (!cfg.sensitive || !cfg.sensitive.any || !ids.length) {
      return Promise.resolve({});
    }
    var known = read(SENSITIVE_KEY) || {};
    var unknown = ids.filter(function(id) {
      return !(id in known);
    });
    var result = function() {
      var sensitive = {};
      ids.forEach(function(id) {
        if (known[id] !== false) {
          sensitive[id] = true;
        }
      });
      return sensitive;
    };
    if (!unknown.length) {
      return Promise.resolve(result());
    }
    return window.fetch(cfg.urls.sensitive, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ variants: unknown })
    }).then(function(r) {
      return r.ok ? r.json() : null;
    }).then(function(body) {
      if (body && Array.isArray(body.sensitive)) {
        var marked = body.sensitive.map(String);
        unknown.forEach(function(id) {
          known[id] = marked.indexOf(id) !== -1;
        });
        write(SENSITIVE_KEY, known);
      }
      return result();
    }).catch(result);
  }
  function sendCartEvents(events) {
    var ids = [];
    events.forEach(function(e) {
      e.products.forEach(function(p) {
        if (ids.indexOf(p.id) === -1) {
          ids.push(p.id);
        }
      });
    });
    return sensitiveVariants(ids).then(function(sensitive) {
      events.forEach(function(e) {
        enqueue(withoutProducts(e, sensitive));
      });
    });
  }
  function orderAttributes() {
    var id = state.consent ? browserId() : null;
    return { _irios_consent: state.consent ? "1" : "0", _irios_uid: id || "" };
  }
  function syncAttributes(body) {
    if (!body || !body.item_count) {
      return null;
    }
    var wanted = orderAttributes();
    var current2 = body.attributes || {};
    var key = JSON.stringify(wanted);
    if ((current2._irios_consent || "") === wanted._irios_consent && (current2._irios_uid || "") === wanted._irios_uid) {
      return null;
    }
    if (cart.attributesSent === key) {
      return null;
    }
    cart.attributesSent = key;
    return window.fetch("/cart/update.js", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ attributes: wanted })
    }).catch(function() {
    });
  }
  function syncCart() {
    if (!window.fetch || !state.ready) {
      return Promise.resolve();
    }
    return fetchCart().then(function(body) {
      if (!body) {
        return;
      }
      var lines = linesOf(body);
      var before = read(SNAPSHOT_KEY);
      write(SNAPSHOT_KEY, lines);
      var events = before ? cartChanges(before, lines) : [];
      if (cfg.shopifyType === "cart" && !cart.viewSent) {
        cart.viewSent = true;
        var products = Object.keys(lines).map(function(id) {
          var p = { id: id, quantity: lines[id].quantity };
          if (lines[id].price !== void 0) {
            p.price = lines[id].price;
          }
          return p;
        });
        if (products.length) {
          events.push({ id: "cart-view", products: products });
        }
      }
      syncAttributes(body);
      if (state.consent && events.length) {
        return sendCartEvents(events);
      }
    });
  }
  var CHECKOUT_TRIGGER = selector("checkoutButton", '[name="checkout"], a[href*="/checkout"]');
  function isCheckoutTrigger(target) {
    return !!(target && typeof target.closest === "function" && target.closest(CHECKOUT_TRIGGER));
  }
  if (cfg) {
    document.addEventListener("click", function(e) {
      if (current() && isCheckoutTrigger(e.target)) {
        enqueue({ id: "checkout-step", value: "checkout" });
      }
    }, true);
  }
  if (cfg && window.PerformanceObserver) {
    try {
      new window.PerformanceObserver(function(list) {
        var changed = list.getEntries().some(function(entry) {
          var url = entry.name || "";
          return CART_REQUEST.test(url.split("#")[0]);
        });
        if (changed && current()) {
          window.clearTimeout(cart.timer);
          cart.timer = window.setTimeout(syncCart, 300);
        }
      }).observe({ type: "resource", buffered: false });
    } catch (e) {
    }
  }

  // storefront/src/consent.mjs
  function readConsent() {
    if (cfg.consentMode === "always") {
      return Promise.resolve({ consent: true, known: true });
    }
    if (cfg.consentMode === "google_consent_mode") {
      applyConsentMode();
    }
    if (cfg.consentMode === "external" || cfg.consentMode === "google_consent_mode") {
      var value = cookie2(CONSENT_COOKIE);
      return Promise.resolve({ consent: value === "1", known: true });
    }
    return shopifyPrivacy().then(function(privacy) {
      return privacy ? { consent: privacy.marketingAllowed() === true, known: true } : { consent: false, known: false };
    }, function() {
      return { consent: false, known: false };
    });
  }
  function cookie2(name) {
    var match = new RegExp("(?:^|;\\s*)" + name + "=([^;]*)").exec(document.cookie);
    return match ? match[1] : null;
  }
  var privacyPromise = null;
  function shopifyPrivacy() {
    if (!privacyPromise) {
      privacyPromise = new Promise(function(resolve) {
        var shopify = window.Shopify;
        if (shopify && shopify.customerPrivacy && typeof shopify.customerPrivacy.marketingAllowed === "function") {
          resolve(shopify.customerPrivacy);
          return;
        }
        if (!shopify || typeof shopify.loadFeatures !== "function") {
          resolve(null);
          return;
        }
        shopify.loadFeatures([{ name: "consent-tracking-api", version: "0.1" }], function(error) {
          var api2 = window.Shopify && window.Shopify.customerPrivacy;
          resolve(!error && api2 && typeof api2.marketingAllowed === "function" ? api2 : null);
        });
      });
    }
    return privacyPromise;
  }
  function storeConsent(granted) {
    if (cfg.consentMode !== "external") {
      return false;
    }
    writeConsent(granted);
    return true;
  }
  function writeConsent(granted) {
    var secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = CONSENT_COOKIE + "=" + (granted ? "1" : "0") + "; Max-Age=31536000; path=/; SameSite=Lax" + secure;
  }
  function earlyCalls() {
    var early2 = window.IriosShopify;
    return early2 && early2._queued === true && Array.isArray(early2._queue) ? early2._queue.slice() : [];
  }
  function watchConsent(onChange) {
    if (cfg.consentMode === "shopify_privacy") {
      document.addEventListener("visitorConsentCollected", function() {
        onChange();
      });
    }
    if (cfg.consentMode === "google_consent_mode") {
      var seen = cookie2(CONSENT_COOKIE);
      window.setInterval(function() {
        var changed = applyConsentMode();
        var stored2 = cookie2(CONSENT_COOKIE);
        var elsewhere = stored2 !== seen;
        seen = stored2;
        if (changed || elsewhere) {
          onChange();
        }
      }, 1e3);
    }
  }
  var gcm = { layer: null, read: 0, defaults: {}, updates: {}, updated: false };
  var SIGNALS = ["ad_storage", "ad_user_data", "ad_personalization"];
  function consentCommand(entry) {
    if (!entry || typeof entry !== "object" || entry[0] !== "consent") {
      return null;
    }
    var type = entry[1];
    var params = entry[2];
    return (type === "default" || type === "update") && params && typeof params === "object" ? [type, params] : null;
  }
  function readConsentMode() {
    var layer = window.dataLayer;
    if (!Array.isArray(layer)) {
      return false;
    }
    if (layer !== gcm.layer) {
      gcm.layer = layer;
      gcm.read = 0;
    }
    var read2 = false;
    for (; gcm.read < layer.length; gcm.read++) {
      var command = consentCommand(layer[gcm.read]);
      if (!command) {
        continue;
      }
      read2 = true;
      SIGNALS.forEach(function(signal) {
        var value = command[1][signal];
        if (value !== "granted" && value !== "denied") {
          return;
        }
        if (command[0] === "update") {
          gcm.updates[signal] = value;
          gcm.updated = true;
        } else if (gcm.defaults[signal] !== "denied") {
          gcm.defaults[signal] = value;
        }
      });
    }
    return read2;
  }
  function consentModeAnswer() {
    var merged = {};
    SIGNALS.forEach(function(signal) {
      merged[signal] = gcm.updates[signal] || gcm.defaults[signal];
    });
    if (!merged.ad_storage) {
      return null;
    }
    return merged.ad_storage === "granted" && merged.ad_user_data !== "denied" && merged.ad_personalization !== "denied";
  }
  function applyConsentMode() {
    if (cfg.consentMode !== "google_consent_mode" || !readConsentMode()) {
      return false;
    }
    var answer = consentModeAnswer();
    var stored2 = cookie2(CONSENT_COOKIE);
    if (answer === null || !gcm.updated && (answer === false || stored2 === "1" || stored2 === "0")) {
      return false;
    }
    if (stored2 === (answer ? "1" : "0")) {
      return false;
    }
    writeConsent(answer);
    return true;
  }

  // storefront/src/push.mjs
  var PUSH_PAGES_KEY = "irios_push_pages";
  var PUSH_VISIT_KEY = "irios_push_visit";
  var PUSH_ASKED_KEY = "irios_push_asked";
  var PURCHASE_COOKIE = "irios_purchase";
  var DAY_MS = 24 * 3600 * 1e3;
  function stored(storage2, key) {
    try {
      return window[storage2].getItem(key);
    } catch (e) {
      return null;
    }
  }
  function store(storage2, key, value) {
    try {
      window[storage2].setItem(key, value);
    } catch (e) {
    }
  }
  function pushSupported() {
    return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  }
  function justBought() {
    return new RegExp("(?:^|;\\s*)" + PURCHASE_COOKIE + "=").test(document.cookie);
  }
  function forgetPurchase() {
    document.cookie = PURCHASE_COOKIE + "=; Max-Age=0; path=/";
  }
  function rememberAnswer() {
    var answered = function() {
      store("localStorage", PUSH_ASKED_KEY, String(Date.now()));
    };
    var request = window.Notification.requestPermission;
    if (typeof request === "function" && !request.__iriosAnswer) {
      var asking = function() {
        answered();
        return request.apply(window.Notification, arguments);
      };
      asking.__iriosAnswer = true;
      try {
        window.Notification.requestPermission = asking;
      } catch (e) {
      }
    }
    if (!document.__iriosPushNo) {
      document.__iriosPushNo = true;
      document.addEventListener("click", function(event) {
        var target = event.target;
        if (target && target.closest && target.closest(".push-notification-popup__button_no")) {
          answered();
        }
      }, true);
    }
  }
  function pushOnPage() {
    var push = cfg.push;
    if (!push || !state.consent || !pushSupported()) {
      return;
    }
    var pages = Number(stored("sessionStorage", PUSH_PAGES_KEY) || 0) + 1;
    store("sessionStorage", PUSH_PAGES_KEY, String(pages));
    if (window.Notification.permission === "denied" || stored("sessionStorage", PUSH_VISIT_KEY)) {
      return;
    }
    var asked = Number(stored("localStorage", PUSH_ASKED_KEY) || 0);
    if (window.Notification.permission === "default" && Date.now() - asked < Number(push.repeatDays) * DAY_MS) {
      return;
    }
    if (sensitivePage()) {
      return;
    }
    var moment = push.trigger === "after_pages" ? pages >= Number(push.afterPages) : justBought();
    if (!moment) {
      return;
    }
    forgetPurchase();
    store("sessionStorage", PUSH_VISIT_KEY, "1");
    rememberAnswer();
    navigator.serviceWorker.register(cfg.urls.serviceWorker, { scope: cfg.urls.serviceWorkerScope }).then(function() {
      return loadLoader();
    }).then(function() {
      if (!window.IriosLoader || !state.consent) {
        return;
      }
      window.__iriosShopifyPush = new window.IriosLoader(Object.assign(adUser(), {
        adUnits: [{ id: Number(push.adUnit), auth: push.auth, type: "push" }]
      }));
      var script = document.createElement("script");
      script.text = "window.__iriosShopifyPush && window.__iriosShopifyPush.render(" + Number(push.adUnit) + ");";
      document.body.appendChild(script);
    }).catch(function() {
    });
  }
  function cancelPush() {
    if (!cfg.push || !("serviceWorker" in navigator)) {
      return;
    }
    try {
      navigator.serviceWorker.getRegistration(cfg.urls.serviceWorker).then(function(registration) {
        return registration && registration.pushManager.getSubscription();
      }).then(function(subscription) {
        return subscription && subscription.unsubscribe();
      }).catch(function() {
      });
    } catch (e) {
    }
  }

  // storefront/src/scripts.mjs
  var scripts = {};
  function loadScript(name) {
    if (!scripts[name]) {
      scripts[name] = new Promise(function(resolve, reject) {
        var s = document.createElement("script");
        s.async = true;
        s.src = "https://" + cfg.jsDomain + "/v1/" + name;
        s.onload = function() {
          resolve();
        };
        s.onerror = function() {
          delete scripts[name];
          reject(new Error(name + " not loaded"));
        };
        document.head.appendChild(s);
      });
    }
    return scripts[name];
  }
  function loadLoader() {
    return window.IriosLoader ? Promise.resolve() : loadScript("irios-loader.js");
  }
  function start() {
    loadScript("irios-tracker.js").then(function() {
      state.trackerReady = !!window.IriosEvent;
      flush();
    }).catch(function() {
    });
  }
  function stop(withdrawn) {
    state.uids = [];
    state.queue = [];
    state.trackerReady = false;
    cancelPush();
    document.cookie = "irsUserData=; Max-Age=0; path=/";
    if (withdrawn) {
      revoke();
    }
    try {
      window.sessionStorage.removeItem(SESSION_KEY);
    } catch (e) {
    }
  }

  // storefront/src/search-ads.mjs
  var GRID_SELECTOR = selector("grid", "#product-grid, .product-grid");
  var ITEM_SELECTOR = selector("item", ".grid__item, .product-grid__item");
  var TITLE_SELECTOR = selector("title", ".card__heading, .card-information__text, h3, h2, .product-card a.user-select-text p");
  var PRICE_SELECTOR = selector("price", ".price");
  var REVEAL_CLASS = "irios-ads-ready";
  function nativeOf(ad) {
    return ad ? ad.native || ad.nativee : null;
  }
  function revealResults() {
    document.documentElement.classList.add(REVEAL_CLASS);
  }
  function handleOf(url) {
    try {
      var path = new URL(url, window.location.href).pathname;
      var match = /\/products\/([^/?#]+)/.exec(path);
      return match ? decodeURIComponent(match[1]) : null;
    } catch (e) {
      return null;
    }
  }
  function titlesOf(item, titleSelector) {
    return Array.prototype.slice.call(item.querySelectorAll(titleSelector || TITLE_SELECTOR));
  }
  function visibleTitle(item, titleSelector) {
    var titles = titlesOf(item, titleSelector);
    var shown = titles.filter(function(el) {
      return !el.closest(".visually-hidden") && window.getComputedStyle(el).display !== "none";
    });
    return shown.filter(function(el) {
      return el.getClientRects().length > 0;
    })[0] || shown[0] || null;
  }
  function itemHandle(item) {
    var link = item.querySelector('a[href*="/products/"]');
    return link ? handleOf(link.getAttribute("href")) : null;
  }
  function findGrid() {
    return document.querySelector(GRID_SELECTOR);
  }
  function productItems(grid) {
    return Array.prototype.filter.call(grid.children, function(el) {
      return el.matches(ITEM_SELECTOR) && !el.classList.contains("irios-sponsored") && !!itemHandle(el);
    });
  }
  function placeWinners(units, responses) {
    var used = {};
    var placements = [];
    units.forEach(function(unit) {
      var positions = unit.positions.slice().sort(function(a, b) {
        return a - b;
      });
      var winners = responses.filter(function(r) {
        var creative = nativeOf(r);
        return r && Number(r.adUnitId) === Number(unit.adUnit) && creative && creative.product && creative.product.id;
      }).sort(function(a, b) {
        return (a.position || 0) - (b.position || 0);
      });
      var next = 0;
      winners.forEach(function(r) {
        var id = String(nativeOf(r).product.id);
        if (next >= positions.length || used[id]) {
          return;
        }
        used[id] = true;
        placements.push({ position: positions[next++], response: r });
      });
    });
    return placements.sort(function(a, b) {
      return a.position - b.position;
    });
  }
  function routesRoot() {
    var root = window.Shopify && window.Shopify.routes && window.Shopify.routes.root;
    return typeof root === "string" && root ? root : "/";
  }
  function fetchProduct(response) {
    var product = nativeOf(response).product;
    var handle = handleOf(product.clickUrl || product.url || product.link || "");
    if (!handle) {
      return Promise.resolve(null);
    }
    return window.fetch(routesRoot() + "products/" + encodeURIComponent(handle) + ".js", {
      credentials: "same-origin",
      headers: { Accept: "application/json" }
    }).then(function(r) {
      return r.ok ? r.json() : null;
    }).then(function(body) {
      var variant = body && (body.variants || []).filter(function(v) {
        return String(v.id) === String(product.id);
      })[0];
      if (!variant) {
        return null;
      }
      var image = variant.featured_image && variant.featured_image.src || body.featured_image || "";
      return {
        handle: body.handle || handle,
        title: body.title || product.name || "",
        url: routesRoot() + "products/" + encodeURIComponent(body.handle || handle) + "?variant=" + variant.id,
        image: typeof image === "string" ? image : "",
        price: typeof variant.price === "number" ? variant.price / 100 : null,
        available: variant.available !== false
      };
    }).catch(function() {
      return null;
    });
  }
  function formatPrice(amount) {
    if (amount === null || amount === void 0) {
      return "";
    }
    try {
      return new window.Intl.NumberFormat(auctionLanguage() || void 0, { style: "currency", currency: cfg.currency || "EUR" }).format(amount);
    } catch (e) {
      return String(amount);
    }
  }
  function sizedImage(src, width) {
    if (!src) {
      return "";
    }
    var url = src.indexOf("//") === 0 ? "https:" + src : src;
    return url + (url.indexOf("?") === -1 ? "?" : "&") + "width=" + width;
  }
  function fillCard(template, product) {
    var item = template.cloneNode(true);
    item.classList.add("irios-sponsored");
    item.style.display = "";
    Array.prototype.forEach.call(item.querySelectorAll("[id]"), function(el) {
      el.removeAttribute("id");
    });
    item.removeAttribute("id");
    Array.prototype.forEach.call(item.querySelectorAll(".quick-add, quick-add-modal, product-form, .card__badge, form"), function(el) {
      el.remove();
    });
    Array.prototype.forEach.call(item.querySelectorAll("a[href]"), function(a) {
      a.setAttribute("href", product.url);
    });
    titlesOf(item).forEach(function(heading) {
      (heading.querySelector("a") || heading).textContent = product.title;
    });
    var images = item.querySelectorAll("img");
    Array.prototype.forEach.call(images, function(img, i) {
      if (i === 0 && product.image) {
        img.setAttribute("src", sizedImage(product.image, 533));
        img.setAttribute("srcset", [165, 360, 533, 720].map(function(w) {
          return sizedImage(product.image, w) + " " + w + "w";
        }).join(", "));
        img.setAttribute("alt", product.title);
      } else {
        img.remove();
      }
    });
    var price = item.querySelector(PRICE_SELECTOR);
    if (price) {
      price.textContent = formatPrice(product.price);
    }
    return item;
  }
  function plainCard(grid, product) {
    var item = document.createElement(grid.tagName === "UL" || grid.tagName === "OL" ? "li" : "div");
    item.className = "grid__item irios-sponsored";
    var link = document.createElement("a");
    link.href = product.url;
    link.style.cssText = "display:block;text-decoration:none;color:inherit;";
    if (product.image) {
      var img = document.createElement("img");
      img.src = sizedImage(product.image, 533);
      img.alt = product.title;
      img.loading = "lazy";
      img.style.cssText = "width:100%;height:auto;display:block;";
      link.appendChild(img);
    }
    var title = document.createElement("h3");
    title.className = "card__heading";
    title.textContent = product.title;
    link.appendChild(title);
    var price = document.createElement("div");
    price.className = "price";
    price.textContent = formatPrice(product.price);
    link.appendChild(price);
    item.appendChild(link);
    return item;
  }
  function requestAds(units, pageType, term) {
    units = (units || []).filter(function(u) {
      return u && u.adUnit && u.auth && u.positions && u.positions.length;
    });
    var language = auctionLanguage();
    if (!units.length || !term || !language) {
      return Promise.resolve([]);
    }
    return loadLoader().then(function() {
      var loader = new window.IriosLoader(Object.assign(adUser(pageType), {
        pageType: pageType,
        searchQuery: String(term).slice(0, 255),
        language: language,
        adUnits: units.map(function(u) {
          return { id: u.adUnit, auth: u.auth, type: "product", maxAds: u.positions.length };
        })
      }));
      if (typeof loader.getAds === "function") {
        return Promise.all(units.map(function(u) {
          return loader.getAds(u.adUnit);
        })).then(function(lists) {
          return [].concat.apply([], lists);
        });
      }
      return loader.adResponsesPromise;
    }).then(function(responses) {
      var placements = placeWinners(units, responses || []);
      return Promise.all(placements.map(function(p) {
        return fetchProduct(p.response).then(function(product) {
          return product ? { position: p.position, response: p.response, product: product } : null;
        });
      }));
    }).then(function(list) {
      return list.filter(Boolean);
    });
  }
  function placeAt(container, item, position) {
    var visible = Array.prototype.filter.call(container.children, function(el) {
      return el.style.display !== "none" && !el.hidden && ["SCRIPT", "STYLE", "TEMPLATE"].indexOf(el.tagName) === -1;
    });
    var before = visible[position - 1];
    if (before) {
      container.insertBefore(item, before);
    } else {
      container.appendChild(item);
    }
  }
  function insertCards(grid, ads) {
    var template = productItems(grid)[0] || null;
    ads.forEach(function(ad) {
      productItems(grid).forEach(function(el) {
        if (itemHandle(el) === ad.product.handle) {
          el.style.display = "none";
        }
      });
    });
    ads.forEach(function(ad) {
      var item = template ? fillCard(template, ad.product) : plainCard(grid, ad.product);
      placeAt(grid, item, ad.position);
      addLabel(item, ad.response);
      trackAd(item, ad.response, "SEARCH");
    });
    return ads.length;
  }
  function emptyResultsGrid() {
    var notice = document.querySelector(selector("noResults", ".template-search__results, .template-search .title-wrapper, main .title--primary"));
    if (!notice || !notice.parentNode) {
      return null;
    }
    var list = document.createElement("ul");
    list.className = "grid product-grid grid--2-col-tablet-down grid--4-col-desktop irios-empty-results";
    list.style.cssText = "list-style:none;padding:0;";
    notice.parentNode.insertBefore(list, notice.nextSibling);
    return list;
  }
  function renderSearchAds() {
    var page = cfg.page || {};
    var sponsored2 = cfg.sponsored;
    if (page.pageType !== "SEARCH" || !sponsored2 || !page.searchQuery) {
      revealResults();
      return;
    }
    var grid = findGrid() || emptyResultsGrid();
    if (!grid || grid.getAttribute("data-irios-ads")) {
      revealResults();
      return;
    }
    grid.setAttribute("data-irios-ads", "1");
    requestAds(sponsored2.units, "SEARCH", page.searchQuery).then(function(ads) {
      var shown = ads.length ? insertCards(grid, ads) : 0;
      if (!shown && grid.classList.contains("irios-empty-results")) {
        grid.remove();
      }
    }).catch(function() {
    }).then(revealResults);
  }

  // storefront/src/ad-info.mjs
  var PROFILING = ["CUSTOM_PARAM", "SEGMENT", "ADVERTISER_AUDIENCE"];
  function esc(text) {
    var div = document.createElement("div");
    div.textContent = text == null ? "" : String(text);
    return div.innerHTML;
  }
  function adInfoButton(response) {
    var texts = cfg.adInfo || {};
    var button = document.createElement("span");
    button.className = "irios-ad-info";
    button.setAttribute("role", "button");
    button.setAttribute("tabindex", "0");
    button.setAttribute("aria-label", texts.button || "Information about this ad");
    button.title = texts.button || "";
    button.style.cssText = "display:inline-flex;vertical-align:middle;margin-left:0.3em;cursor:pointer;";
    button.innerHTML = '<svg width="1.1em" height="1.1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4M12 8h.01" stroke-linecap="round"></path></svg>';
    var open = function(event) {
      event.preventDefault();
      event.stopPropagation();
      showAdInfo(response);
    };
    button.addEventListener("click", open);
    button.addEventListener("keydown", function(event) {
      if (event.key === "Enter" || event.key === " ") {
        open(event);
      }
    });
    return button;
  }
  function showAdInfo(response) {
    var texts = cfg.adInfo || {};
    var reasons = texts.reasons || {};
    var types = (response && Array.isArray(response.targetingTypes) ? response.targetingTypes : []).filter(function(t, i, all) {
      return reasons[t] && all.indexOf(t) === i;
    });
    var brand = response && (response.brandName || response.advertiserName) || texts.unknown || "";
    var payer = response && (response.advertiserName || response.brandName) || texts.unknown || "";
    var profiling = types.some(function(t) {
      return PROFILING.indexOf(t) !== -1;
    });
    var overlay = document.createElement("div");
    overlay.className = "irios-ad-info-overlay";
    overlay.style.cssText = "position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;padding:16px;";
    overlay.innerHTML = '<div role="dialog" aria-modal="true" aria-labelledby="irios-ad-info-title" style="background:#fff;color:#222;max-width:480px;width:100%;border-radius:12px;padding:24px;position:relative;font-size:15px;line-height:1.55;box-shadow:0 10px 40px rgba(0,0,0,.25)"><button type="button" data-close aria-label="' + esc(texts.ok) + '" style="position:absolute;top:12px;right:12px;background:none;border:0;font-size:24px;line-height:1;cursor:pointer;color:#333">×</button><h2 id="irios-ad-info-title" style="margin:0 0 14px;font-size:20px">' + esc(texts.title) + '</h2><p style="margin:0"><strong>' + esc(texts.why) + "</strong><br>" + esc(texts.because) + '</p><ul style="margin:4px 0 0;padding-left:1.2em">' + (types.length ? types.map(function(t) {
      return "<li>" + esc(reasons[t]) + "</li>";
    }).join("") : "<li>" + esc(texts.noTargeting) + "</li>") + "</ul>" + (profiling ? '<p style="margin:8px 0 0;opacity:.8">' + esc(texts.profiling) + " " + (texts.privacyUrl ? '<a href="' + esc(texts.privacyUrl) + '">' + esc(texts.privacy) + "</a>" : esc(texts.privacy)) + ".</p>" : "") + '<p style="margin:16px 0 0"><strong>' + esc(texts.advertiser) + '</strong></p><ul style="margin:4px 0 0;padding-left:1.2em"><li>' + esc(texts.name) + ": <strong>" + esc(brand) + "</strong></li><li>" + esc(texts.payer) + ": <strong>" + esc(payer) + '</strong></li></ul><div style="text-align:right;margin-top:20px"><button type="button" data-close class="action primary button" style="cursor:pointer">' + esc(texts.ok) + "</button></div></div>";
    var previous = document.activeElement;
    var onKey = function(event) {
      if (event.key === "Escape") {
        close();
      }
    };
    var close = function() {
      overlay.remove();
      document.removeEventListener("keydown", onKey, true);
      if (previous && previous.focus) {
        previous.focus();
      }
    };
    overlay.addEventListener("click", function(event) {
      if (event.target === overlay || event.target.closest && event.target.closest("[data-close]")) {
        close();
      }
    });
    document.addEventListener("keydown", onKey, true);
    document.body.appendChild(overlay);
    var ok = overlay.querySelector(".action[data-close]");
    if (ok) {
      ok.focus();
    }
  }
  function addLabel(item, response, titleSelector) {
    var label = document.createElement("span");
    label.className = "irios-sponsored-label";
    label.textContent = cfg.sponsoredLabel || "Sponsored";
    label.appendChild(adInfoButton(response));
    label.style.cssText = "display:block;white-space:nowrap;font-size:0.75em;opacity:0.7;margin:0.25em 0;";
    var title = visibleTitle(item, titleSelector);
    if (title && title.parentNode) {
      var style = window.getComputedStyle(title);
      label.style.textAlign = style.textAlign || "";
      label.style.color = style.color || "";
      if (parseFloat(style.fontSize)) {
        label.style.fontSize = Math.max(11, parseFloat(style.fontSize) * 0.75) + "px";
      }
      title.parentNode.insertBefore(label, title);
    } else {
      item.insertBefore(label, item.firstChild);
    }
  }
  function trackAd(item, response, pageType) {
    loadLoader().then(function() {
      var urls = nativeOf(response).trackingUrls || {};
      if (typeof window.IriosTracker !== "function") {
        return;
      }
      var user = adUser(pageType);
      var units = [Object.assign({}, user, {
        element: item,
        "tracking-load": urls.loadTrackingUrl,
        "tracking-view": urls.viewTrackingUrl,
        loadUrls: urls.loadTrackingUrl,
        viewUrls: urls.viewTrackingUrl
      })];
      if (urls.clickTrackingUrl) {
        Array.prototype.forEach.call(item.querySelectorAll("a[href]"), function(link) {
          if (!link.closest("form, .quick-add, quick-add-modal, product-form") && link.getAttribute("href") !== "#") {
            units.push(Object.assign({}, user, {
              element: link,
              "tracking-click": urls.clickTrackingUrl,
              clickUrls: urls.clickTrackingUrl
            }));
          }
        });
      }
      try {
        new window.IriosTracker(units);
      } catch (e) {
      }
    }).catch(function() {
    });
  }

  // storefront/src/display.mjs
  var DESKTOP_FROM = 768;
  var CATEGORY_POSITIONS = ["category_sidebar", "category_before_products", "category_in_grid", "category_after_products"];
  var PRODUCT_POSITIONS = ["product_before_description", "product_before_related"];
  var SIDEBAR_SELECTOR = selector("sidebar", ".facets-vertical aside.facets-wrapper, aside.facets-wrapper");
  var LISTING_CONTROLS_SELECTOR = selector("listingControls", ".pagination-wrapper, nav.pagination");
  var DESCRIPTION_SELECTOR = selector("description", ".product__description, .product__accordion, .product-details rte-formatter");
  var RELATED_SELECTOR = selector("related", 'product-recommendations.related-products, .related-products, product-recommendations[data-intent="related"]');
  function forThisDevice(device) {
    return !device || device === "all" || window.innerWidth >= DESKTOP_FROM === (device === "desktop");
  }
  function displaySlot(row) {
    var slot = document.createElement("div");
    slot.className = "irios-banner";
    slot.setAttribute("data-tag", row.tag);
    slot.setAttribute("data-ad-unit", String(row.id));
    slot.setAttribute("data-auth", row.auth);
    slot.setAttribute("data-type", row.type === "video" ? "video" : "banner");
    slot.style.cssText = "display:flex;flex-direction:column;align-items:center;clear:both;margin:0;";
    return slot;
  }
  function inGridTarget() {
    var grid = findGrid();
    if (!grid) {
      return null;
    }
    var products = Array.prototype.filter.call(grid.children, function(el) {
      return el.matches(ITEM_SELECTOR) && !el.classList.contains("irios-sponsored");
    });
    var after = products[Math.min(Number(cfg.displayInGridAfter) || 6, products.length) - 1];
    if (!after || after === products[products.length - 1]) {
      return null;
    }
    var item = document.createElement(grid.tagName === "UL" || grid.tagName === "OL" ? "li" : "div");
    item.className = "irios-banner-grid-item";
    item.style.cssText = "grid-column:1/-1;width:100%;flex:0 0 100%;max-width:100%;float:none;clear:both;list-style:none;";
    grid.insertBefore(item, after.nextSibling);
    return { parent: item, before: null };
  }
  function positionTarget(position) {
    if (position === "category_sidebar") {
      var sidebar = document.querySelector(SIDEBAR_SELECTOR);
      return sidebar && { parent: sidebar, before: null };
    }
    if (position === "category_before_products") {
      var listing = findGrid();
      return listing && { parent: listing.parentNode, before: listing };
    }
    if (position === "category_in_grid") {
      return inGridTarget();
    }
    if (position === "category_after_products") {
      var after = findGrid();
      while (after && after.nextElementSibling && after.nextElementSibling.matches(LISTING_CONTROLS_SELECTOR)) {
        after = after.nextElementSibling;
      }
      return after && { parent: after.parentNode, before: after.nextSibling };
    }
    if (position === "product_before_description") {
      var description = Array.prototype.find.call(document.querySelectorAll(DESCRIPTION_SELECTOR), function(el) {
        return !el.closest(RELATED_SELECTOR);
      });
      return description && { parent: description.parentNode, before: description };
    }
    if (position === "product_before_related") {
      var related = document.querySelector(RELATED_SELECTOR);
      return related && { parent: related.parentNode, before: related };
    }
    return null;
  }
  var displayPlaced = false;
  function pageHasDisplay() {
    var rows = (Array.isArray(cfg.display) ? cfg.display : []).filter(function(r) {
      return forThisDevice(r.device);
    });
    var pageType = (cfg.page || {}).pageType;
    var positions = pageType === "CATEGORY" ? CATEGORY_POSITIONS : pageType === "PRODUCT_DETAIL" ? PRODUCT_POSITIONS : [];
    return rows.some(function(r) {
      return positions.indexOf(r.position) !== -1;
    }) || Array.prototype.some.call(document.querySelectorAll(".irios-display[data-tag]"), function(block) {
      return rows.some(function(r) {
        return r.tag === block.getAttribute("data-tag");
      });
    });
  }
  function displaySlots() {
    var rows = Array.isArray(cfg.display) ? cfg.display : [];
    var pageType = (cfg.page || {}).pageType;
    var positions = displayPlaced ? [] : pageType === "CATEGORY" ? CATEGORY_POSITIONS : pageType === "PRODUCT_DETAIL" ? PRODUCT_POSITIONS : [];
    displayPlaced = true;
    var slots = [];
    rows.forEach(function(row) {
      if (positions.indexOf(row.position) === -1 || !forThisDevice(row.device)) {
        return;
      }
      var target = positionTarget(row.position);
      if (target) {
        var slot = displaySlot(row);
        target.parent.insertBefore(slot, target.before);
        slots.push(slot);
      }
    });
    Array.prototype.forEach.call(document.querySelectorAll(".irios-display[data-tag]:not([data-irios-rendered])"), function(block) {
      block.setAttribute("data-irios-rendered", "1");
      var row = rows.find(function(r) {
        return r.tag === block.getAttribute("data-tag");
      });
      if (!row || !forThisDevice(row.device)) {
        return;
      }
      var slot = displaySlot(row);
      if (block.getAttribute("data-page-type")) {
        slot.setAttribute("data-page-type", block.getAttribute("data-page-type"));
      }
      block.appendChild(slot);
      slots.push(slot);
    });
    return slots;
  }
  function displayContext(slots) {
    var page = cfg.page || {};
    var pageType = page.pageType || "";
    if (!pageType) {
      slots.some(function(slot) {
        pageType = slot.getAttribute("data-page-type") || "";
        return !!pageType;
      });
    }
    var language = auctionLanguage();
    if (!pageType || !language) {
      return null;
    }
    var context = { pageType: pageType, language: language };
    if (pageType === "SEARCH") {
      context.searchQuery = String(page.searchQuery || "").trim().slice(0, 255);
      return context.searchQuery ? context : null;
    }
    if (pageType === "CATEGORY" || pageType === "PRODUCT_DETAIL") {
      context.category = page.category || [];
      return context.category.length ? context : null;
    }
    return context;
  }
  function renderDisplay() {
    var slots = displaySlots();
    if (!slots.length) {
      return;
    }
    var context = displayContext(slots);
    if (!context) {
      slots.forEach(function(slot) {
        slot.remove();
      });
      return;
    }
    var units = {};
    slots.forEach(function(slot) {
      units[slot.getAttribute("data-ad-unit")] = { auth: slot.getAttribute("data-auth"), type: slot.getAttribute("data-type") };
    });
    loadLoader().then(function() {
      window.__iriosShopifyDisplay = new window.IriosLoader(Object.assign(adUser(context.pageType), context, {
        adUnits: Object.keys(units).map(function(id) {
          return { id: Number(id), auth: units[id].auth, type: units[id].type };
        })
      }));
      slots.forEach(function(slot) {
        var script = document.createElement("script");
        script.text = "window.__iriosShopifyDisplay && window.__iriosShopifyDisplay.render(" + Number(slot.getAttribute("data-ad-unit")) + ");";
        slot.appendChild(script);
        labelDisplay(slot);
      });
    }).catch(function() {
      slots.forEach(function(slot) {
        slot.remove();
      });
    });
  }
  function labelDisplay(slot) {
    var loader = window.__iriosShopifyDisplay;
    if (!loader || typeof loader.getAds !== "function") {
      return;
    }
    loader.getAds(Number(slot.getAttribute("data-ad-unit"))).then(function(ads) {
      if (!ads || !ads.length) {
        var holder = slot.closest(".irios-banner-grid-item");
        (holder || slot).remove();
        return;
      }
      if (slot.querySelector(".irios-sponsored-label")) {
        return;
      }
      var label = document.createElement("span");
      label.className = "irios-sponsored-label";
      label.textContent = cfg.sponsoredLabel || "Sponsored";
      label.style.cssText = "display:block;white-space:nowrap;text-align:right;font-size:11px;opacity:0.7;margin:0 0 0.25em;box-sizing:border-box;max-width:100%;";
      var creative = ads[0].banner || ads[0].video || {};
      if (Number(creative.width)) {
        label.style.width = Number(creative.width) + "px";
      }
      label.appendChild(adInfoButton(ads[0]));
      slot.insertBefore(label, slot.firstChild);
      slot.style.margin = slot.closest(".irios-banner-grid-item") ? "1em 0" : "1.5em 0";
      fitLabelToCreative(slot, label);
    }, function() {
    });
  }
  function fitLabelToCreative(slot, label) {
    var box = null;
    var fit = function() {
      box = box || Array.prototype.find.call(slot.children, function(el) {
        return el !== label && el.tagName !== "SCRIPT" && el.offsetWidth > 0;
      });
      if (!box) {
        return false;
      }
      var natural = Math.max(box.offsetWidth, box.scrollWidth);
      var room = slot.clientWidth;
      var scale = room > 0 && natural > room ? room / natural : 1;
      box.style.alignSelf = scale < 1 ? "flex-start" : "";
      box.style.transformOrigin = scale < 1 ? "top left" : "";
      box.style.transform = scale < 1 ? "scale(" + scale + ")" : "";
      box.style.marginBottom = scale < 1 ? -Math.round(box.offsetHeight * (1 - scale)) + "px" : "";
      label.style.width = Math.round(natural * scale) + "px";
      if (window.ResizeObserver && !slot.__iriosResize) {
        slot.__iriosResize = new window.ResizeObserver(fit);
        slot.__iriosResize.observe(slot);
        slot.__iriosResize.observe(box);
      }
      return true;
    };
    if (fit() || !window.MutationObserver) {
      return;
    }
    var observer = new window.MutationObserver(function() {
      if (fit()) {
        observer.disconnect();
      }
    });
    observer.observe(slot, { childList: true, subtree: true });
    window.setTimeout(function() {
      observer.disconnect();
    }, 1e4);
  }

  // storefront/src/context.mjs
  function needsServer(consent) {
    return cfg.loggedIn || consent && hasBrowserId() && !signature();
  }
  function fetchServerContext(consent) {
    if (!window.fetch || !needsServer(consent)) {
      return Promise.resolve({ uids: [] });
    }
    var id = consent ? browserId() : null;
    return window.fetch(cfg.urls.context, {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ consent: consent, browserId: id })
    }).then(function(r) {
      return r.ok ? r.json() : {};
    }).then(function(body) {
      if (id && body && typeof body.browserSignature === "string") {
        storeSignature(id, body.browserSignature);
      }
      return { uids: body && Array.isArray(body.uids) ? body.uids : [] };
    }).catch(function() {
      return { uids: [] };
    });
  }
  function refresh() {
    return readConsent().then(function(answer) {
      return fetchServerContext(answer.consent).then(function(server) {
        return apply({ consent: answer.consent, known: answer.known, uids: server.uids });
      });
    });
  }
  function apply(context) {
    var consent = !!context.consent;
    state.uids = consent && Array.isArray(context.uids) ? context.uids : [];
    if (consent && !state.consent) {
      start();
    } else if (!consent && state.consent) {
      stop(context.known);
    } else if (!consent && context.known && hasBrowserId()) {
      revoke();
    }
    state.consent = consent;
    var first = !state.ready;
    state.ready = true;
    if (!consent) {
      state.queue = [];
    } else if (!state.pageEventsSent) {
      state.pageEventsSent = true;
      pageEvents().forEach(track);
      safe(pushOnPage);
    }
    flush();
    safe(syncCart);
    if (first) {
      safe(renderSearchAds);
      safe(renderDisplay);
      readyCallbacks.splice(0).forEach(function(fn) {
        safe(fn);
      });
    }
    return state;
  }
  function safe(fn) {
    try {
      fn(state);
    } catch (e) {
    }
  }

  // storefront/src/live-search.mjs
  var LIVE_HOLD_MS = 600;
  var LIVE_DELAY_MS = 250;
  var SEARCH_INPUT = selector("searchInput", 'input[name="q"]');
  var LIVE_LIST = selector("liveSearchList", "#predictive-search-results-products-list, .predictive-search__results-list, .predictive-search-results__list");
  var LIVE_TITLE = selector("liveSearchTitle", ".predictive-search__item-heading, h3, .resource-card__title, a .visually-hidden");
  var live = { ads: {}, typedInput: null, timer: null, prefetch: null };
  function liveUnits() {
    return cfg && cfg.sponsored && cfg.sponsored.liveSearch;
  }
  function liveSearchEnabled() {
    return !!liveUnits() && state.ready;
  }
  function takeLiveAds(term) {
    var pending2 = live.ads[term] || requestAds(liveUnits(), "SEARCH_BAR", term).catch(function() {
      return [];
    });
    delete live.ads[term];
    return pending2;
  }
  function fillRow(template, product) {
    var row = template.cloneNode(true);
    row.classList.add("irios-sponsored");
    row.style.display = "";
    Array.prototype.forEach.call(row.querySelectorAll("[id]"), function(el) {
      el.removeAttribute("id");
    });
    row.removeAttribute("id");
    row.removeAttribute("aria-selected");
    Array.prototype.forEach.call(row.querySelectorAll("a[href]"), function(a) {
      a.setAttribute("href", product.url);
    });
    titlesOf(row, LIVE_TITLE).forEach(function(title) {
      title.textContent = product.title;
    });
    var img = row.querySelector("img");
    if (img) {
      if (product.image) {
        img.setAttribute("src", sizedImage(product.image, 150));
        img.removeAttribute("srcset");
        img.setAttribute("alt", product.title);
      } else {
        img.remove();
      }
    }
    var price = row.querySelector(".price");
    if (price) {
      price.textContent = formatPrice(product.price);
    }
    return row;
  }
  function scanLiveSearch() {
    var input = live.typedInput;
    var term = input ? input.value.trim() : "";
    if (!term || !liveSearchEnabled()) {
      return;
    }
    var list = Array.prototype.find.call(document.querySelectorAll(LIVE_LIST), function(el) {
      return !!el.querySelector('a[href*="/products/"]');
    });
    if (!list) {
      return;
    }
    var template = Array.prototype.find.call(list.children, function(el) {
      return !el.classList.contains("irios-sponsored") && !!el.querySelector('a[href*="/products/"]');
    });
    if (!template || list.getAttribute("data-irios-live-term") === term) {
      return;
    }
    list.setAttribute("data-irios-live-term", term);
    Array.prototype.forEach.call(list.querySelectorAll(":scope > .irios-sponsored"), function(el) {
      el.remove();
    });
    Array.prototype.forEach.call(list.querySelectorAll(":scope > [data-irios-hidden]"), function(el) {
      el.style.display = "";
      el.removeAttribute("data-irios-hidden");
    });
    list.style.transition = "none";
    list.style.opacity = "0";
    var release = function() {
      list.style.transition = "opacity .15s ease-in";
      list.style.opacity = "";
    };
    var hold = window.setTimeout(release, LIVE_HOLD_MS);
    takeLiveAds(term).then(function(ads) {
      window.clearTimeout(hold);
      var ad = ads && ads[0];
      if (!ad || list.getAttribute("data-irios-live-term") !== term || !list.isConnected) {
        return;
      }
      Array.prototype.forEach.call(list.children, function(row2) {
        var link = row2.querySelector('a[href*="/products/"]');
        if (link && handleOf(link.getAttribute("href")) === ad.product.handle) {
          row2.style.display = "none";
          row2.setAttribute("data-irios-hidden", "1");
        }
      });
      var row = fillRow(template, ad.product);
      list.insertBefore(row, list.firstChild);
      addLabel(row, ad.response, LIVE_TITLE);
      trackAd(row, ad.response, "SEARCH_BAR");
    }).catch(function() {
    }).then(release);
  }
  if (cfg && liveUnits()) {
    document.addEventListener("input", function(e) {
      var target = e.target;
      if (!current() || !target || typeof target.matches !== "function" || !target.matches(SEARCH_INPUT) || !liveSearchEnabled()) {
        return;
      }
      live.typedInput = target;
      var term = target.value.trim();
      window.clearTimeout(live.prefetch);
      if (term) {
        live.prefetch = window.setTimeout(function() {
          live.ads = {};
          live.ads[term] = requestAds(liveUnits(), "SEARCH_BAR", term).catch(function() {
            return [];
          });
        }, LIVE_DELAY_MS);
      }
    }, true);
    if (window.MutationObserver) {
      new window.MutationObserver(function() {
        if (current()) {
          window.clearTimeout(live.timer);
          live.timer = window.setTimeout(scanLiveSearch, 50);
        }
      }).observe(document.documentElement, { childList: true, subtree: true });
    }
  }

  // storefront/src/index.mjs
  function setConsent(granted) {
    if (storeConsent(granted)) {
      refresh();
    }
  }
  if (shouldRun()) {
    early = earlyCalls();
    window.IriosShopify = {
      setConsent: setConsent,
      /** Sends a custom event ({id, value} or {id, products}); only with consent */
      track: track,
      /** Runs fn(state) once consent and uids are known */
      onReady: function(fn) {
        if (state.ready) {
          safe(fn);
        } else {
          readyCallbacks.push(fn);
        }
      },
      // Used by the other parts of this file and by the tests
      _internal: {
        cfg: cfg,
        state: state,
        adUser: adUser,
        loadLoader: loadLoader,
        sessionId: sessionId,
        refresh: refresh,
        renderSearchAds: renderSearchAds,
        renderDisplay: renderDisplay,
        syncCart: syncCart,
        scanLiveSearch: scanLiveSearch
      }
    };
    setApi(window.IriosShopify);
    early.forEach(function(call) {
      if (call && call[0] === "setConsent") {
        storeConsent(call[1] && call[1][0]);
      }
    });
    early.forEach(function(call) {
      var fn = call && (call[0] === "track" || call[0] === "onReady") && window.IriosShopify[call[0]];
      if (fn) {
        try {
          fn.apply(null, call[1] || []);
        } catch (e) {
        }
      }
    });
    try {
      sponsored = (cfg.page || {}).pageType === "SEARCH" && cfg.sponsored && cfg.sponsored.units.length;
      if (sponsored || pageHasDisplay()) {
        loadLoader().catch(function() {
        });
      }
    } catch (e) {
    }
    refresh();
    watchConsent(refresh);
  }
  var early;
  var sponsored;
})();
