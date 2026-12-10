// Staff page and agent door: shop tools, the save queue, sign-in and MCP.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { adminTools } from "../netlify/lib/shop-admin.mjs";
import { draftQueue, QUIET_MS } from "../netlify/lib/shop-drafts.mjs";
import { orderTools } from "../netlify/lib/shop-orders.mjs";
import { readCatalogBlock, serializeCatalog } from "../netlify/lib/shop-catalog-edit.mjs";
import { handleAdminRequest } from "../netlify/lib/shop-admin-http.mjs";
import { handleMcpRequest } from "../netlify/lib/shop-mcp.mjs";
import { emptyStock } from "../netlify/lib/shop-core.mjs";
import { memoryStore } from "../scripts/memory-store.mjs";

const IMG = "assets/shop/aaaaaaaaaaaaaaaa.jpg";
const catalog = () => ({ checkoutEnabled: false, shippingPolicy: { type: "flat_rate" }, products: [
  { id: "mask", slug: "sleep-mask", brand: "Nap", name: "Sleep Mask", description: "Soft.", category: "Accessories", variants: [
    { id: "mask-fawn", name: "Fawn", sku: "NPSM-FAWN", image: IMG, priceCents: 4000, stock: null, availability: "coming_soon" },
    { id: "mask-blue", name: "Blue", sku: "", image: IMG, priceCents: 4000, stock: null, availability: "coming_soon" }] },
  { id: "oil", slug: "body-oil", brand: "Dandarah", name: "Body Oil", description: "", category: "Self-care", purchaseMode: "studio_only", variants: [
    { id: "oil-std", name: "Standard", sku: "DD-OIL", image: IMG, priceCents: 3000, stock: null, availability: "coming_soon" }] },
] });
const page = (c) => `<html><script type="application/json" id="retail-catalog-data">${serializeCatalog(c)}</script></html>`;
// A tiny JPEG header is enough for the photo check.
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]).toString("base64");
const env = { SHOP_ORIGIN: "https://floatarete.com", SHOP_STAFF_PASSWORD: "staff-password", SHOP_ADMIN_KEY: "k".repeat(40), SHOP_AGENT_KEY: "a".repeat(40), SHOP_ORDERS_ENABLED: "1", SHOP_MODE: "test" };
const staff = { role: "staff", name: "staff" };
const codex = { role: "agent", name: "codex" };

function fakeGithub(files, { conflicts = 0 } = {}) {
  let head = 1; const commits = [];
  return { commits, files, ready: () => true,
    async readLatest(paths) { return { head: String(head), files: Object.fromEntries(paths.map((p) => [p, files[p] ?? null])) }; },
    async commit({ head: base, text, binary, message }) {
      if (conflicts > 0) { conflicts--; head++; return { conflict: true }; }
      if (base !== String(head)) return { conflict: true };
      Object.assign(files, text); head++; commits.push({ text, binary, message });
      return { sha: `sha${head}` };
    } };
}
function harness({ stock, conflicts } = {}) {
  let clock = 1_800_000_000_000;
  const now = () => clock;
  const deployed = { catalog: catalog(), tax: { products: {} }, archive: { products: [] } };
  const inventory = stock || (() => { const s = emptyStock(deployed.catalog); return s; })();
  const store = memoryStore({ inventory });
  const github = fakeGithub({ "retail.html": page(deployed.catalog), "shop-tax.json": JSON.stringify(deployed.tax), "shop-archive.json": JSON.stringify(deployed.archive) }, { conflicts });
  const drafts = draftQueue({ store, github, now });
  const orders = orderTools({ store, stripe: null, env, now });
  const admin = { env, drafts, ...adminTools({ store, deployed, orders, drafts, now, guide: readFileSync("docs/SHOP-AGENT-GUIDE.md", "utf8") }) };
  // The site "rebuilds" with whatever GitHub has.
  const rebuild = () => Object.assign(deployed, { catalog: readCatalogBlock(github.files["retail.html"]), tax: JSON.parse(github.files["shop-tax.json"]), archive: JSON.parse(github.files["shop-archive.json"]) });
  return { admin, store, github, drafts, deployed, rebuild, tick: (ms) => { clock += ms; }, now };
}
const paidSale = (h, id = "cs_test_sale1", quantity = 1) => {
  const s = h.store.read("inventory");
  s.reservations["attempt-1"] = { status: "paid", sessionId: id, paidAt: h.now(), lines: [{ variantId: "mask-fawn", quantity, priceCents: 4000, name: "Sleep Mask", option: "Fawn", sku: "NPSM-FAWN" }] };
  return h.store.setJSON("inventory", s);
};

