// Builds the storefront JS from storefront/src into extensions/irios-theme/assets/irios.js, the file the IRIOS Media
// app embed loads. One classic ES5 script, so it runs in any theme. The built file is committed: `shopify app deploy`
// uploads exactly what is in the repository.
import { build } from "esbuild";
import { readFileSync, writeFileSync } from "node:fs";

const out = new URL("../extensions/irios-theme/assets/irios.js", import.meta.url);

await build({
  entryPoints: [new URL("./src/index.mjs", import.meta.url).pathname],
  bundle: true,
  format: "iife",
  target: "es5",
  charset: "utf8",
  legalComments: "inline",
  minify: false,
  outfile: out.pathname,
});

const header = `/*
 * IRIOS Media for Shopify — the storefront JS.
 *
 * DO NOT EDIT: built from storefront/src (npm run build:storefront). Each part is a module of its own in that
 * folder: config, consent, context, scripts, session, events, cart, sensitive, revoke, search-ads, live-search, ad-info
 * and display.
 */
`;
writeFileSync(out, header + readFileSync(out, "utf8"));
