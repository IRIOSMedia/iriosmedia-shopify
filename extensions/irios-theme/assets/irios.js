/*
 * IRIOS Media for Shopify: storefront script. Placeholder until the browser modules (consent, events, Sponsored
 * Products, Display, push, "About this ad") are ported; it only checks that the configuration reached the page.
 */
(function () {
  var cfg = window.iriosShopifyConfig;
  if (!cfg || !cfg.jsDomain || !cfg.storeId) {
    return;
  }
  if (/[?&]irios_debug=1\b/.test(window.location.search)) {
    window.console.log("[irios-shopify] IRIOS Media " + cfg.version + " · store " + cfg.storeId, window.iriosShopifyPage);
  }
})();
