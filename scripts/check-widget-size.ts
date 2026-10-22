/**
 * Fails the build when widget.js grows past its budget. It loads on every page of
 * every customer's site, so its size is part of the product. Runs after the widget
 * build in `npm run build`.
 */
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const WIDGET_FILE = "dist/client/widget.js";
const BUDGET_KB = 60;

const gzippedBytes = gzipSync(readFileSync(WIDGET_FILE), { level: 9 }).length;
const gzippedKb = (gzippedBytes / 1024).toFixed(1);

if (gzippedBytes > BUDGET_KB * 1024) {
  console.error(`widget.js is ${gzippedKb} KB gzipped, over its ${BUDGET_KB} KB budget. Find what grew before raising the budget.`);
  process.exit(1);
}
console.log(`widget.js: ${gzippedKb} KB gzipped (budget ${BUDGET_KB} KB)`);
