// Product edits from the staff dashboard and from agents (Codex, Claude).
//
// This file only works on data: it checks an edit, applies it to the product
// list, and writes the files back. It never reads the network or the disk, so
// the same edit can be checked when it is saved and applied again, later, to
// the newest copy of the files on GitHub.
//
// Three files hold the product data:
//   retail.html     the product list (the JSON block "retail-catalog-data")
//   shop-tax.json   the tax type of each food product (Pantry)
//   shop-archive.json products taken out of the shop. Kept so their IDs and
//                   web addresses are never used again by a new product.
import { createHash, randomBytes } from "node:crypto";
import { ShopError } from "./shop-core.mjs";

export const CATEGORIES = ["Accessories", "Home & gifts", "Self-care", "Pantry"];
// Stripe food tax types the shop already accepts (see shop-tax.mjs).
export const FOOD_TAX_TYPES = {
  txcd_40040000: "General packaged food (sauces, snacks)",
  txcd_40010001: "Pasta and noodles",
  txcd_40040003: "Cocoa mix",
  txcd_41054001: "Powdered drink mix (mixed with milk)",
  txcd_40100001: "Candy",
  txcd_40100002: "Candy that contains flour",
};
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const IMAGE = /^assets\/shop\/[a-f0-9]{16}\.(?:jpg|png|webp)$/;
const SKU = /^[A-Za-z0-9][A-Za-z0-9 ._#/-]{0,59}$/;

const CATALOG_BLOCK = /(<script type="application\/json" id="retail-catalog-data">)([\s\S]*?)(<\/script>)/;
export function readCatalogBlock(html) {
  const raw = html.match(CATALOG_BLOCK)?.[2];
  if (!raw) throw new ShopError("retail.html has no product list.", 500);
  return JSON.parse(raw);
}
// One fixed format, so each saved edit changes only the lines it touches.
// "<" is escaped so no text can close the script block early.
export const serializeCatalog = (catalog) => `\n${JSON.stringify(catalog, null, 2).replace(/</g, "\\u003c")}\n  `;
export function writeCatalogBlock(html, catalog) {
  if (!CATALOG_BLOCK.test(html)) throw new ShopError("retail.html has no product list.", 500);
  return html.replace(CATALOG_BLOCK, (_, open, __, close) => open + serializeCatalog(catalog) + close);
}
export const serializeJson = (value) => `${JSON.stringify(value, null, 2)}\n`;

export const slugify = (text) => String(text).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
  .replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80).replace(/-+$/, "");
export const newId = (bytes = 6) => randomBytes(bytes).toString("hex");
export const photoPath = (bytes, type) => `assets/shop/${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.${type}`;

// The shop rules from AGENTS.md and the store memo. They are applied to every
// new product and can never be removed from an existing one.
export function shopRules(product) {
  const rules = {};
  if (/dandarah/i.test(product.brand)) rules.purchaseMode = "studio_only";
  if (/incense match/i.test(product.name)) rules.fulfillment = "pickup_only";
  if (/paume/i.test(product.brand) && /antibacterial/i.test(product.name)) rules.fulfillment = "ground_only";
  return rules;
}
export const ruleLabel = (product) => product.purchaseMode === "studio_only" ? "Studio only: not sold online"
  : product.fulfillment === "pickup_only" ? "Pickup only: cannot be shipped"
  : product.fulfillment === "ground_only" ? "Ground shipping only" : null;

