// Runs Shopify Theme Check on the theme app extension. Fails on errors; warnings are printed only.
// (The preconnect to the IRIOS Media domain is reported as RemoteAsset: it is intended, ads start sooner with it.)
import { themeCheckRun } from "@shopify/theme-check-node";
import { resolve } from "node:path";

const root = resolve("extensions/irios-theme");
const { offenses } = await themeCheckRun(root, undefined, () => {});
const ERROR = 0;
for (const o of offenses) {
  const level = o.severity === ERROR ? "error" : "warning";
  console.log(`${o.uri.split("/extensions/")[1]}:${o.start.line + 1} ${level} [${o.check}] ${o.message}`);
}
process.exit(offenses.some((o) => o.severity === ERROR) ? 1 : 0);
