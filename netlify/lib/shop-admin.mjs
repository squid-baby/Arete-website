// Every job the staff page and agents can do, in one place.
//
// Two doors call these tools:
//   functions/shop-admin.mjs  the staff page at /admin (staff password)
//   functions/shop-mcp.mjs    the MCP server for Codex and Claude (agent key)
// Both get the same checks and shop rules, because the rules live here and in
// shop-core.mjs / shop-catalog-edit.mjs, never in a door.
//
// Each tool: name, title, description (written for an agent to read), input
// schema, readOnly, and run(input, who).
import { ShopError, emptyStock, inventoryDeductions, keepBackFor, setStockCounts, recordSaleInBoulevard, variantIndex } from "./shop-core.mjs";
import { CATEGORIES, FOOD_TAX_TYPES, photoPath, prepareArchive, prepareCreate, prepareUpdate, applyChange, ruleLabel, describeChange } from "./shop-catalog-edit.mjs";
import { OrderError } from "./shop-orders.mjs";

const SITE = "https://floatarete.com";
const PHOTO_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX_PHOTO_BYTES = 3 * 1024 * 1024;

function sniffPhoto(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP") return "image/webp";
  return null;
}
const asError = (error) => error instanceof OrderError ? new ShopError(error.message, error.status) : error;