function text(value, label, max, { required = true } = {}) {
  if (value === undefined && !required) return undefined;
  if (typeof value !== "string") throw new ShopError(`${label} must be text.`);
  const clean = value.replace(/\r\n/g, "\n").trim();
  if (required && !clean) throw new ShopError(`${label} is missing.`);
  if (clean.length > max) throw new ShopError(`${label} must be ${max} characters or fewer.`);
  return clean;
}
export function price(value, label = "Price") {
  if (!Number.isInteger(value) || value < 50 || value > 100000) throw new ShopError(`${label} must be in cents, from 50 ($0.50) to 100000 ($1,000). For $12.50, send 1250.`);
  return value;
}
function image(value, known) {
  if (typeof value !== "string" || !IMAGE.test(value)) throw new ShopError("Each option needs a photo. Upload it first with upload_photo, then use the path it returns, like assets/shop/1a2b3c4d5e6f7a8b.jpg.");
  if (!known.has(value)) throw new ShopError(`The photo ${value} was not found. Upload it first with upload_photo.`);
  return value;
}
function sku(value, catalog, ownVariantId) {
  if (value === undefined || value === "") return "";
  if (typeof value !== "string" || !SKU.test(value.trim())) throw new ShopError("A SKU uses letters, numbers, spaces and . _ # / - only, up to 60 characters.");
  const clash = catalog.products.flatMap((p) => p.variants).find((v) => v.sku === value.trim() && v.id !== ownVariantId);
  if (clash) throw new ShopError(`The SKU ${value.trim()} is already used by another product option.`);
  return value.trim();
}

const allSlugs = (docs) => new Set([...docs.catalog.products, ...docs.archive.products].map((p) => p.slug));
const allIds = (docs) => new Set([...docs.catalog.products, ...docs.archive.products].flatMap((p) => [p.id, ...p.variants.map((v) => v.id)]));
export function uniqueSlug(docs, name, brand) {
  const taken = allSlugs(docs);
  for (const candidate of [slugify(name), slugify(`${brand} ${name}`)]) if (candidate && SLUG.test(candidate) && !taken.has(candidate)) return candidate;
  for (let n = 2; n < 100; n++) { const candidate = `${slugify(name)}-${n}`; if (!taken.has(candidate)) return candidate; }
  throw new ShopError("Choose a more specific product name.");
}
export function findProduct(catalog, productId) {
  const product = catalog.products.find((p) => p.id === productId);
  if (!product) throw new ShopError(`No product has the ID "${productId}". Use list_products to find the ID.`, 404);
  return product;
}

// Turns a request to add a product into a complete, checked change. IDs and
// the web address are chosen here, once, so they never change afterwards.
export function prepareCreate(docs, input, knownImages) {
  if (!input || typeof input !== "object") throw new ShopError("Send the new product.");
  const name = text(input.name, "Name", 120);
  const brand = text(input.brand, "Brand", 80);
  const description = text(input.description ?? "", "Description", 3000, { required: false }) || "";
  const category = text(input.category, "Category", 40);
  if (!CATEGORIES.includes(category)) throw new ShopError(`Category must be one of: ${CATEGORIES.join(", ")}.`);
  const options = Array.isArray(input.options) ? input.options : [];
  if (options.length < 1 || options.length > 12) throw new ShopError("A product needs 1 to 12 options. A product with no colors or sizes has one option.");
  let foodTaxType = null;
  if (category === "Pantry") {
    foodTaxType = input.foodTaxType;
    if (!Object.hasOwn(FOOD_TAX_TYPES, foodTaxType)) throw new ShopError(`Pantry products need a food tax type. Choose one of: ${Object.entries(FOOD_TAX_TYPES).map(([code, label]) => `${code} (${label})`).join("; ")}.`);
  }
  const taken = allIds(docs);
  const id = (() => { for (;;) { const value = newId(6); if (!taken.has(value)) return value; } })();
  const seenSkus = new Set();
  const variants = options.map((option, index) => {
    const optionName = options.length === 1 && !option.name ? "Standard" : text(option.name, `Option ${index + 1} name`, 60);
    const optionSku = sku(option.sku, docs.catalog);
    if (optionSku && seenSkus.has(optionSku)) throw new ShopError(`The SKU ${optionSku} is used twice.`);
    if (optionSku) seenSkus.add(optionSku);
    let variantId; do { variantId = newId(7); } while (taken.has(variantId));
    return { id: variantId, name: optionName, sku: optionSku, image: image(option.image, knownImages), priceCents: price(option.priceCents, `Price of ${optionName}`), stock: null, availability: "coming_soon" };
  });
  const product = { id, slug: uniqueSlug(docs, name, brand), brand, name, description, category, ...shopRules({ brand, name }), variants };
  return { kind: "create", productId: id, product, foodTaxType };
}

