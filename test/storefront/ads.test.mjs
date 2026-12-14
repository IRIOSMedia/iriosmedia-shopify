// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { openPage, tick } from "./harness.mjs";

const card = (handle, title) => `
  <li class="grid__item">
    <div class="card-wrapper product-card-wrapper">
      <div class="card__media"><img src="//cdn.example/${handle}.jpg" alt="${title}"><img src="//cdn.example/${handle}-2.jpg"></div>
      <h3 class="card__heading"><a href="/products/${handle}" id="CardLink-${handle}" class="full-unstyled-link">${title}</a></h3>
      <div class="price">€1,00</div>
      <div class="quick-add"><form><button>Add</button></form></div>
    </div>
  </li>`;

const searchPage = `<ul id="product-grid" class="grid product-grid">${card("puck", "Puck")}${card("stick", "Stick")}${card("helmet", "Helmet")}</ul>`;

const winner = (id, handle, extra = {}) => ({
  adUnitId: 7,
  position: 1,
  native: { product: { id, name: handle, clickUrl: `https://shop.example/products/${handle}?variant=${id}`, trackingUrls: { loadTrackingUrl: "l", viewTrackingUrl: "v", clickTrackingUrl: "c" } } },
  targetingTypes: ["SEARCH"],
  ...extra,
});

describe("Sponsored Products", () => {
  it("shows the winner with the theme's card at its position, and hides its organic result", async () => {
    const { auctions, trackers } = await openPage({
      store: { sponsored: [{ adUnit: 7, auth: "a", positions: [1] }] },
      page: { type: "SEARCH", shopifyType: "search", search: "stick" },
      consent: false,
      html: searchPage,
      ads: () => [winner(222, "stick")],
      routes: {
        "/products/stick.js": () => ({
          handle: "stick",
          title: "Carbon stick",
          featured_image: "//cdn.example/stick.jpg",
          variants: [{ id: 222, price: 15900, available: true }],
        }),
      },
    });
    await tick();
    expect(auctions[0]).toMatchObject({
      pageType: "SEARCH",
      searchQuery: "stick",
      language: "en",
      uids: [],
      consent: { gdpr: false },
      adUnits: [{ id: 7, auth: "a", type: "product", maxAds: 1 }],
    });
    const items = [...document.querySelectorAll("#product-grid > li")];
    const ad = items[0];
    expect(ad.classList.contains("irios-sponsored")).toBe(true);
    expect(ad.querySelector(".card__heading a").textContent).toBe("Carbon stick");
    expect(ad.querySelector("a").getAttribute("href")).toBe("/products/stick?variant=222");
    expect(ad.querySelectorAll("img")).toHaveLength(1);
    expect(ad.querySelector("img").getAttribute("src")).toBe("https://cdn.example/stick.jpg?width=533");
    expect(ad.querySelector(".price").textContent).toContain("159");
    expect(ad.querySelector(".quick-add, form, [id]")).toBeNull();
    expect(ad.querySelector(".irios-sponsored-label").textContent).toContain("Sponsored");
    expect(items.find((el) => !el.classList.contains("irios-sponsored") && el.textContent.includes("Stick")).style.display).toBe("none");
    expect(trackers.length).toBeGreaterThan(0);
    expect(document.documentElement.classList.contains("irios-ads-ready")).toBe(true);
  });

  it("uses Horizon's product card and hides its organic result", async () => {
    const horizonCard = (handle, title) => `
      <li class="product-grid__item">
        <product-card class="product-card">
          <a class="product-card__link" href="/products/${handle}"><span class="visually-hidden">${title}</span></a>
          <div class="product-card__content">
            <div class="card-gallery"><a class="contents" href="/products/${handle}"><img class="product-media__image" src="//cdn.example/${handle}.jpg"></a>
              <quick-add-component class="quick-add"><form><input name="id" value="1"><button>Add</button></form></quick-add-component></div>
            <h3 class="product-grid-view-zoom-out--details" style="display:none">${title}</h3>
            <a class="contents user-select-text" href="/products/${handle}"><div class="text-block rte"><p>${title}</p></div></a>
            <product-price class="text-block"><span class="price">€1,00</span></product-price>
          </div>
        </product-card>
      </li>`;
    await openPage({
      store: { sponsored: [{ adUnit: 7, auth: "a", positions: [1] }] },
      page: { type: "SEARCH", shopifyType: "search", search: "stick" },
      consent: false,
      html: `<ul class="product-grid">${horizonCard("puck", "Puck")}${horizonCard("stick", "Stick")}</ul>`,
      ads: () => [winner(222, "stick")],
      routes: {
        "/products/stick.js": () => ({
          handle: "stick",
          title: "Carbon stick",
          featured_image: "//cdn.example/stick.jpg",
          variants: [{ id: 222, price: 15900, available: true }],
        }),
      },
    });
    await tick();
    const items = [...document.querySelectorAll(".product-grid > li")];
    const ad = items[0];
    expect(ad.classList.contains("product-grid__item")).toBe(true);
    expect(ad.classList.contains("irios-sponsored")).toBe(true);
    expect(ad.querySelector("a.user-select-text p").textContent).toBe("Carbon stick");
    expect(ad.querySelector("h3").textContent).toBe("Carbon stick");
    expect(ad.querySelector(".price").textContent).toContain("159");
    expect(ad.querySelector("form, .quick-add")).toBeNull();
    // The label goes above the name the shopper sees, not the hidden one of the zoomed-out view
    expect(ad.querySelector(".irios-sponsored-label").nextElementSibling.tagName).toBe("P");
    expect(items.find((el) => !el.classList.contains("irios-sponsored") && el.textContent.includes("Stick")).style.display).toBe("none");
  });

  it("does not show a product the store does not show", async () => {
    await openPage({
      store: { sponsored: [{ adUnit: 7, auth: "a", positions: [1] }] },
      page: { type: "SEARCH", shopifyType: "search", search: "stick" },
      consent: false,
      html: searchPage,
      ads: () => [winner(222, "gone")],
    });
    await tick();
    expect(document.querySelector(".irios-sponsored")).toBeNull();
    expect(document.documentElement.classList.contains("irios-ads-ready")).toBe(true);
  });

  it("asks with identifiers when there is consent, and without them for sensitive searches", async () => {
    const withConsent = await openPage({
      store: { consentMode: "always", sponsored: [{ adUnit: 7, auth: "a", positions: [1, 3] }] },
      page: { type: "SEARCH", shopifyType: "search", search: "stick" },
      html: searchPage,
    });
    expect(withConsent.auctions[0]).toMatchObject({ consent: { gdpr: true }, adUnits: [{ maxAds: 2 }] });
    const sensitive = await openPage({
      store: { consentMode: "always", sensitiveSearches: true, sponsored: [{ adUnit: 7, auth: "a", positions: [1] }] },
      page: { type: "SEARCH", shopifyType: "search", search: "stick" },
      html: searchPage,
    });
    expect(sensitive.auctions[0]).toMatchObject({ uids: [], consent: { gdpr: false } });
  });
});