// ---------- Stock ----------
test("online count is the Boulevard count minus 1, unless Jen sells the last one", async () => {
  const h = harness();
  const set = (items) => h.admin.run("set_stock", { items }, codex);
  assert.equal((await set([{ sku: "NPSM-FAWN", boulevardCount: 3 }])).items[0].online, 2);
  assert.equal((await set([{ sku: "NPSM-FAWN", boulevardCount: 1 }])).items[0].online, 0);
  assert.equal((await set([{ sku: "NPSM-FAWN", sellLastUnit: true }])).items[0].online, 1);
  assert.equal((await set([{ sku: "NPSM-FAWN", sellLastUnit: false }])).items[0].online, 0);
  const product = await h.admin.run("get_product", { sku: "NPSM-FAWN" }, staff);
  assert.equal(product.options[0].boulevardCount, 1);
  assert.equal(product.options[0].countedBy, "codex");
});

test("stock changes refuse bad input and studio-only products, and preview saves nothing", async () => {
  const h = harness();
  const set = (items, extra = {}) => h.admin.run("set_stock", { items, ...extra }, codex);
  await assert.rejects(set([{ sku: "NOPE", boulevardCount: 2 }]), /No product option has the SKU/);
  await assert.rejects(set([{ sku: "NPSM-FAWN", boulevardCount: -1 }]), /whole number/);
  await assert.rejects(set([{ sku: "NPSM-FAWN", boulevardCount: 2.5 }]), /whole number/);
  await assert.rejects(set([{ sku: "DD-OIL", sellLastUnit: true }]), /studio only/);
  await assert.rejects(set([{ sku: "NPSM-FAWN" }]), /Say what to change/);
  const preview = await set([{ sku: "NPSM-FAWN", boulevardCount: 5 }], { preview: true });
  assert.equal(preview.items[0].online, 4);
  assert.equal(h.store.read("inventory").boulevardOnHand["mask-fawn"], undefined);
  const oil = await h.admin.run("set_stock", { items: [{ sku: "DD-OIL", boulevardCount: 4 }] }, codex);
  assert.ok(oil.saved);
  assert.equal((await h.admin.run("get_product", { sku: "DD-OIL" }, staff)).options[0].online, 0);
});

test("entering an online sale in Boulevard keeps the online count the same, and repeating it is harmless", async () => {
  const h = harness();
  await h.admin.run("set_stock", { items: [{ sku: "NPSM-FAWN", boulevardCount: 4 }] }, codex);
  await paidSale(h);
  await h.admin.run("set_stock", { items: [{ sku: "NPSM-FAWN", boulevardCount: 4 }] }, codex);
  assert.equal((await h.admin.run("get_product", { sku: "NPSM-FAWN" }, staff)).options[0].online, 2);
  const list = await h.admin.run("list_sales_to_enter_in_boulevard", {}, codex);
  assert.deepEqual(list.sales[0].items, [{ sku: "NPSM-FAWN", product: "Sleep Mask", option: "Fawn", quantity: 1 }]);
  const mark = () => h.admin.run("mark_sale_entered_in_boulevard", { orderId: "cs_test_sale1" }, codex);
  assert.deepEqual((await mark()).lines, [{ variantId: "mask-fawn", boulevardCount: 3, online: 2 }]);
  assert.deepEqual((await mark()).lines, [{ variantId: "mask-fawn", boulevardCount: 3, online: 2 }]);
  assert.equal((await h.admin.run("list_sales_to_enter_in_boulevard", {}, codex)).count, 0);
  const undo = await h.admin.run("mark_sale_entered_in_boulevard", { orderId: "cs_test_sale1", entered: false }, staff);
  assert.equal(undo.lines[0].boulevardCount, 4);
  const exact = await h.admin.run("mark_sale_entered_in_boulevard", { orderId: "cs_test_sale1", countsAfter: [{ sku: "NPSM-FAWN", boulevardCount: 7 }] }, codex);
  assert.deepEqual(exact.lines, [{ variantId: "mask-fawn", boulevardCount: 7, online: 6 }]);
  await assert.rejects(h.admin.run("mark_sale_entered_in_boulevard", { orderId: "cs_test_nosuch" }, codex), /Only paid online orders/);
});