// Turns a request to change a product into a checked change. Only these fields
// can change: name, brand, description, category, price, option names, option
// photos, SKUs that are still empty, and new options. IDs, the web address and
// the shop rules never change.
export function prepareUpdate(docs, input, knownImages) {
  const current = findProduct(docs.catalog, input?.productId);
  const changes = input.changes;
  if (!changes || typeof changes !== "object" || !Object.keys(changes).length) throw new ShopError("Say what to change, for example { \"priceCents\": 1500 }.");
  const allowed = ["name", "brand", "description", "category", "priceCents", "options", "addOptions", "foodTaxType"];
  const unknown = Object.keys(changes).filter((key) => !allowed.includes(key));
  if (unknown.length) throw new ShopError(`These fields cannot be changed: ${unknown.join(", ")}. IDs, the web address (slug) and the shop rules are locked.`);
  const clean = {};
  if (changes.name !== undefined) clean.name = text(changes.name, "Name", 120);
  if (changes.brand !== undefined) clean.brand = text(changes.brand, "Brand", 80);
  if (changes.description !== undefined) clean.description = text(changes.description, "Description", 3000, { required: false }) ?? "";
  if (changes.category !== undefined) {
    clean.category = text(changes.category, "Category", 40);
    if (!CATEGORIES.includes(clean.category)) throw new ShopError(`Category must be one of: ${CATEGORIES.join(", ")}.`);
  }
  const category = clean.category ?? current.category;
  if (changes.foodTaxType !== undefined || (category === "Pantry" && current.category !== "Pantry")) {
    if (category !== "Pantry") throw new ShopError("Only Pantry products have a food tax type.");
    if (!Object.hasOwn(FOOD_TAX_TYPES, changes.foodTaxType)) throw new ShopError(`Choose a food tax type: ${Object.keys(FOOD_TAX_TYPES).join(", ")}.`);
    clean.foodTaxType = changes.foodTaxType;
  }
  if (changes.priceCents !== undefined) clean.priceCents = price(changes.priceCents);
  if (changes.options !== undefined) {
    if (!Array.isArray(changes.options) || !changes.options.length) throw new ShopError("options must be a list of option changes.");
    clean.options = changes.options.map((option) => {
      const variant = current.variants.find((v) => v.id === option?.optionId);
      if (!variant) throw new ShopError(`This product has no option with the ID "${option?.optionId}".`, 404);
      const extra = Object.keys(option).filter((key) => !["optionId", "name", "priceCents", "image", "sku"].includes(key));
      if (extra.length) throw new ShopError(`Option fields that cannot change: ${extra.join(", ")}.`);
      const result = { optionId: variant.id };
      if (option.name !== undefined) result.name = text(option.name, "Option name", 60);
      if (option.priceCents !== undefined) result.priceCents = price(option.priceCents, `Price of ${variant.name}`);
      if (option.image !== undefined) result.image = image(option.image, knownImages);
      if (option.sku !== undefined && option.sku !== variant.sku) {
        if (variant.sku) throw new ShopError(`The SKU of ${variant.name} is locked. Boulevard and order records use it.`);
        result.sku = sku(option.sku, docs.catalog, variant.id);
      }
      return result;
    });
  }
  // A SKU may be used once, also within one edit.
  const newSkus = [...(clean.options || []).map((o) => o.sku), ...((Array.isArray(changes.addOptions) ? changes.addOptions : []).map((o) => typeof o?.sku === "string" ? o.sku.trim() : ""))].filter(Boolean);
  if (new Set(newSkus).size !== newSkus.length) throw new ShopError("The same SKU is used twice in this change.");
  if (changes.addOptions !== undefined) {
    if (!Array.isArray(changes.addOptions) || !changes.addOptions.length || current.variants.length + changes.addOptions.length > 12) throw new ShopError("addOptions must list 1 or more new options, up to 12 options in total.");
    const taken = allIds(docs);
    clean.addOptions = changes.addOptions.map((option) => {
      let variantId; do { variantId = newId(7); } while (taken.has(variantId));
      return { id: variantId, name: text(option?.name, "New option name", 60), sku: sku(option?.sku, docs.catalog), image: image(option?.image, knownImages), priceCents: price(option?.priceCents ?? current.variants[0].priceCents, "Price of the new option"), stock: null, availability: "coming_soon" };
    });
  }
  return { kind: "update", productId: current.id, changes: clean };
}