// deployed: { catalog, tax, archive } as the running site has them.
export function adminTools({ store, deployed, orders, drafts, now = Date.now, guide = "" }) {
  async function stockNow() {
    const entry = await store.getWithMetadata("inventory", { type: "json", consistency: "strong" });
    return entry?.data || emptyStock(deployed.catalog);
  }
  async function current() {
    const [queue, stock, photos] = await Promise.all([drafts.state(deployed), stockNow(), drafts.photoPaths()]);
    return { queue, stock, photos, docs: queue.docs };
  }
  const imageUrl = (path, photos) => photos.has(path) ? `/.netlify/functions/shop-admin?photo=${path.split("/").pop()}` : `/${path}`;

  function optionView(product, variant, stock, live) {
    const deductions = inventoryDeductions(stock);
    return {
      optionId: variant.id, name: variant.name, sku: variant.sku || "", priceCents: variant.priceCents, image: variant.image,
      boulevardCount: Number.isInteger(stock.boulevardOnHand?.[variant.id]) ? stock.boulevardOnHand[variant.id] : null,
      keepBack: keepBackFor(stock, variant.id), sellLastUnit: keepBackFor(stock, variant.id) === 0,
      online: product.purchaseMode === "studio_only" || !live ? 0 : stock.available?.[variant.id] || 0,
      inCheckoutNow: deductions.held[variant.id] || 0, paidNotInBoulevard: deductions.paidNotRecorded[variant.id] || 0,
      countedAt: stock.countedAt?.[variant.id] || null, countedBy: stock.countedBy?.[variant.id] || null,
    };
  }
  function productView({ docs, stock, queue, photos }, product) {
    const live = deployed.catalog.products.some((p) => p.id === product.id);
    return {
      productId: product.id, name: product.name, brand: product.brand, category: product.category, description: product.description,
      webAddress: `${SITE}/shop/${product.slug}`, shopRule: ruleLabel(product), foodTaxType: docs.tax.products?.[product.id]?.code || null,
      liveOnSite: live, hasWaitingChanges: queue.changes.some((c) => c.status === "waiting" && c.productId === product.id),
      options: product.variants.map((v) => ({ ...optionView(product, v, stock, live), imageUrl: imageUrl(v.image, photos) })),
    };
  }
  function findOption(docs, { sku, optionId }) {
    const all = docs.catalog.products.flatMap((p) => p.variants.map((v) => ({ p, v })));
    const found = optionId ? all.find((x) => x.v.id === optionId) : sku ? all.find((x) => x.v.sku === String(sku).trim()) : null;
    if (!found) throw new ShopError(optionId ? `No product option has the ID "${optionId}".` : sku ? `No product option has the SKU "${sku}". Use list_products to check the SKU.` : "Give sku or optionId.", 404);
    return found;
  }
  function publishView(queue) {
    return { status: queue.status, secondsUntilLive: queue.secondsLeft, waitingChanges: queue.changes.filter((c) => c.status === "waiting"), publishingChanges: queue.changes.filter((c) => c.status === "publishing"), failedChanges: queue.changes.filter((c) => c.status === "failed"), problem: queue.lastError };
  }
  async function log(who, tool, summary) {
    const at = now();
    await store.setJSON(`admin-log/${String(at).padStart(15, "0")}-${Math.random().toString(36).slice(2, 8)}`, { at: new Date(at).toISOString(), by: who.name, tool, summary });
  }
  async function editProduct(prepare, input, who, tool) {
    const state = await current();
    const knownImages = new Set([...state.docs.catalog.products, ...state.docs.archive.products].flatMap((p) => p.variants.map((v) => v.image)).concat([...state.photos]));
    const edit = prepare(state.docs, input, knownImages);
    const after = applyChange(state.docs, edit);
    const product = after.catalog.products.find((p) => p.id === edit.productId);
    const summary = describeChange(edit, state.docs.catalog);
    if (input.preview) return { preview: true, wouldDo: summary, ...(product ? { product: productView({ ...state, docs: after }, product) } : {}), nothingWasSaved: true };
    const staged = await drafts.stage(edit, who.name, state.docs.catalog);
    await log(who, tool, summary);
    return { saved: true, ...staged, productId: edit.productId, ...(edit.kind === "create" ? { webAddress: `${SITE}/shop/${edit.product.slug}`, note: "Online stock is 0 until you send its Boulevard count with set_stock." } : {}) };
  }
  async function orderList() {
    const [list, stock, state] = await Promise.all([orders.list().catch((e) => { throw asError(e); }), stockNow(), current()]);
    const variants = variantIndex(state.docs.catalog);
    const bySession = new Map(Object.values(stock.reservations).filter((r) => r.sessionId).map((r) => [r.sessionId, r]));
    return list.map((order) => {
      const reservation = bySession.get(order.id);
      return {
        orderId: order.id, reference: order.reference, placedAt: new Date(order.createdAt * 1000).toISOString(), customerName: order.name, email: order.email,
        address: order.address, fulfillment: order.fulfillment, status: order.status, pendingEmail: order.pendingUpdate || null,
        enteredInBoulevard: Boolean(reservation?.boulevardRecordedAt), canMarkEnteredInBoulevard: reservation?.status === "paid",
        items: reservation ? reservation.lines.map((l) => ({ name: l.name, option: l.option, sku: l.sku || "", quantity: l.quantity, imageUrl: variants.get(l.variantId) ? imageUrl(variants.get(l.variantId).image, state.photos) : null })) : order.items.map((i) => ({ name: i.name, quantity: i.quantity })),
        totalCents: order.total, tracking: order.tracking || "", carrier: order.carrier || "", emails: order.emails,
      };
    });
  }
  const stockInput = (docs, items) => {
    if (!Array.isArray(items) || !items.length || items.length > 200) throw new ShopError("Send items: a list of 1 to 200 options, each with sku (or optionId) and boulevardCount and/or sellLastUnit.");
    const counts = {}, keepBack = {}, expected = {}, names = [];
    for (const item of items) {
      const { p, v } = findOption(docs, item || {});
      if (p.purchaseMode === "studio_only" && item.sellLastUnit) throw new ShopError(`${p.name} is studio only and is never sold online.`);
      if (item.boulevardCount !== undefined) counts[v.id] = item.boulevardCount;
      if (item.expectedCount !== undefined) {
        if (item.expectedCount !== null && !Number.isInteger(item.expectedCount)) throw new ShopError("expectedCount must be a whole number, or null for an option with no count yet.");
        expected[v.id] = item.expectedCount;
      }
      if (item.sellLastUnit !== undefined) { if (typeof item.sellLastUnit !== "boolean") throw new ShopError("sellLastUnit must be true or false."); keepBack[v.id] = item.sellLastUnit ? 0 : 1; }
      if (item.boulevardCount === undefined && item.sellLastUnit === undefined) throw new ShopError(`Say what to change for ${p.name}: boulevardCount, sellLastUnit, or both.`);
      names.push(`${p.name}${p.variants.length > 1 ? ` (${v.name})` : ""}`);
    }
    return { counts, keepBack, expected, names };
  };

  const option = { type: "object", properties: { sku: { type: "string", description: "The SKU, as in Boulevard and Faire. Preferred way to name an option." }, optionId: { type: "string", description: "The option ID from list_products. Use when the option has no SKU." } } };
  const tools = [
    { name: "read_me_first", title: "How to use the Areté shop tools", readOnly: true,
      description: "START HERE. Returns step-by-step recipes for every shop job (new Faire order, online sale, price change, sold out). Read it once at the start of every session.",
      inputSchema: { type: "object", properties: {} }, run: async () => ({ guide }) },
    { name: "list_products", title: "List products and stock", readOnly: true,
      description: "Lists every product in the online shop with its options, prices (in cents), SKUs, Boulevard counts and online counts. Use search to filter by words in the name, brand or SKU. Use soldOutOnly to see only products that show 0 online.",
      inputSchema: { type: "object", properties: { search: { type: "string" }, soldOutOnly: { type: "boolean" } } },
      run: async ({ search = "", soldOutOnly = false } = {}) => {
        const state = await current(); const q = String(search).toLowerCase().trim();
        const products = state.docs.catalog.products.filter((p) => !q || [p.name, p.brand, p.category, ...p.variants.flatMap((v) => [v.name, v.sku])].join(" ").toLowerCase().includes(q)).map((p) => productView(state, p));
        const result = soldOutOnly ? products.filter((p) => !p.shopRule?.startsWith("Studio") && p.liveOnSite && p.options.every((o) => o.online === 0)) : products;
        return { count: result.length, products: result, rule: "Online count = Boulevard count minus 1 (or minus 0 when sellLastUnit is true), minus units in a checkout now, minus paid online sales not yet entered in Boulevard." };
      } },
    { name: "get_product", title: "Get one product", readOnly: true,
      description: "Gets one product with all its details. Give exactly one of: productId, sku (of any of its options), or slug (the last part of its web address).",
      inputSchema: { type: "object", properties: { productId: { type: "string" }, sku: { type: "string" }, slug: { type: "string" } } },
      run: async ({ productId, sku, slug } = {}) => {
        const state = await current();
        const product = productId ? state.docs.catalog.products.find((p) => p.id === productId) : slug ? state.docs.catalog.products.find((p) => p.slug === slug) : sku ? findOption(state.docs, { sku }).p : null;
        if (!product) throw new ShopError("Product not found. Use list_products with search to find it.", 404);
        return productView(state, product);
      } },
    { name: "upload_photo", title: "Upload a product photo",
      description: "Uploads one product photo (JPEG, PNG or WebP, up to 3 MB). Send the file as base64 text: on a Mac or Linux, `base64 -w0 photo.jpg` (Mac: `base64 -i photo.jpg`) prints it. Over 3 MB: make it smaller first (for example `sips -Z 1600 photo.jpg` on a Mac). Returns image: a path like assets/shop/1a2b3c4d5e6f7a8b.jpg. Use that path in create_product or update_product. Square photos about 1200 x 1200 pixels look best.",
      inputSchema: { type: "object", required: ["base64"], properties: { base64: { type: "string", description: "The photo file, base64 encoded, with no data: prefix." } } },
      run: async ({ base64 } = {}) => {
        if (typeof base64 !== "string" || base64.length > Math.ceil(MAX_PHOTO_BYTES / 3) * 4 + 8) throw new ShopError("Send a photo of 3 MB or less, as base64 text.");
        const bytes = Buffer.from(base64.replace(/^data:[^,]*,/, ""), "base64");
        const type = sniffPhoto(bytes);
        if (!type || bytes.length < 100) throw new ShopError("That file is not a JPEG, PNG or WebP photo.");
        const path = photoPath(bytes, PHOTO_TYPES[type]);
        await drafts.savePhoto(path, bytes, type);
        return { image: path, imageUrl: `/.netlify/functions/shop-admin?photo=${path.split("/").pop()}`, next: "Use this image path in create_product or update_product." };
      } },
    { name: "create_product", title: "Add a product",
      description: `Adds a new product to the online shop. It goes live about 3 minutes later (2 quiet minutes, then a 1-minute rebuild). First check with list_products that it is not already there: a new color or size of an existing product is a new option on that product (use update_product with addOptions), not a new product. Prices are in cents (1250 = $12.50). Upload each photo first with upload_photo. Category is one of: ${CATEGORIES.join(", ")}. Pantry (food) needs foodTaxType. The web address is made from the name and is locked once live, so get the name right first. Use the retail price; ask Jen if you do not know it. After this, send its Boulevard count with set_stock. Use preview: true to check without saving. Then tell Jen what you added.`,
      inputSchema: { type: "object", required: ["name", "brand", "category", "options"], properties: {
        name: { type: "string" }, brand: { type: "string" }, category: { type: "string", enum: CATEGORIES }, description: { type: "string" },
        foodTaxType: { type: "string", enum: Object.keys(FOOD_TAX_TYPES), description: Object.entries(FOOD_TAX_TYPES).map(([k, v]) => `${k}: ${v}`).join("; ") },
        options: { type: "array", minItems: 1, items: { type: "object", required: ["priceCents", "image"], properties: { name: { type: "string", description: "Color or size, for example Blue. Leave empty when there is only one option." }, sku: { type: "string" }, priceCents: { type: "integer" }, image: { type: "string" } } } },
        preview: { type: "boolean" } } },
      run: (input, who) => editProduct(prepareCreate, input || {}, who, "create_product") },
    { name: "update_product", title: "Change a product",
      description: "Changes a product: name, brand, description, category, price (priceCents = same price for every option), option names, option prices, option photos, empty SKUs, or new options (addOptions). Locked: IDs, the web address, SKUs that are set, and the shop rules (studio only, pickup only, ground shipping only). Goes live about 3 minutes later. ASK JEN BEFORE YOU CHANGE A PRICE. Example: { \"productId\": \"7250d9f2b9ff\", \"changes\": { \"priceCents\": 4000 } }. Use preview: true to check without saving. Then tell Jen: product, old value → new value.",
      inputSchema: { type: "object", required: ["productId", "changes"], properties: { productId: { type: "string" }, preview: { type: "boolean" }, changes: { type: "object", properties: {
        name: { type: "string" }, brand: { type: "string" }, description: { type: "string" }, category: { type: "string", enum: CATEGORIES }, priceCents: { type: "integer" }, foodTaxType: { type: "string", enum: Object.keys(FOOD_TAX_TYPES) },
        options: { type: "array", items: { type: "object", required: ["optionId"], properties: { optionId: { type: "string" }, name: { type: "string" }, priceCents: { type: "integer" }, image: { type: "string" }, sku: { type: "string" } } } },
        addOptions: { type: "array", items: { type: "object", required: ["name", "image"], properties: { name: { type: "string" }, sku: { type: "string" }, priceCents: { type: "integer" }, image: { type: "string" } } } } } } } },
      run: (input, who) => editProduct(prepareUpdate, input || {}, who, "update_product") },
    { name: "archive_product", title: "Take a product out of the shop", destructive: true,
      description: "Takes a product out of the online shop. Its record is kept so its IDs and web address are never reused. THIS IS JEN'S DECISION: ask Jen first, and only then send confirmedByJen: true. To show a product as sold out, do NOT archive it: set its Boulevard count with set_stock instead.",
      inputSchema: { type: "object", required: ["productId", "confirmedByJen"], properties: { productId: { type: "string" }, confirmedByJen: { type: "boolean" }, preview: { type: "boolean" } } },
      run: (input, who) => editProduct(prepareArchive, input || {}, who, "archive_product") },
    { name: "undo_change", title: "Take back a product change",
      description: "Takes back a product change that is still waiting to go live (see publish_status). A change that is already live cannot be taken back: make a new change with the old value.",
      inputSchema: { type: "object", required: ["changeId"], properties: { changeId: { type: "string" } } },
      run: async ({ changeId } = {}, who) => { const result = await drafts.undo(changeId); await log(who, "undo_change", `Took back: ${result.undone}`); return result; } },
    { name: "publish_status", title: "When do product changes go live?", readOnly: true,
      description: "Shows product changes that are waiting (with seconds until they go to the live site), publishing (the site is rebuilding, about 1 minute), or failed. Stock changes are not listed here: they are live at once.",
      inputSchema: { type: "object", properties: {} }, run: async () => publishView((await current()).queue) },
    { name: "set_stock", title: "Set Boulevard counts",
      description: "Saves the Boulevard count of one or more product options, and/or sellLastUnit. Live at once. The online count is the Boulevard count minus 1 (we keep 1 in the studio), unless sellLastUnit is true (Jen's choice only). Name each option by sku (preferred) or optionId. Example: { \"items\": [{ \"sku\": \"NPSM-FAWN\", \"boulevardCount\": 3 }] }. The answer's online count can be lower than count minus 1 when an item is in a checkout or a paid online sale is not yet entered in Boulevard (see get_product: inCheckoutNow, paidNotInBoulevard). Do NOT use this right after entering an online sale in Boulevard: use mark_sale_entered_in_boulevard for that.",
      inputSchema: { type: "object", required: ["items"], properties: { preview: { type: "boolean" }, items: { type: "array", items: { ...option, properties: { ...option.properties, boulevardCount: { type: "integer", minimum: 0 }, sellLastUnit: { type: "boolean" }, expectedCount: { type: ["integer", "null"], description: "Optional. The count you saw before. If the saved count is different now, nothing is saved." } } } } } },
      run: async ({ items, preview } = {}, who) => {
        const state = await current();
        const { counts, keepBack, expected, names } = stockInput(state.docs, items);
        if (preview) {
          const stock = structuredClone(state.stock); stock.boulevardOnHand ||= {}; stock.keepBack ||= {};
          Object.assign(stock.boulevardOnHand, counts);
          for (const [id, k] of Object.entries(keepBack)) { if (k === 0) stock.keepBack[id] = 0; else delete stock.keepBack[id]; }
          const d = inventoryDeductions(stock);
          return { preview: true, nothingWasSaved: true, items: [...new Set([...Object.keys(counts), ...Object.keys(keepBack)])].map((id) => ({ optionId: id, boulevardCount: stock.boulevardOnHand[id] ?? null, online: Number.isInteger(stock.boulevardOnHand[id]) ? Math.max(0, stock.boulevardOnHand[id] - keepBackFor(stock, id) - (d.held[id] || 0) - (d.paidNotRecorded[id] || 0)) : 0 })) };
        }
        const result = await setStockCounts(store, state.docs.catalog, { counts, keepBack, expected, by: who.name }, now());
        await log(who, "set_stock", `Stock: ${names.join(", ")}`);
        return { saved: true, liveNow: true, items: result.result };
      } },
    { name: "list_orders", title: "List online orders", readOnly: true,
      description: "Lists paid online orders, newest first. show: to_do (new and ready for pickup, the default), done (shipped and collected) or all. Each order says if it was entered in Boulevard.",
      inputSchema: { type: "object", properties: { show: { type: "string", enum: ["to_do", "done", "all"] } } },
      run: async ({ show = "to_do" } = {}) => {
        const all = await orderList();
        const list = show === "all" ? all : all.filter((o) => (["new", "ready"].includes(o.status)) === (show === "to_do"));
        return { count: list.length, orders: list };
      } },
    { name: "update_order", title: "Move an order forward",
      description: "Moves one online order forward. action: ready (pickup order is packed: EMAILS THE CUSTOMER that it is ready), collected (customer picked it up; no email), shipped (needs tracking and carrier: EMAILS THE CUSTOMER the tracking). Repeating the same step does not send a second email.",
      inputSchema: { type: "object", required: ["orderId", "action"], properties: { orderId: { type: "string" }, action: { type: "string", enum: ["ready", "collected", "shipped"] }, tracking: { type: "string" }, carrier: { type: "string" } } },
      run: async ({ orderId, action, tracking, carrier } = {}, who) => {
        const order = await orders.update({ id: orderId, action, tracking, carrier }).catch((e) => { throw asError(e); });
        await log(who, "update_order", `Order ${order.reference}: ${action}`);
        return { orderId: order.id, reference: order.reference, status: order.status };
      } },
    { name: "list_sales_to_enter_in_boulevard", title: "Online sales not yet in Boulevard", readOnly: true,
      description: "Lists paid online sales that are not yet entered in Boulevard, oldest first, with the SKU, product, option and quantity of each line. For each sale: enter it in Boulevard (by computer use), then call mark_sale_entered_in_boulevard.",
      inputSchema: { type: "object", properties: {} },
      run: async () => {
        const stock = await stockNow();
        const sales = Object.values(stock.reservations).filter((r) => r.status === "paid" && !r.boulevardRecordedAt && r.sessionId).sort((a, b) => (a.paidAt || 0) - (b.paidAt || 0))
          .map((r) => ({ orderId: r.sessionId, reference: r.sessionId.slice(-8).toUpperCase(), paidAt: r.paidAt ? new Date(r.paidAt).toISOString() : null, fulfillment: r.fulfillment, items: r.lines.map((l) => ({ sku: l.sku || "", product: l.name, option: l.option, quantity: l.quantity })) }));
        return { count: sales.length, sales };
      } },
    { name: "mark_sale_entered_in_boulevard", title: "Mark an online sale as entered in Boulevard",
      description: "Call this right after you enter an online sale in Boulevard. The saved Boulevard count goes down by the quantity sold, and the online count stays the same. Optional countsAfter: the exact Boulevard counts you read on screen after entering the sale; they replace the saved counts. Calling it twice is harmless. entered: false takes the mark back (only if the sale was NOT entered in Boulevard after all).",
      inputSchema: { type: "object", required: ["orderId"], properties: { orderId: { type: "string", description: "orderId from list_sales_to_enter_in_boulevard, starts with cs_" }, entered: { type: "boolean" }, countsAfter: { type: "array", items: { ...option, properties: { ...option.properties, boulevardCount: { type: "integer", minimum: 0 } } } } } },
      run: async ({ orderId, entered = true, countsAfter = [] } = {}, who) => {
        if (!Array.isArray(countsAfter)) throw new ShopError("countsAfter must be a list.");
        const state = await current();
        const counts = Object.fromEntries(countsAfter.map((item) => [findOption(state.docs, item || {}).v.id, item.boulevardCount]));
        const result = await recordSaleInBoulevard(store, state.docs.catalog, { sessionId: orderId, entered: entered !== false, countsAfter: counts }, now());
        await log(who, "mark_sale_entered_in_boulevard", `Order ${String(orderId).slice(-8).toUpperCase()}: ${result.result.enteredInBoulevard ? "entered in Boulevard" : "not entered in Boulevard"}`);
        return { saved: true, ...result.result };
      } },
    { name: "change_log", title: "Recent changes", readOnly: true,
      description: "Lists the most recent changes made by staff and agents, newest first: who, when and what.",
      inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 200 } } },
      run: async ({ limit = 50 } = {}) => {
        const keys = [];
        for await (const page of store.list({ prefix: "admin-log/", paginate: true })) keys.push(...page.blobs.map((b) => b.key));
        const recent = keys.sort().reverse().slice(0, Math.min(200, Math.max(1, Number(limit) || 50)));
        return { changes: (await Promise.all(recent.map((key) => store.getWithMetadata(key, { type: "json" })))).filter(Boolean).map((e) => e.data) };
      } },
    // Staff page only.
    { name: "clear_publish_problem", title: "Hide the publish problem", staffOnly: true,
      description: "Hides the message about a product change that did not go live, after staff read it.",
      inputSchema: { type: "object", properties: {} }, run: async () => drafts.clearProblem() },
    { name: "dashboard", title: "Everything the staff page shows", readOnly: true, staffOnly: true,
      description: "Products, orders and the save status in one call, for the staff page.",
      inputSchema: { type: "object", properties: {} },
      run: async () => {
        const state = await current();
        let orderData = { orders: [], ordersProblem: null };
        try { orderData.orders = await orderList(); } catch (error) { orderData.ordersProblem = error.message; }
        return { products: state.docs.catalog.products.map((p) => productView(state, p)), ...orderData, publish: publishView(state.queue), testEmailsAvailable: orders.testEmailsAvailable(), categories: CATEGORIES, foodTaxTypes: FOOD_TAX_TYPES };
      } },
    { name: "send_test_emails", title: "Send sample emails", staffOnly: true,
      description: "Sends the four sample order emails to the team inbox. Test shop only.",
      inputSchema: { type: "object", properties: { attemptId: { type: "string" } } },
      run: async (input) => orders.sendTestEmails(input).catch((e) => { throw asError(e); }) },
  ];
  const byName = new Map(tools.map((t) => [t.name, t]));

  async function run(name, input, who) {
    const tool = byName.get(name);
    if (!tool || (tool.staffOnly && who.role !== "staff")) throw new ShopError(`Unknown tool "${name}". Call read_me_first for the list of tools.`, 404);
    if (input !== undefined && (typeof input !== "object" || input === null || Array.isArray(input))) throw new ShopError("Tool input must be an object.");
    return tool.run(input || {}, who);
  }
  return { tools: tools.filter((t) => !t.staffOnly), run };
}