// ---------- Product edits and the save queue ----------
test("a new product needs an uploaded photo and gets the shop rules by itself", async () => {
  const h = harness();
  const create = (input) => h.admin.run("create_product", input, codex);
  const base = { name: "Calm Oil", brand: "Dandarah", category: "Self-care", options: [{ priceCents: 2500, image: IMG.replace("aaaa", "bbbb") }] };
  await assert.rejects(create(base), /Upload it first/);
  const { image } = await h.admin.run("upload_photo", { base64: JPEG }, codex);
  await assert.rejects(h.admin.run("upload_photo", { base64: Buffer.from("not a photo at all, just some text that is long enough to pass the size check ".repeat(3)).toString("base64") }, codex), /not a JPEG/);
  const preview = await create({ ...base, options: [{ priceCents: 2500, image }], preview: true });
  assert.equal(preview.nothingWasSaved, true);
  assert.equal(preview.product.shopRule, "Studio only: not sold online");
  assert.equal((await h.admin.run("publish_status", {}, codex)).status, "live");
  const saved = await create({ ...base, options: [{ priceCents: 2500, image }] });
  assert.equal(saved.goesLiveInSeconds, QUIET_MS / 1000);
  const incense = await create({ name: "Incense Matches", brand: "Light", category: "Home & gifts", options: [{ priceCents: 1200, image }], preview: true });
  assert.equal(incense.product.shopRule, "Pickup only: cannot be shipped");
  const gel = await create({ name: "Antibacterial Gel", brand: "PAUME", category: "Self-care", options: [{ priceCents: 1800, image }], preview: true });
  assert.equal(gel.product.shopRule, "Ground shipping only");
  await assert.rejects(create({ name: "Sauce", brand: "Fly", category: "Pantry", options: [{ priceCents: 900, image }] }), /food tax type/);
  await assert.rejects(create({ ...base, name: "Cheap", options: [{ priceCents: 12.5, image }] }), /in cents/);
  await assert.rejects(create({ ...base, name: "Same SKU", options: [{ priceCents: 900, image, sku: "NPSM-FAWN" }] }), /already used/);
  // The new product can get its stock at once, before it is live.
  const listed = await h.admin.run("list_products", { search: "calm" }, staff);
  assert.equal(listed.products[0].liveOnSite, false);
  await h.admin.run("set_stock", { items: [{ optionId: listed.products[0].options[0].optionId, boulevardCount: 3 }] }, codex);
});