export function prepareArchive(docs, input) {
  const current = findProduct(docs.catalog, input?.productId);
  if (input.confirmedByJen !== true) throw new ShopError("Taking a product out of the shop is Jen's decision. Ask her first, then send confirmedByJen: true.", 403);
  return { kind: "archive", productId: current.id };
}

// Applies a checked change to the documents and returns new documents. It is
// run again at publish time on the newest files, so it checks that the
// product still exists and that nothing it relies on has been taken.
export function applyChange(docs, change, at = new Date().toISOString()) {
  const next = { catalog: structuredClone(docs.catalog), tax: structuredClone(docs.tax), archive: structuredClone(docs.archive) };
  next.tax.products ||= {};
  if (change.kind === "create") {
    if (allIds(docs).has(change.product.id) || allSlugs(docs).has(change.product.slug)) {
      if (docs.catalog.products.some((p) => p.id === change.product.id)) return next; // already published
      throw new ShopError(`The new product "${change.product.name}" clashes with another product's ID or web address.`, 409);
    }
    next.catalog.products.push(structuredClone(change.product));
    if (change.foodTaxType) next.tax.products[change.product.id] = { code: change.foodTaxType, verified: true, product: change.product.name };
    return next;
  }
  const product = next.catalog.products.find((p) => p.id === change.productId);
  if (!product) throw new ShopError("This product was removed from the shop by someone else.", 409);
  if (change.kind === "archive") {
    next.catalog.products = next.catalog.products.filter((p) => p.id !== change.productId);
    next.archive.products.push({ ...product, archivedAt: at });
    return next;
  }
  const c = change.changes;
  for (const key of ["name", "brand", "description", "category"]) if (c[key] !== undefined) product[key] = c[key];
  if (c.priceCents !== undefined) for (const variant of product.variants) variant.priceCents = c.priceCents;
  for (const option of c.options || []) {
    const variant = product.variants.find((v) => v.id === option.optionId);
    if (!variant) throw new ShopError("A product option was removed by someone else.", 409);
    for (const key of ["name", "priceCents", "image", "sku"]) if (option[key] !== undefined) variant[key] = option[key];
  }
  for (const option of c.addOptions || []) if (!product.variants.some((v) => v.id === option.id)) product.variants.push(structuredClone(option));
  if (c.foodTaxType) next.tax.products[product.id] = { code: c.foodTaxType, verified: true, product: product.name };
  // Shop rules can only be added by an edit, never removed: a product that
  // becomes Dandarah becomes studio only.
  Object.assign(product, shopRules(product));
  const prices = product.variants.map((v) => v.priceCents);
  if (product.priceRangeCents && prices.every(Number.isInteger)) {
    product.priceRangeCents = [Math.min(...prices), Math.max(...prices)];
  }
  return next;
}

// A short sentence for the change log and the status bar.
export function describeChange(change, catalog) {
  const name = change.product?.name || catalog.products.find((p) => p.id === change.productId)?.name || change.productId;
  if (change.kind === "create") return `Added ${name}`;
  if (change.kind === "archive") return `Took ${name} out of the shop`;
  const c = change.changes;
  const parts = [];
  if (c.priceCents !== undefined) parts.push(`price to $${(c.priceCents / 100).toFixed(2)}`);
  if (c.name !== undefined) parts.push("name");
  if (c.description !== undefined) parts.push("description");
  if (c.brand !== undefined) parts.push("brand");
  if (c.category !== undefined) parts.push("category");
  if (c.foodTaxType !== undefined) parts.push("food tax type");
  if (c.options?.length) parts.push(c.options.some((o) => o.image) ? "photo" : c.options.some((o) => o.priceCents !== undefined) ? "option price" : "option");
  if (c.addOptions?.length) parts.push(`${c.addOptions.length} new option${c.addOptions.length > 1 ? "s" : ""}`);
  return `Changed ${name}: ${parts.join(", ")}`;
}