describe("Display", () => {
  // IRIOS answers every ad unit of the auction with a banner (a slot without an ad is removed)
  const banners = (request) => request.adUnits.map((u) => ({ adUnitId: u.id, banner: { width: 300 }, targetingTypes: [] }));
  const display = (placements) => ({ display: { gridAfter: 1, placements } });

  it("places the automatic positions of a category page and runs one auction with its context", async () => {
    const { auctions } = await openPage({
      store: display([
        { tag: "plp-top", type: "banner", device: "all", adUnit: 3, auth: "x", position: "category_before_products" },
        { tag: "plp-in-grid", type: "video", device: "all", adUnit: 4, auth: "y", position: "category_in_grid" },
        { tag: "pdp-main", type: "banner", device: "all", adUnit: 5, auth: "z", position: "product_before_description" },
      ]),
      page: { type: "CATEGORY", shopifyType: "collection", collection: 11 },
      consent: false,
      html: searchPage,
      ads: banners,
    });
    expect(auctions[0]).toMatchObject({
      pageType: "CATEGORY",
      category: ["Sports", "Hockey"],
      language: "en",
      consent: { gdpr: false },
      adUnits: [
        { id: 3, auth: "x", type: "banner" },
        { id: 4, auth: "y", type: "video" },
      ],
    });
    const grid = document.getElementById("product-grid");
    expect(grid.previousElementSibling.getAttribute("data-tag")).toBe("plp-top");
    expect(grid.children[1].classList.contains("irios-banner-grid-item")).toBe(true);
    expect(grid.previousElementSibling.querySelector(".irios-sponsored-label").textContent).toContain("Sponsored");
  });

  it("places the in-grid banner among Horizon's product items", async () => {
    const item = (h) => `<li class="product-grid__item"><a href="/products/${h}">${h}</a></li>`;
    await openPage({
      store: display([{ tag: "plp-in-grid", type: "banner", device: "all", adUnit: 4, auth: "y", position: "category_in_grid" }]),
      page: { type: "CATEGORY", shopifyType: "collection", collection: 11 },
      consent: false,
      html: `<ul class="product-grid"><script></script>${item("puck")}${item("stick")}${item("helmet")}</ul>`,
      ads: banners,
    });
    const children = [...document.querySelector(".product-grid").children].filter((el) => el.tagName !== "SCRIPT");
    expect(children[1].classList.contains("irios-banner-grid-item")).toBe(true);
  });

  it("places the product positions in Horizon's markup without theme selectors", async () => {
    const { auctions } = await openPage({
      store: display([
        { tag: "pdp-main", type: "banner", device: "all", adUnit: 5, auth: "z", position: "product_before_description" },
        { tag: "pdp-secondary", type: "banner", device: "all", adUnit: 6, auth: "w", position: "product_before_related" },
      ]),
      page: {
        type: "PRODUCT_DETAIL",
        shopifyType: "product",
        product: { id: 5, collections: [11], selectedVariant: 51, variants: [{ id: 51, price: 1000, available: true }] },
      },
      consent: false,
      html:
        '<div class="product-details"><rte-formatter class="rte" id="description">Warm</rte-formatter></div>' +
        '<product-recommendations data-intent="complementary"></product-recommendations>' +
        '<product-recommendations data-intent="related" id="related"></product-recommendations>',
      ads: banners,
    });
    expect(auctions[0]).toMatchObject({ pageType: "PRODUCT_DETAIL", adUnits: [{ id: 5 }, { id: 6 }] });
    expect(document.getElementById("description").previousElementSibling.getAttribute("data-tag")).toBe("pdp-main");
    expect(document.getElementById("related").previousElementSibling.getAttribute("data-tag")).toBe("pdp-secondary");
  });

  it("removes a slot IRIOS has no ad for, so it leaves no gap", async () => {
    await openPage({
      store: display([{ tag: "plp-top", type: "banner", device: "all", adUnit: 3, auth: "x", position: "category_before_products" }]),
      page: { type: "CATEGORY", shopifyType: "collection", collection: 11 },
      consent: false,
      html: searchPage,
    });
    expect(document.querySelector(".irios-banner")).toBeNull();
  });

  it("fills a banner block placed by hand on the home page, only for its device", async () => {
    window.innerWidth = 1200;
    const { auctions } = await openPage({
      store: display([
        { tag: "home-main", type: "banner", device: "desktop", adUnit: 8, auth: "d", position: "" },
        { tag: "home-main-mobile", type: "banner", device: "mobile", adUnit: 9, auth: "m", position: "" },
      ]),
      page: { type: "HOMEPAGE", shopifyType: "index" },
      consent: false,
      html: '<div class="irios-display" data-tag="home-main"></div><div class="irios-display" data-tag="home-main-mobile"></div>',
      ads: banners,
    });
    expect(auctions[0]).toMatchObject({ pageType: "HOMEPAGE", adUnits: [{ id: 8 }] });
    expect(document.querySelector('[data-tag="home-main"] .irios-banner')).not.toBeNull();
    expect(document.querySelector('[data-tag="home-main-mobile"] .irios-banner')).toBeNull();
  });

  it("takes the page type of a block on a page the app does not classify, and asks nothing without one", async () => {
    const placements = [{ tag: "landing", type: "banner", device: "all", adUnit: 8, auth: "d", position: "" }];
    const typed = await openPage({
      store: display(placements),
      page: { type: "", shopifyType: "page" },
      consent: false,
      html: '<div class="irios-display" data-tag="landing" data-page-type="MERCHANDISING"></div>',
    });
    expect(typed.auctions[0]).toMatchObject({ pageType: "MERCHANDISING" });
    const untyped = await openPage({
      store: display(placements),
      page: { type: "", shopifyType: "page" },
      consent: false,
      html: '<div class="irios-display" data-tag="landing"></div>',
    });
    expect(untyped.auctions).toEqual([]);
  });
});