test("locked fields stay locked and archiving needs Jen's yes", async () => {
  const h = harness();
  const update = (changes) => h.admin.run("update_product", { productId: "mask", changes }, codex);
  await assert.rejects(update({ slug: "new-address" }), /cannot be changed/);
  await assert.rejects(update({ options: [{ optionId: "mask-fawn", sku: "OTHER" }] }), /locked/);
  await assert.rejects(update({ options: [{ optionId: "mask-fawn", purchaseMode: "online" }] }), /cannot change/);
  await assert.rejects(update({ name: "" }), /missing/);
  assert.ok((await update({ options: [{ optionId: "mask-blue", sku: "NPSM-BLUE" }] })).saved);
  await assert.rejects(h.admin.run("archive_product", { productId: "mask" }, codex), /Jen's decision/);
  assert.ok((await h.admin.run("archive_product", { productId: "mask", confirmedByJen: true, preview: true }, codex)).nothingWasSaved);
});

test("edits wait two quiet minutes, go to GitHub in one commit, and leave the queue once the site shows them", async () => {
  const h = harness();
  const { image } = await h.admin.run("upload_photo", { base64: JPEG }, staff);
  await h.admin.run("update_product", { productId: "mask", changes: { priceCents: 4500 } }, staff);
  await h.admin.run("update_product", { productId: "mask", changes: { options: [{ optionId: "mask-blue", image }] } }, staff);
  // Until it is live, everyone sees the new values.
  const before = await h.admin.run("get_product", { productId: "mask" }, codex);
  assert.equal(before.options[0].priceCents, 4500);
  assert.match(before.options[1].imageUrl, /shop-admin\?photo=/);
  assert.equal(before.hasWaitingChanges, true);
  assert.equal((await h.drafts.publishDue()).reason, "Nothing is due.");
  h.tick(QUIET_MS + 1);
  const sent = await h.drafts.publishDue();
  assert.equal(sent.published, true);
  assert.equal(h.github.commits.length, 1);
  assert.match(h.github.commits[0].message, /price to \$45\.00 \(staff\)/);
  assert.deepEqual(Object.keys(h.github.commits[0].binary), [image]);
  assert.equal(readCatalogBlock(h.github.files["retail.html"]).products[0].variants[0].priceCents, 4500);
  assert.equal((await h.admin.run("publish_status", {}, codex)).status, "publishing");
  await assert.rejects(h.admin.run("undo_change", { changeId: (await h.admin.run("publish_status", {}, codex)).publishingChanges[0].id }, staff), /on its way/);
  h.rebuild();
  assert.equal((await h.admin.run("publish_status", {}, codex)).status, "live");
  assert.equal((await h.admin.run("get_product", { productId: "mask" }, codex)).options[0].priceCents, 4500);
});

test("undo takes back a waiting edit, and a GitHub clash is retried", async () => {
  const h = harness({ conflicts: 1 });
  const first = await h.admin.run("update_product", { productId: "mask", changes: { name: "Silk Sleep Mask" } }, staff);
  h.tick(1000);
  assert.equal((await h.admin.run("undo_change", { changeId: first.changeId }, staff)).undone, "Changed Sleep Mask: name");
  h.tick(1000);
  assert.equal((await h.admin.run("get_product", { productId: "mask" }, staff)).name, "Sleep Mask");
  assert.equal((await h.admin.run("publish_status", {}, staff)).status, "live");
  await h.admin.run("update_product", { productId: "mask", changes: { description: "Very soft." } }, staff);
  h.tick(QUIET_MS + 1);
  assert.equal((await h.drafts.publishDue()).published, true);
  assert.equal(readCatalogBlock(h.github.files["retail.html"]).products[0].description, "Very soft.");
  const log = await h.admin.run("change_log", {}, staff);
  assert.deepEqual(log.changes.map((c) => c.tool), ["update_product", "undo_change", "update_product"]);
});

test("a failed GitHub save keeps the edit and tries again", async () => {
  const h = harness();
  h.github.commit = async () => { throw new Error("GitHub is down"); };
  await h.admin.run("update_product", { productId: "mask", changes: { priceCents: 4100 } }, staff);
  h.tick(QUIET_MS + 1);
  assert.equal((await h.drafts.publishDue()).published, false);
  const status = await h.admin.run("publish_status", {}, staff);
  assert.equal(status.status, "waiting");
  assert.match(status.retrying, /GitHub is down/);
  assert.equal(status.problem, null);
  assert.equal((await h.admin.run("get_product", { productId: "mask" }, staff)).options[0].priceCents, 4100);
});

test("undoing the edit that could not go live clears the retry message", async () => {
  const h = harness();
  h.github.commit = async () => { throw new Error("GitHub is down"); };
  const { changeId } = await h.admin.run("update_product", { productId: "mask", changes: { priceCents: 4100 } }, staff);
  h.tick(QUIET_MS + 1);
  await h.drafts.publishDue();
  await h.admin.run("undo_change", { changeId }, staff);
  let status = await h.admin.run("publish_status", {}, staff);
  assert.equal(status.status, "live");
  assert.equal(status.retrying, null);
  h.tick(3600000);
  await h.admin.run("update_product", { productId: "mask", changes: { description: "Soft." } }, staff);
  status = await h.admin.run("publish_status", {}, staff);
  assert.equal(status.status, "waiting");
  assert.equal(status.retrying, null);
});

test("edits never go to GitHub from a preview site", async () => {
  const h = harness();
  const drafts = draftQueue({ store: h.store, github: { ready: () => false } });
  assert.equal((await drafts.publishDue({ force: true })).published, false);
});

// ---------- Staff door ----------
const ask = (h, { method = "POST", url = "", body, cookie, origin = env.SHOP_ORIGIN } = {}) => handleAdminRequest(new Request(`https://floatarete.com/.netlify/functions/shop-admin${url}`, { method, headers: { "Content-Type": "application/json", ...(origin ? { Origin: origin } : {}), ...(cookie ? { Cookie: cookie } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), { admin: h.admin, env });

test("staff sign in with the password and get a 12-hour cookie that scripts cannot read", async () => {
  const h = harness();
  assert.equal((await ask(h, { url: "?action=login", body: { password: "wrong-password" } })).status, 401);
  const login = await ask(h, { url: "?action=login", body: { password: "staff-password" } });
  assert.equal(login.status, 200);
  const cookie = login.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly; SameSite=Strict; Max-Age=43200; Secure/);
  const session = cookie.split(";")[0];
  assert.equal((await (await ask(h, { method: "GET", url: "?action=me", cookie: session })).json()).signedIn, true);
  const dashboard = await ask(h, { body: { tool: "dashboard" }, cookie: session });
  assert.equal(dashboard.status, 200);
  assert.equal((await dashboard.json()).result.products.length, 2);
  assert.equal((await ask(h, { body: { tool: "dashboard" } })).status, 401);
  assert.equal((await ask(h, { body: { tool: "dashboard" }, cookie: "arete_staff=9999999999999.forged" })).status, 401);
  assert.equal((await ask(h, { body: { tool: "dashboard" }, cookie: session, origin: "https://evil.example" })).status, 403);
  // A new password signs everyone out.
  const changed = await handleAdminRequest(new Request("https://floatarete.com/.netlify/functions/shop-admin?action=me", { headers: { Cookie: session } }), { admin: h.admin, env: { ...env, SHOP_STAFF_PASSWORD: "new-password" } });
  assert.equal((await changed.json()).signedIn, false);
  // The session ends after 12 hours.
  const late = await handleAdminRequest(new Request("https://floatarete.com/.netlify/functions/shop-admin?action=me", { headers: { Cookie: session } }), { admin: h.admin, env, now: () => Date.now() + 13 * 3600 * 1000 });
  assert.equal((await late.json()).signedIn, false);
});

test("staff can sign in on a deploy preview, which has its own address", async () => {
  const h = harness();
  const preview = "https://deploy-preview-74--arete-float-wellness.netlify.app";
  const login = (origin) => handleAdminRequest(new Request(`${preview}/.netlify/functions/shop-admin?action=login`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body: JSON.stringify({ password: "staff-password" }) }), { admin: h.admin, env });
  assert.equal((await login(preview)).status, 200);
  assert.equal((await login("https://evil.example")).status, 403);
});

test("staff sign-in is closed until the password is set", async () => {
  const h = harness();
  const response = await handleAdminRequest(new Request("https://floatarete.com/.netlify/functions/shop-admin?action=login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: "" }) }), { admin: h.admin, env: { ...env, SHOP_STAFF_PASSWORD: "" } });
  assert.equal(response.status, 503);
});

// ---------- Agent door (MCP) ----------
const rpc = (h, message, { key = env.SHOP_AGENT_KEY, origin } = {}) => handleMcpRequest(new Request("https://floatarete.com/.netlify/functions/shop-mcp", { method: "POST", headers: { "Content-Type": "application/json", ...(key ? { Authorization: `Bearer ${key}` } : {}), "X-Agent-Name": "Codex!", ...(origin ? { Origin: origin } : {}) }, body: typeof message === "string" ? message : JSON.stringify(message) }), { admin: h.admin, env });

test("agents need the key, and get the same tools minus the staff-only ones", async () => {
  const h = harness();
  assert.equal((await rpc(h, { jsonrpc: "2.0", id: 1, method: "ping" }, { key: null })).status, 401);
  assert.equal((await rpc(h, { jsonrpc: "2.0", id: 1, method: "ping" }, { key: "b".repeat(40) })).status, 401);
  assert.equal((await rpc(h, { jsonrpc: "2.0", id: 1, method: "ping" }, { origin: "https://evil.example" })).status, 403);
  const init = await (await rpc(h, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18" } })).json();
  assert.equal(init.result.protocolVersion, "2025-06-18");
  assert.match(init.result.instructions, /read_me_first/);
  assert.equal((await rpc(h, { jsonrpc: "2.0", method: "notifications/initialized" })).status, 202);
  const list = await (await rpc(h, { jsonrpc: "2.0", id: 2, method: "tools/list" })).json();
  const names = list.result.tools.map((t) => t.name);
  assert.equal(names[0], "read_me_first");
  assert.ok(!names.includes("dashboard") && !names.includes("send_test_emails"));
  assert.equal(list.result.tools.find((t) => t.name === "archive_product").annotations.destructiveHint, true);
  const hidden = await (await rpc(h, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "dashboard", arguments: {} } })).json();
  assert.equal(hidden.result.isError, true);
  const call = await (await rpc(h, { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "set_stock", arguments: { items: [{ sku: "NPSM-FAWN", boulevardCount: 2 }] } } })).json();
  assert.equal(call.result.isError, false);
  assert.equal(call.result.structuredContent.items[0].online, 1);
  const bad = await (await rpc(h, { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "set_stock", arguments: { items: [{ sku: "NOPE", boulevardCount: 2 }] } } })).json();
  assert.equal(bad.result.isError, true);
  assert.match(bad.result.content[0].text, /^Error: No product option has the SKU/);
  assert.equal((await rpc(h, "{not json")).status, 400);
  const log = await h.admin.run("change_log", {}, staff);
  assert.equal(log.changes[0].by, "codex");
});

test("the agent guide explains every tool", () => {
  const guide = readFileSync("docs/SHOP-AGENT-GUIDE.md", "utf8");
  for (const tool of harness().admin.tools) assert.ok(guide.includes(`\`${tool.name}\``), `${tool.name} is missing from docs/SHOP-AGENT-GUIDE.md`);
});

// ---------- The page itself ----------
test("the staff page is private, and the old orders address points to it", () => {
  assert.match(readFileSync("admin.html", "utf8"), /<meta name="robots" content="noindex,nofollow">/);
  const redirects = readFileSync("_redirects", "utf8");
  assert.match(redirects, /^\/admin\s+\/admin\.html\s+200$/m);
  assert.match(redirects, /^\/orders\.html\s+\/admin\s+301$/m);
  const toml = readFileSync("netlify.toml", "utf8");
  assert.match(toml, /for = "\/admin\*"[\s\S]*?X-Robots-Tag = "noindex, nofollow"/);
  assert.match(toml, /"shop-archive\.json", "docs\/SHOP-AGENT-GUIDE\.md"/);
  assert.match(readFileSync("scripts/build.mjs", "utf8"), /"shop-archive\.json",\n\]\);/);
  // The page must never keep secrets in the browser.
  assert.doesNotMatch(readFileSync("admin.js", "utf8"), /localStorage|sessionStorage|document\.cookie/);
});

