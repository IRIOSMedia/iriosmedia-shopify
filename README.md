# IRIOS Media for Shopify

This is the Shopify app that connects a Shopify store with IRIOS Media, a retail media network. A retail media
network lets brands advertise inside a retailer's online store. With this app, your store can:

- send shopper events (what shoppers view, search and add to the cart) to IRIOS Media, only with their consent;
- show Sponsored Products, which are ads that look like normal products in the search results;
- show display ads, with an image or a video, in your collection and product pages or wherever you place them;
- offer push notifications from brands.

IRIOS Media hosts the app: you install it from a link, and there is nothing to deploy or keep up to date on your side.
New versions reach your store automatically.

## Setup checklist

1. **Get your IRIOS Media details.** IRIOS Media gives you your **IRIOS Media domain** (for example
   `yourstore.iriosmedia.online`), your **Store ID** and the **ad units** of your store (an ID and an auth for each).
2. **Install the app** from the link IRIOS Media sends you, and accept the permissions it asks for
   ([Permissions](#permissions)).
3. **Turn on the app embed.** In Shopify, go to **Online Store → Themes → Customize → App embeds** and switch on
   **IRIOS Media**. Without it, nothing reaches your storefront.
4. **Fill in the settings** in **Apps → IRIOS Media** ([Settings](#settings)) and save. Until you enable IRIOS Media
   and fill in the domain and the Store ID, your store stays exactly as it was.
5. **Create the sync service key** in the **Sync service** section of the same page and send it to IRIOS Media
   ([Purchases and customers](#purchases-and-customers)).
6. **Place your banners** that have no automatic position, such as the home page ones, with the **IRIOS Media
   banner** block ([Display](#display-image-and-video)).
7. **Check your storefront** ([Checking that it works](#checking-that-it-works)).

## Permissions

When you install the app, Shopify asks you to accept these permissions. This is what each one is for:

| Permission | What the app does with it |
|---|---|
| Read products and inventory | Knows which collections and products are sensitive, and tells IRIOS Media when a sale changes the stock of a product |
| Read online store navigation | Reads your main menu: its collections are the categories IRIOS Media uses to choose ads for each page |
| Read orders and customers | Gives IRIOS Media your paid orders and the customers who accepted its cookies. Emails and phone numbers are turned into a one-way code (hashed) inside the app before IRIOS Media reads them: names, emails, phones and addresses never reach IRIOS Media |
| App proxy | Serves the small storefront endpoints the app needs, under `/apps/irios` on your own domain |
| Storefront API (read published products and their stock) | Lets IRIOS Media read your catalog the same way your storefront shows it. This access cannot read orders or customers |
| Web pixels and customer events | Adds the app's web pixel to your checkout. It only notes in the shopper's browser that an order was placed, so the push notifications invitation can be shown after a purchase. It reads nothing about the shopper, sends nothing anywhere and only runs with the shopper's marketing consent |

Stores that installed version 1.0.0 are asked to accept the web pixel permission the next time they open the app.

## Settings

All the settings are in **Apps → IRIOS Media**, in English. They are validated when you save: if something is wrong,
nothing is saved and the page tells you what to fix.

### General

- **Enable IRIOS Media**: sends the shopper events to IRIOS Media (only with consent) and shows its ads. Without it,
  or without the IRIOS Media domain and the Store ID, the store stays exactly as without the app.
- **IRIOS Media domain** and **Store ID**: given by IRIOS Media.
- **Consent**: how the app knows whether a shopper accepts IRIOS Media's cookies. Pick the one that matches how your
  store asks for consent:
  - **Shopify customer privacy (cookie banner)**, the recommended one: the app reads the answer of Shopify's own cookie
    banner (marketing consent), so you don't need to do anything else. Use it if you use Shopify's banner or a
    consent app that reports to it.
  - **External consent platform**: your consent tool tells the app the shopper's answer by calling
    `window.IriosShopify.setConsent(true)` or `window.IriosShopify.setConsent(false)`. A call made before the app's
    script loads is not lost.
  - **Google Consent Mode v2**: your cookie banner sets Google Consent Mode v2, as most consent apps do (Google
    requires it for its own ads). Nothing else to do. The shopper consents when `ad_storage` is `granted` and neither
    `ad_user_data` nor `ad_personalization` is `denied` (a banner that doesn't set these two is judged by `ad_storage`
    alone). Until the shopper answers there is no consent. Only the shopper's answer (a consent `update`) withdraws
    consent: a default of `denied`, which many banners set again on every page before they apply the answer they
    kept, is not a withdrawal. If the shopper has several tabs of your store open, the answer they give in one tab
    applies to all of them within a second.
  - **Always (consent handled elsewhere)**: only if consent is collected and applied in another way.

Without consent, IRIOS Media gets no events and no identifiers, and the ads are chosen only by the page (contextual).

### Privacy

- **Sensitive categories**: collections whose pages and products may reveal something private about the shopper, such
  as health. On their pages no events are sent and ads are requested without identifiers, and orders with one of
  their products never reach IRIOS Media. Marking a collection includes every collection under it in your main menu.
  The list is collapsed: open it with **Show categories**, and use the search to find a collection.
- **Treat all searches as sensitive**: no search events, and search ads without identifiers. For example, for a
  pharmacy.

### Sponsored Products

- **Enable Sponsored Products**.
- **Search results positions**: where the sponsored products go in the search results (1 is the first result), each
  with its **Ad unit ID** and **Auth**. One ad unit can fill several positions.
- **Sponsored label**: the text above each sponsored product. Empty: "Sponsored", in your store's language.

Each sponsored product is shown with your theme's own product card, with the current price, and its normal result is
hidden so it doesn't appear twice. While the ads arrive, the results stay hidden for at most 1.5 seconds so they don't
jump.

### Display (Image and Video)

- **Enable Display**.
- **Placements**: each row is one ad unit of IRIOS Media.
  - **Tag**: the placement's name (lowercase letters, numbers, `-` or `_`). When you choose a position, the app
    proposes the name of its ad unit.
  - **Format**: Image or Video, as the ad unit in IRIOS Media.
  - **Device**: All, Desktop (768 px and wider) or Mobile. For a different ad on desktop and mobile in the same spot,
    add two rows, for example `plp-top` (Desktop) and `plp-top-mobile` (Mobile).
  - **Position**: where the app places it by itself: Category top, in grid, bottom or sidebar (sidebar only on
    desktop), or Product description or related products. **Manual only** places it only where you add the IRIOS
    Media banner block.
- **Grid: after product**: the product of the collection grid after which the "Category: in grid" placements go.

**Placing a banner by hand.** In the theme editor, add the **IRIOS Media banner** block to any section and write the
tag of a placement. Do this for the home page, which has no automatic positions because every home page is different:
for example, `home-main` under your main image, and `home-main-mobile` right next to it if you have a mobile version.
On pages the app does not recognise (pages, blogs, landing pages), choose the block's **Page type**: without it, no
ads are requested there.

A banner wider than its spot is scaled down to fit, never up. If IRIOS Media has no ad for a placement, it takes no
space.

### Push Notifications

Notifications from brands, for shoppers who subscribe in their browser. The browser asks the shopper for permission
only with consent, and never on a sensitive page.

- **Enable Push Notifications**, **Ad unit ID** and **Ad unit auth**: the push ad unit IRIOS Media gives you.
- **When to ask for permission**: **After a purchase** (on the first store page the shopper opens after buying) or
  **After a number of pages** of the visit.
- **Ask again after (days)**: only after a shopper says no. 0 asks on every visit.

The app serves the notification script (service worker) for you, at `/apps/irios/irios-sw.js` on your own domain:
there is nothing to upload to your theme. Give that path to IRIOS Media as your store's service worker.

**After a purchase** needs the app's web pixel, which the app turns on by itself when you open it. Shopify only runs
it with the shopper's marketing consent: with **External consent platform** or **Google Consent Mode**, use **After a
number of pages** if your consent platform does not pass its answer to Shopify's customer privacy.

### Sync service

The key IRIOS Media uses to read your purchases and customers ([Purchases and customers](#purchases-and-customers)).
It is shown only once, when you create it: copy it and send it to IRIOS Media with your shop address
(`yourstore.myshopify.com`). Creating a new key stops the previous one.

## Categories

IRIOS Media uses two kinds of categories, and the app takes each one from a different place:

- **The categories of your pages** are the collections of your **main menu** (the menu with the handle `main-menu`),
  as they are nested there. A collection page uses its path in the menu (for example, *Sports > Hockey*), and a product
  page uses the deepest menu collection the product is in. Brands can target their ads to these categories. A
  collection that is not in the menu is treated as a listing, not a category. When you change your menu, the app
  picks the change up by itself within an hour at most, or at once when you open the app.
- **The category of each product** is its **product category** in Shopify (the standard product taxonomy you choose in
  each product, for example *Health & Beauty > Health Care > Vitamins & Supplements*). A product without one is sent
  as *Uncategorized*.

## Purchases and customers

The app never sends purchases itself. IRIOS Media's sync service reads them from the app every few minutes, with the
key of the **Sync service** section, and sends each purchase once. What it reads:

- **Paid orders** (paid or partly refunded, not cancelled), with their amounts and lines. The amounts are in your
  store's currency, with and without tax. Customs duties and additional fees count as tax; tips are not a purchase of
  products and are left out of the total.
- **Only with consent**, the shopper's identifiers, hashed in the app (the SHA-256 of the normalised email and of the
  phone in international format), the browser's IRIOS Media ID and the country, region and postcode of the billing
  address. Without consent, the purchase is anonymous.
- **Never** an order with a product of a sensitive category.
- **Customers who said yes** to IRIOS Media while logged in, even if they haven't bought anything, with their hashed
  identifiers. A customer's latest answer counts: buying without accepting counts as a no.
- **Consent withdrawals**, so IRIOS Media erases that shopper's data. A customer who had said yes and then places an
  order without consent, for example from another browser where they never accepted the cookies, withdraws it too:
  the order is sent without identifiers and the app notes a withdrawal of that customer, so IRIOS Media erases them.

**Orders older than 60 days.** Shopify only lets apps read the orders of the last 60 days unless they ask for an extra
permission, which this app does not ask for. So IRIOS Media can only get your purchase history from the last 60 days
before you installed the app; everything from then on is read as it happens.

**Stock.** When an order is placed, the app tells IRIOS Media which products it took stock from (only their IDs), so a
product that runs out stops being advertised within seconds.

## Data and privacy

- **What the app stores:** your settings (in Shopify, attached to the app), and in its own database: your store's
  session with Shopify, each customer's latest answer about consent (only their Shopify customer ID), consent
  withdrawals (only hashed identifiers, deleted after 90 days) and the hash of the sync service key.
- **What it does not store:** names, emails, phones or addresses. The app reads emails and phones only to hash them,
  in memory. Shopify's order and customer notifications reach the app without the buyer's details.
- **Uninstalling:** Shopify tells the app, and 48 hours later asks it to erase everything about your store, which it
  does. A customer's erasure request deletes their answer.

## Limitations

- **Checkout:** Shopify's checkout and order confirmation pages are not part of your theme, so the app shows no ads
  there.
- **Several languages:** the storefront works in every language of your store, but the catalog sent to IRIOS Media is
  in one language for now.

## Checking that it works

1. Open your store in a private window and accept the cookies.
2. Add `?irios_debug=1` to the address and open the browser console: the app logs its version and the page it sees.
3. On a search results page, sponsored products show the label you chose. On a collection page, your placements show
   their ads, with "Sponsored" and an ⓘ button that explains why you see each ad.
4. If nothing shows, check that the **IRIOS Media** app embed is on, that IRIOS Media is enabled with its domain and
   Store ID, and that the page has a type the ads need (a product page needs its product in a menu collection).

## Themes other than Dawn and Horizon

The app works out of the box with Dawn and Horizon, Shopify's standard themes, and themes based on them. If your theme
names its parts differently, tell the app what each part is called in the settings of the **IRIOS Media** app embed
(theme editor). Each setting is a CSS selector; leave it empty to use the standard ones:

- **Product grid** and **Product item**: needed for Sponsored Products, which go inside the results, and for the
  placements in and around collection grids.
- **Product title** and **Product price**: where the sponsored card puts the product's name and price.
- **No results message**: where sponsored products go when a search has no results.
- **Category sidebar**, **Pagination**, **Product description** and **Related products**: only for the automatic
  Display positions. If you place your banners by hand, you don't need them.
- **Variant field**: the field of the product form that holds the chosen variant.

## Development

The app is built on Shopify's React Router app template. Its database is PostgreSQL, also in development, so what you
test is what runs in production. The app reads the connection string from `DATABASE_URL`; put it in a `.env` file at
the root of the repo (it is git-ignored). For example, with a local PostgreSQL in Docker:

```bash
docker run -d --name irios-shopify-db -e POSTGRES_USER=irios -e POSTGRES_PASSWORD=irios -e POSTGRES_DB=irios_shopify -p 5432:5432 postgres:17-alpine
echo 'DATABASE_URL=postgresql://irios:irios@localhost:5432/irios_shopify' > .env
npx prisma migrate deploy  # creates the tables
```

Then:

```bash
npm install
npm run dev                # with the Shopify CLI, against a development store
npm test                   # unit tests (vitest; the storefront script runs in jsdom with Dawn's markup)
npm run lint && npm run typecheck && npm run lint:theme
npm run build:storefront   # builds extensions/irios-theme/assets/irios.js from storefront/src
```

- `app/`: the app server (settings page, storefront endpoints under `/apps/irios`, sync feed and webhooks).
- `storefront/src/`: the storefront script, one module per part (consent, events, cart, Sponsored Products,
  Display…). The built file in the theme extension is committed.
- `extensions/irios-theme/`: the app embed and the banner block.

## License

MIT. See [LICENSE](LICENSE).
