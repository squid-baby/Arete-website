// Reads a Boulevard "Sales Summary" (an exported CSV, or the page copied and
// pasted) and finds the numbers the owners page needs. It saves nothing: the
// owners check the numbers first.
//
// The report has parts: Sales Category (what was sold), Payment Method (how it
// was paid) and Payment Processing. The same words mean different things in
// each: "Gift Cards" sold is money owed, "Gift Card" as payment is no new money.
//   https://intercom.help/joinboulevard/en/articles/5941511-sales-summary
import { ShopError } from "./shop-core.mjs";
import { addDays } from "./owners-summary.mjs";

const PARTS = { "sales category": "sales", "sales categories": "sales", "payment method": "payments", "payment methods": "payments", "payment processing": "processing" };
const ROWS = {
  sales: { "gift cards": "soldAhead", "gift card": "soldAhead", "account credit": "soldAhead", packages: "soldAhead", tax: "taxTips", taxes: "taxTips", "sales tax": "taxTips", tips: "taxTips", tip: "taxTips", gratuity: "taxTips", services: null, products: null, "membership plans": null, memberships: null, "services redeemed with vouchers": null, fees: null },
  payments: { card: "newMoney", "credit card": "newMoney", cash: "newMoney", check: "newMoney", other: "newMoney", voucher: "redeemed", vouchers: "redeemed", "account credit": "redeemed", "gift card": "redeemed", "gift cards": "redeemed" },
  processing: { card: null, "card fees": null },
};
// Words that appear in one part only tell which part a report without
// headings is in.
const TELLS = { services: "sales", products: "sales", tax: "sales", taxes: "sales", "sales tax": "sales", tips: "sales", packages: "sales", "membership plans": "sales", "gift cards": "sales", cash: "payments", voucher: "payments", vouchers: "payments", "gift card": "payments", "card fees": "processing" };
const KNOWN = new Set(Object.values(ROWS).flatMap(Object.keys));

const plain = (cell) => cell.toLowerCase().replace(/[:*▲▼↑↓]/g, "").replace(/\s+/g, " ").trim();
const AMOUNT = /^\(?-?\s*\$?\s*-?[\d,]*\.?\d+\)?$/;
export function cents(cell) {
  const text = String(cell).trim();
  if (!AMOUNT.test(text)) return null;
  const value = Math.round(Number(text.replace(/[^\d.]/g, "")) * 100);
  return /[(-]/.test(text) ? -value : value;
}

function splitLine(line) {
  if (line.includes("\t")) return line.split("\t");
  if (cents(line) !== null) return [line]; // an amount alone, such as $1,200.00
  if (!line.includes(",") || /^[^",]*\s\(?-?\$?[\d,]+(\.\d+)?\)?$/.test(line)) {
    const found = line.match(/^(.*?)[\s:]+(\(?-?\s?\$?[\d,]*\.?\d+\)?)$/);
    return found ? [found[1], found[2]] : [line];
  }
  return [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map((m) => m[1].replace(/^"|"$/g, "").replace(/""/g, '"'));
}

// Dates in the report, as YYYY-MM-DD, to catch a report for another week.
function datesIn(text) {
  const iso = [...text.matchAll(/\b(20\d\d)-(\d\d)-(\d\d)\b/g)].map((m) => m[0]);
  const us = [...text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(20\d\d)\b/g)].map((m) => `${m[3]}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`);
  return [...iso, ...us].sort();
}

export function readReport(text, week) {
  if (typeof text !== "string" || !text.trim()) throw new ShopError("Paste the report or choose its file first.");
  if (text.length > 200000) throw new ShopError("That file is too large for a Sales Summary. Export the Sales Summary for one week.");
  const rows = text.replace(/^\uFEFF/, "").split(/\r?\n/).map((line) => splitLine(line).map((c) => c.trim())).filter((r) => r.some(Boolean));
  const numbers = {}, lines = [], unclear = [];
  let part = null, amountColumn = -1;

  const take = (label, value) => {
    if (TELLS[label] && !(part && label in ROWS[part])) part = TELLS[label];
    if (!part && label === "card") part = "payments";
    // Without headings, a second "Card" is the Payment Processing row.
    if (part === "payments" && label === "card" && lines.some((l) => l.label === "card")) part = "processing";
    if (!part) { unclear.push({ label, cents: value }); return; }
    const key = ROWS[part][label];
    if (key === undefined) { unclear.push({ label, cents: value }); return; }
    if (!key) return;
    numbers[key] = (numbers[key] || 0) + value;
    lines.push({ label, part, key, cents: value });
  };

  for (let i = 0; i < rows.length; i++) {
    const cells = rows[i], words = cells.map(plain);
    const heading = words.find((w) => w in PARTS);
    if (heading) {
      part = PARTS[heading];
      const column = words.findLastIndex((w) => /^(net|total|amount)\b/.test(w));
      if (column >= 0) amountColumn = column;
    }
    const at = words.findIndex((w) => KNOWN.has(w));
    if (at < 0) {
      const column = words.findLastIndex((w) => /^(net|total|amount)\b/.test(w));
      if (column > 0 && cells.every((c) => cents(c) === null)) amountColumn = column;
      continue;
    }
    let value = amountColumn > at ? cents(cells[amountColumn] || "") : null;
    if (value === null) value = cells.slice(at + 1).map(cents).findLast((v) => v !== null) ?? null;
    // Copied from the screen, a name and its amount can be on two lines.
    if (value === null && rows[i + 1]?.every((c) => cents(c) !== null)) value = cents(rows[++i].at(-1));
    if (value !== null) take(words[at], value);
  }
  if (!lines.length) throw new ShopError("No Boulevard Sales Summary lines were found. Use the Sales Summary report, with its Sales Category and Payment Method parts.");

  const warnings = [];
  if (!lines.some((l) => l.part === "payments")) warnings.push("The Payment Method part is missing, so New money in is not filled in.");
  // A part that was in the report with no such row means zero, not unknown.
  else for (const key of ["newMoney", "redeemed"]) numbers[key] ??= 0;
  if (!lines.some((l) => l.part === "sales")) warnings.push("The Sales Category part is missing, so Sold for later and Sales tax and tips are not filled in.");
  else for (const key of ["soldAhead", "taxTips"]) numbers[key] ??= 0;
  for (const row of unclear) warnings.push(`“${row.label}” was not counted: it is not clear which part of the report it is in.`);
  const dates = datesIn(text);
  if (week && dates.length && (dates[0] < week || dates.at(-1) > addDays(week, 6))) warnings.push(`The dates in this report (${dates[0]} to ${dates.at(-1)}) are not all inside this week.`);
  return { numbers, lines, warnings };
}