// ---------- GitHub ----------
import { githubFiles } from "../netlify/lib/shop-github.mjs";
test("GitHub saves are one commit on main, refuse to overwrite a newer commit, and run only on the live site", async () => {
  const calls = [];
  const answers = { "GET /git/ref/heads/main": { object: { sha: "head1" } }, "GET /git/commits/head1": { tree: { sha: "tree1" } }, "POST /git/blobs": { sha: "blob1" }, "POST /git/trees": { sha: "tree2" }, "POST /git/commits": { sha: "commit2" } };
  let refStatus = 200;
  const fetchImpl = async (url, options) => {
    const path = url.replace("https://api.github.com/repos/squid-baby/Arete-website", "").replace(/\?.*/, "");
    calls.push({ method: options.method, path, body: options.body && JSON.parse(options.body), auth: options.headers.Authorization });
    if (path.startsWith("/contents/")) return path === "/contents/missing.json" ? new Response("", { status: 404 }) : new Response("file text");
    if (path === "/git/refs/heads/main") return new Response("{}", { status: refStatus });
    return new Response(JSON.stringify(answers[`${options.method} ${path}`]));
  };
  const github = githubFiles({ env: { SHOP_GITHUB_TOKEN: "token", CONTEXT: "production" }, fetchImpl });
  assert.equal(github.ready(), true);
  assert.equal(githubFiles({ env: { SHOP_GITHUB_TOKEN: "token", CONTEXT: "deploy-preview" } }).ready(), false);
  assert.deepEqual(await github.readLatest(["retail.html", "missing.json"]), { head: "head1", files: { "retail.html": "file text", "missing.json": null } });
  assert.deepEqual(await github.commit({ head: "head1", text: { "retail.html": "new" }, binary: { "assets/shop/aaaaaaaaaaaaaaaa.jpg": Buffer.from("photo") }, message: "Shop dashboard: test" }), { sha: "commit2" });
  const tree = calls.find((c) => c.path === "/git/trees").body;
  assert.equal(tree.base_tree, "tree1");
  assert.deepEqual(tree.tree.map((t) => t.path), ["retail.html", "assets/shop/aaaaaaaaaaaaaaaa.jpg"]);
  assert.deepEqual(calls.find((c) => c.method === "PATCH").body, { sha: "commit2", force: false });
  assert.ok(calls.every((c) => c.auth === "Bearer token"));
  refStatus = 422;
  assert.deepEqual(await github.commit({ head: "head1", text: { "retail.html": "new" }, message: "x" }), { conflict: true });
  refStatus = 401;
  await assert.rejects(github.commit({ head: "head1", text: { "retail.html": "new" }, message: "x" }), /SHOP_GITHUB_TOKEN/);
});

