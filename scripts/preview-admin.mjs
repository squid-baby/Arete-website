// The staff page and the agent door for the local preview, with sample data.
//
// Everything is in memory: the real shop's stock, orders and GitHub are never
// touched. Sample orders use made-up customers and real products. No email is
// sent. "Going live" is acted out: two quiet minutes after an edit, the edit
// is applied to an in-memory copy of retail.html, as the live site would do.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { emptyStock, recompute } from "../netlify/lib/shop-core.mjs";
import { orderTools } from "../netlify/lib/shop-orders.mjs";
import { draftQueue } from "../netlify/lib/shop-drafts.mjs";
import { adminTools } from "../netlify/lib/shop-admin.mjs";
import { readCatalogBlock } from "../netlify/lib/shop-catalog-edit.mjs";
import { memoryStore } from "./memory-store.mjs";

export const PREVIEW_PASSWORD = "preview-only";
export const PREVIEW_AGENT_KEY = "preview-agent-key-".padEnd(40, "x");

// A GitHub stand-in: holds the three files in memory. After a "commit", the
// "site" shows the new files 5 seconds later (the real rebuild takes ~1 minute).
function fakeGithub(files, deployed) {
  let head = 1;
  return {
    ready: () => true,
    async readLatest(paths) { return { head: String(head), files: Object.fromEntries(paths.map((p) => [p, files[p] ?? null])) }; },
    async commit({ head: base, text }) {
      if (base !== String(head)) return { conflict: true };
      Object.assign(files, text); head++;
      setTimeout(() => Object.assign(deployed, { catalog: readCatalogBlock(files["retail.html"]), tax: JSON.parse(files["shop-tax.json"]), archive: JSON.parse(files["shop-archive.json"]) }), 5000);
      return { sha: `preview-${head}` };
    },
  };
}

function sampleData(catalog, now) {
  const stock = emptyStock(catalog);
  const all = catalog.products.flatMap((p) => p.variants.map((v) => ({ p, v })));
  all.forEach(({ v }, i) => { stock.boulevardOnHand[v.id] = [2, 2, 3, 1, 0, 4, 2, 5, 1, 2][i % 10]; stock.countedAt = { ...stock.countedAt, [v.id]: new Date(now - (1 + (i % 3)) * 86400000).toISOString() }; stock.countedBy = { ...stock.countedBy, [v.id]: "codex" }; });
  const find = (text) => all.find(({ p, v }) => `${p.name} ${v.name}`.toLowerCase().includes(text)) || all[0];
  const line = (text, quantity) => { const { p, v } = find(text); return { variantId: v.id, quantity, priceCents: v.priceCents, name: p.name, option: p.variants.length > 1 ? v.name : "", sku: v.sku, image: v.image }; };
  const people = [
    ["cs_test_previewK7Q2MX4A", "Maya Torres", "pickup", "new", false, [line("fresh catch", 2), line("chili crunch", 1)], 1],
    ["cs_test_previewR3LP8WNE", "Devon Park", "shipping", "new", false, [line("sleep mask", 1)], 3],
    ["cs_test_previewB9DD2TQS", "Sam Rivera", "pickup", "ready", true, [line("fraser fir", 1), line("incense", 3)], 26],
    ["cs_test_previewH5ZC1KUV", "Priya Nair", "shipping", "shipped", true, [line("birdie 3.0", 1)], 72],
  ];
  const records = {};
  for (const [id, name, fulfillment, status, entered, lines, hoursAgo] of people) {
    const at = now - hoursAgo * 3600000;
    stock.reservations[`attempt-${id}`] = { status: "paid", lines, sessionId: id, paidAt: at, fulfillment, ...(entered ? { boulevardRecordedAt: new Date(at + 3600000).toISOString() } : {}) };
    records[`orders/${id}`] = {
      id, reference: id.slice(-8), createdAt: Math.floor(at / 1000), name, email: "sample@example.com", shippingName: name, fulfillment, status,
      address: fulfillment === "shipping" ? { line1: "412 Sample Street", city: "Durham", state: "NC", postal_code: "27701", country: "US" } : null,
      items: lines.map((l) => ({ name: l.name + (l.option ? ` · ${l.option}` : ""), quantity: l.quantity, total: l.priceCents * l.quantity })),
      total: lines.reduce((sum, l) => sum + l.priceCents * l.quantity, 0), subtotal: 0, discount: 0, shipping: 0, tax: 0,
      ...(status === "shipped" ? { carrier: "USPS", tracking: "9400111202067734" } : {}),
    };
    for (const kind of ["owner", "receipt", ...(status === "ready" ? ["ready"] : status === "shipped" ? ["shipped"] : [])]) records[`order-emails/${id}/${kind}`] = { status: "sent", sentAt: at };
  }
  stock.reservations["attempt-checkout-now"] = { status: "reserved", lines: [line("apr", 1)], expiresAt: now + 30 * 86400000 };
  recompute(stock, Object.keys(stock.available));
  return { inventory: stock, ...records };
}

export async function previewAdmin({ root, origin }) {
  const files = {};
  for (const name of ["retail.html", "shop-tax.json", "shop-archive.json"]) files[name] = await readFile(resolve(root, name), "utf8");
  const deployed = { catalog: readCatalogBlock(files["retail.html"]), tax: JSON.parse(files["shop-tax.json"]), archive: JSON.parse(files["shop-archive.json"]) };
  const store = memoryStore(sampleData(deployed.catalog, Date.now()));
  const env = { SHOP_ORIGIN: origin, SHOP_STAFF_PASSWORD: PREVIEW_PASSWORD, SHOP_ADMIN_KEY: "preview-admin-key-".padEnd(40, "x"), SHOP_AGENT_KEY: PREVIEW_AGENT_KEY, SHOP_ORDERS_ENABLED: "1", SHOP_EMAIL_ENABLED: "1", RESEND_API_KEY: "preview", SHOP_EMAIL_FROM: "Areté <preview@example.com>", SHOP_EMAIL_TEST_RECIPIENT: "sample@example.com", SHOP_MODE: "test", CONTEXT: "local-preview" };
  // Emails are not sent: this stands in for the email service.
  const fetchImpl = async () => new Response(JSON.stringify({ id: "preview-email" }), { status: 200 });
  const drafts = draftQueue({ store, github: fakeGithub(files, deployed) });
  const guide = await readFile(resolve(root, "docs/SHOP-AGENT-GUIDE.md"), "utf8");
  const tools = adminTools({ store, deployed, orders: orderTools({ store, stripe: null, env, fetchImpl }), drafts, guide });
  setInterval(() => drafts.publishDue().catch(() => {}), 5000).unref();
  return { env, drafts, ...tools };
}
