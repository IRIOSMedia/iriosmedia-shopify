# Changelog

Changes in each version of IRIOS Media for Shopify. IRIOS Media deploys each version to the app, so every store gets
it without doing anything; the [releases](../../releases) list them.

## 1.1.0 - 2026-12-21

### Added

- **Push notifications** on Shopify. The app serves the IRIOS Media service worker at `/apps/irios/irios-sw.js`, and
  the storefront invites the shopper (only with consent, never on a sensitive page) after a purchase or after a number
  of pages, not again for the days set after a no. Withdrawing consent cancels the browser's subscription.
- **Web pixel** (new permissions: web pixels and customer events). It notes in the browser that an order was placed,
  for the invitation after a purchase; it reads nothing about the shopper and sends nothing. The app turns it on when
  the merchant opens it.

## 1.0.0 - 2026-12-18

### Added

- **Settings** in the app's admin page: General (IRIOS Media domain, Store ID, consent), Privacy (sensitive categories
  from the main menu, sensitive searches), Sponsored Products, Display (Image and Video) and Push Notifications,
  validated when saving.
- **Consent** in four modes: Shopify's customer privacy (cookie banner), an external consent platform
  (`window.IriosShopify.setConsent(true | false)`), Google Consent Mode v2 (read from `dataLayer`: `ad_storage`
  granted, and neither `ad_user_data` nor `ad_personalization` denied) or always.
- **Shopper events** with consent: page, collection, product (and each variant chosen), search, add to and remove from
  the cart, cart and checkout. The consent and the IRIOS Media browser ID are kept on each order.
- **Sponsored Products** in the search results, with the theme's own product card, and at most one at the top of the
  search dropdown.
- **Display ads** (image and video) at the automatic positions of collection and product pages, and anywhere with the
  **IRIOS Media banner** theme block. A banner wider than its spot is scaled down to fit.
- **"About this ad"** on every ad, in English and Spanish.
- **Theme selectors** in the settings of the app embed, for themes other than Dawn and Horizon (in both, the product
  grid and its cards, the search dropdown, and the product description and related products are found without them).
- **Sync service feed** for IRIOS Media: paid orders, customers who said yes and consent withdrawals, with emails and
  phones hashed in the app, and a stock notice when an order is placed.
- **Buying without consent after a "yes" erases the customer in IRIOS Media.** A customer who had consented and then
  places an order without consent, for example from another browser where they never accepted the cookies, withdraws
  their consent: the app notes the withdrawal, as when it is withdrawn on the storefront, and IRIOS Media erases what
  it holds about them.
- **PostgreSQL** as the app's database, in development too (`DATABASE_URL`).
- **Menu changes reach the storefront by themselves**: the category tree is brought up to date within an hour at
  most, or at once when the app is opened, without saving the settings again.