// ---------- Fixes from the first review ----------
test("two edits to one field in one commit count as live, and the dashboard shows the newest", async () => {
  const h = harness();
  await h.admin.run("update_product", { productId: "mask", changes: { priceCents: 4100 } }, staff);
  await h.admin.run("update_product", { productId: "mask", changes: { priceCents: 4500 } }, staff);
  h.tick(QUIET_MS + 1);
  await h.drafts.publishDue();
  h.rebuild();
  assert.equal((await h.admin.run("publish_status", {}, staff)).status, "live");
  assert.equal((await h.admin.run("get_product", { productId: "mask" }, staff)).options[0].priceCents, 4500);
});

test("an edit that no longer fits the website is reported, not shown as live", async () => {
  const h = harness();
  await h.admin.run("update_product", { productId: "mask", changes: { priceCents: 4100 } }, staff);
  // Someone removes the product by hand meanwhile.
  const c = catalog(); c.products = c.products.filter((p) => p.id !== "mask");
  h.github.files["retail.html"] = page(c);
  h.tick(QUIET_MS + 1);
  await h.drafts.publishDue();
  const status = await h.admin.run("publish_status", {}, staff);
  assert.match(status.problem, /Not saved to the website: Changed Sleep Mask: price to \$41\.00/);
  assert.equal(status.publishingChanges.length + status.waitingChanges.length, 0);
});