describe("search dropdown", () => {
  const dropdown = `
    <form action="/search"><input type="search" name="q"></form>
    <div id="predictive-search-results"></div>`;
  const list = (handles) => `
    <ul id="predictive-search-results-products-list">
      ${handles.map((h) => `<li class="predictive-search__list-item" id="item-${h}"><a href="/products/${h}?_pos=1" class="predictive-search__item"><img src="//cdn.example/${h}.jpg" class="predictive-search__image"><div><h3 class="predictive-search__item-heading">${h}</h3><div class="price">€1,00</div></div></a></li>`).join("")}
    </ul>`;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  it("puts at most one sponsored product at the top of the theme's product list, from the lowest position", async () => {
    const { auctions } = await openPage({
      store: {
        sponsored: [
          { adUnit: 8, auth: "b", positions: [3] },
          { adUnit: 7, auth: "a", positions: [1, 2] },
        ],
      },
      page: { type: "HOMEPAGE", shopifyType: "index" },
      consent: false,
      html: dropdown,
      ads: (request) => (request.pageType === "SEARCH_BAR" ? [winner(222, "stick")] : []),
      routes: {
        "/products/stick.js": () => ({
          handle: "stick",
          title: "Carbon stick",
          featured_image: "//cdn.example/stick.jpg",
          variants: [{ id: 222, price: 15900, available: true }],
        }),
      },
    });
    const input = document.querySelector('input[name="q"]');
    input.value = "stick";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(300);
    document.getElementById("predictive-search-results").innerHTML = list(["puck", "stick"]);
    await wait(100);
    await tick();

    expect(auctions[0]).toMatchObject({
      pageType: "SEARCH_BAR",
      searchQuery: "stick",
      adUnits: [{ id: 7, auth: "a", type: "product", maxAds: 1 }],
    });
    const rows = [...document.querySelectorAll("#predictive-search-results-products-list > li")];
    expect(rows[0].classList.contains("irios-sponsored")).toBe(true);
    expect(rows[0].querySelector(".predictive-search__item-heading").textContent).toBe("Carbon stick");
    expect(rows[0].querySelector("a").getAttribute("href")).toBe("/products/stick?variant=222");
    expect(rows[0].querySelector(".irios-sponsored-label")).not.toBeNull();
    expect(rows[0].id).toBe("");
    expect(rows.find((r) => r.id === "item-stick").style.display).toBe("none");
    expect(document.getElementById("predictive-search-results-products-list").style.opacity).toBe("");
  });

  it("puts the sponsored product in Horizon's dropdown, with its card's name", async () => {
    const horizonRow = (h) => `<li class="predictive-search-results__card" id="item-${h}"><product-component class="resource-card__wrapper"><div class="resource-card"><a class="resource-card__link" href="/products/${h}?_pos=1"><span class="visually-hidden">${h}</span></a><div class="resource-card__media"><img class="resource-card__image" src="//cdn.example/${h}.jpg"></div><div class="resource-card__content"><p class="resource-card__title">${h}</p><div><span class="price">€1,00</span></div></div></div></product-component></li>`;
    await openPage({
      store: { sponsored: [{ adUnit: 7, auth: "a", positions: [1] }] },
      page: { type: "HOMEPAGE", shopifyType: "index" },
      consent: false,
      html: dropdown,
      ads: (request) => (request.pageType === "SEARCH_BAR" ? [winner(222, "stick")] : []),
      routes: {
        "/products/stick.js": () => ({
          handle: "stick",
          title: "Carbon stick",
          featured_image: "//cdn.example/stick.jpg",
          variants: [{ id: 222, price: 15900, available: true }],
        }),
      },
    });
    const input = document.querySelector('input[name="q"]');
    input.value = "stick";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(300);
    document.getElementById("predictive-search-results").innerHTML =
      `<ul class="predictive-search-results__list">${horizonRow("puck")}${horizonRow("stick")}</ul>`;
    await wait(100);
    await tick();
    const rows = [...document.querySelectorAll(".predictive-search-results__list > li")];
    expect(rows[0].classList.contains("irios-sponsored")).toBe(true);
    expect(rows[0].querySelector(".resource-card__title").textContent).toBe("Carbon stick");
    expect(rows[0].querySelector(".visually-hidden").textContent).toBe("Carbon stick");
    expect(rows[0].querySelector(".irios-sponsored-label").nextElementSibling.className).toBe("resource-card__title");
    expect(rows.find((r) => r.id === "item-stick").style.display).toBe("none");
  });

  it("asks nothing when the dropdown shows no products", async () => {
    const { auctions } = await openPage({
      store: { sponsored: [{ adUnit: 7, auth: "a", positions: [1] }] },
      page: { type: "HOMEPAGE", shopifyType: "index" },
      consent: false,
      html: dropdown,
    });
    const input = document.querySelector('input[name="q"]');
    input.value = "stick";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await wait(300);
    document.getElementById("predictive-search-results").innerHTML = "<p>No results</p>";
    await wait(100);
    expect(document.querySelector(".irios-sponsored")).toBeNull();
    // The auction is made in advance when the shopper stops typing; nothing is shown without a list
    expect(auctions.length).toBeLessThanOrEqual(1);
  });
});