test("a publish run that stopped before its commit puts the edits back in the queue", async () => {
  const h = harness();
  await h.admin.run("update_product", { productId: "mask", changes: { priceCents: 4100 } }, staff);
  h.tick(QUIET_MS + 1);
  h.github.readLatest = () => new Promise(() => {}); // never answers, like a stopped run
  h.drafts.publishDue();
  await new Promise((r) => setTimeout(r, 10));
  assert.equal((await h.admin.run("publish_status", {}, staff)).status, "publishing");
  h.tick(6 * 60 * 1000);
  assert.equal((await h.admin.run("publish_status", {}, staff)).status, "waiting");
});

test("a stock count is not saved over a newer count", async () => {
  const h = harness();
  await h.admin.run("set_stock", { items: [{ sku: "NPSM-FAWN", boulevardCount: 4 }] }, staff);
  await h.admin.run("set_stock", { items: [{ sku: "NPSM-FAWN", boulevardCount: 10 }] }, codex);
  await assert.rejects(h.admin.run("set_stock", { items: [{ sku: "NPSM-FAWN", boulevardCount: 5, expectedCount: 4 }] }, staff), /changed to 10 meanwhile/);
  assert.equal(h.store.read("inventory").boulevardOnHand["mask-fawn"], 10);
  assert.ok((await h.admin.run("set_stock", { items: [{ sku: "NPSM-FAWN", boulevardCount: 11, expectedCount: 10 }] }, staff)).saved);
  assert.ok((await h.admin.run("set_stock", { items: [{ sku: "NPSM-BLUE-NONE", boulevardCount: 1 }] }, staff).catch((e) => e)).message);
  assert.ok((await h.admin.run("set_stock", { items: [{ optionId: "mask-blue", boulevardCount: 1, expectedCount: null }] }, staff)).saved);
});

test("edits keep shop rules, price ranges and unique SKUs", async () => {
  const h = harness();
  const { image } = await h.admin.run("upload_photo", { base64: JPEG }, staff);
  await assert.rejects(h.admin.run("update_product", { productId: "mask", changes: { addOptions: [{ name: "Red", sku: "DUP-1", image }, { name: "Green", sku: "DUP-1", image }] } }, staff), /same SKU is used twice/);
  await assert.rejects(h.admin.run("update_product", { productId: "mask", changes: { options: [{ optionId: "mask-blue", sku: "DUP-2" }], addOptions: [{ name: "Red", sku: "DUP-2", image }] } }, staff), /same SKU is used twice/);
  const preview = await h.admin.run("update_product", { productId: "mask", changes: { brand: "Dandarah" }, preview: true }, staff);
  assert.equal(preview.product.shopRule, "Studio only: not sold online");
  // A product with a price range but no option price keeps its range.
  const { applyChange } = await import("../netlify/lib/shop-catalog-edit.mjs");
  const docs = { catalog: { products: [{ id: "orn", slug: "orn", brand: "Dandarah", name: "Ornaments", category: "Home & gifts", priceRangeCents: [2500, 4400], variants: [{ id: "orn-1", name: "Assorted", sku: "", image: IMG, priceCents: null }] }] }, tax: { products: {} }, archive: { products: [] } };
  assert.deepEqual(applyChange(docs, { kind: "update", productId: "orn", changes: { description: "Glass." } }).catalog.products[0].priceRangeCents, [2500, 4400]);
});

// ---------- Fixes from the second review ----------
test("editing and then archiving one product in one commit counts as live", async () => {
  const h = harness();
  await h.admin.run("update_product", { productId: "mask", changes: { priceCents: 4100 } }, staff);
  await h.admin.run("archive_product", { productId: "mask", confirmedByJen: true }, staff);
  h.tick(QUIET_MS + 1);
  await h.drafts.publishDue();
  h.rebuild();
  assert.equal((await h.admin.run("publish_status", {}, staff)).status, "live");
  assert.equal(h.deployed.archive.products[0].id, "mask");
});

test("a dropped-edit message stays until staff hide it, and bad input gets a clear message", async () => {
  const h = harness();
  await h.admin.run("update_product", { productId: "mask", changes: { priceCents: 4100 } }, staff);
  const c = catalog(); c.products = c.products.filter((p) => p.id !== "mask");
  h.github.files["retail.html"] = page(c);
  h.tick(QUIET_MS + 1);
  await h.drafts.publishDue();
  await h.admin.run("update_product", { productId: "oil", changes: { description: "Warm." } }, staff);
  assert.match((await h.admin.run("publish_status", {}, staff)).problem, /Not saved to the website/);
  await h.admin.run("clear_publish_problem", {}, staff);
  assert.equal((await h.admin.run("publish_status", {}, staff)).problem, null);
  await assert.rejects(h.admin.run("clear_publish_problem", {}, codex), /Unknown tool/);
  await assert.rejects(h.admin.run("update_product", { productId: "mask", changes: { addOptions: "Red" } }, staff), /addOptions must list/);
  await assert.rejects(h.admin.run("set_stock", { items: [{ sku: "NPSM-FAWN", boulevardCount: 2, expectedCount: "3" }] }, staff), /expectedCount must be a whole number/);
});

test("a dropped-edit notice survives a failed send and a second drop", async () => {
  const h = harness();
  const drop = async (productId) => {
    await h.admin.run("update_product", { productId, changes: { description: `New ${productId}` } }, staff);
    const c = readCatalogBlock(h.github.files["retail.html"]); c.products = c.products.filter((p) => p.id !== productId);
    h.github.files["retail.html"] = page(c);
    h.tick(QUIET_MS + 1);
    await h.drafts.publishDue();
  };
  await drop("mask");
  await h.admin.run("update_product", { productId: "oil", changes: { name: "Warm Body Oil" } }, staff);
  const commit = h.github.commit; h.github.commit = async () => { throw new Error("GitHub is down"); };
  h.tick(QUIET_MS + 1); await h.drafts.publishDue();
  let status = await h.admin.run("publish_status", {}, staff);
  assert.match(status.problem, /Sleep Mask/);
  assert.match(status.retrying, /GitHub is down/);
  h.github.commit = commit; h.tick(61000); await h.drafts.publishDue();
  status = await h.admin.run("publish_status", {}, staff);
  assert.match(status.problem, /Sleep Mask/);
  assert.equal(status.retrying, null);
  h.rebuild();
  await drop("oil");
  assert.match((await h.admin.run("publish_status", {}, staff)).problem, /Sleep Mask[\s\S]*Warm Body Oil/);
});
