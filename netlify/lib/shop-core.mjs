import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export class ShopError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

export const ONLINE_STOCK_BUFFER = 1;
export function shopEnvironment(env, platformContext = {}) {
  return { ...env, CONTEXT: platformContext.deploy?.context || env.CONTEXT };
}
export function catalogForContext(catalog, env) {
  const isolatedTest = env.SHOP_MODE === "test" && env.SHOP_CHECKOUT_ENABLED === "1" && ["deploy-preview", "branch-deploy", "dev"].includes(env.CONTEXT);
  return isolatedTest ? { ...catalog, checkoutEnabled: true } : catalog;
}
export function shippingForContext(config, catalog, env) {
  const isolatedTest = env.SHOP_MODE === "test" && env.SHOP_CHECKOUT_ENABLED === "1" && ["deploy-preview", "branch-deploy", "dev"].includes(env.CONTEXT);
  return isolatedTest && catalog.shippingPolicy?.type === "flat_rate" ? { ...config, enabled: true } : config;
}
// How many units of an option stay in the studio. The rule is 1. Jen can set
// one option to 0 ("sell the last one online too"); nothing else is allowed.
export const keepBackFor = (stock, id) => stock?.keepBack?.[id] === 0 ? 0 : ONLINE_STOCK_BUFFER;
const availableFromCount = (onHand, held = 0, paidNotRecorded = 0, keepBack = ONLINE_STOCK_BUFFER) => Number.isInteger(onHand)
  ? Math.max(0, onHand - keepBack - held - paidNotRecorded) : 0;

const digest = (value) => createHash("sha256").update(value).digest();
export const equalSecret = (left, right) => Boolean(left && right) && timingSafeEqual(digest(left), digest(right));
export const cartHash = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

export function variantIndex(catalog) {
  return new Map(catalog.products.flatMap((product) => product.variants.map((variant) => [variant.id, { ...variant, product }])));
}

export function normalizeCart(items, catalog) {
  if (!Array.isArray(items) || items.length < 1 || items.length > 25) throw new ShopError("Please add an item to your bag.");
  const variants = variantIndex(catalog);
  const selected = new Map();
  for (const item of items) {
    const variant = variants.get(item?.variantId);
    if (variant?.product.purchaseMode === "studio_only") throw new ShopError(`${variant.product.name} is available for purchase in the studio only.`);
    if (!variant || !Number.isInteger(variant.priceCents) || variant.priceCents <= 0) throw new ShopError("An item in your bag is no longer available. Please refresh the shop.");
    if (!Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20) throw new ShopError("Please choose a quantity between 1 and 20.");
    const quantity = (selected.get(variant.id)?.quantity || 0) + item.quantity;
    if (quantity > 20) throw new ShopError("Please choose no more than 20 of one item.");
    selected.set(variant.id, { variantId: variant.id, quantity, priceCents: variant.priceCents, name: variant.product.name, option: variant.name, sku: variant.sku, image: variant.image });
  }
  if ([...selected.values()].reduce((sum, line) => sum + line.quantity, 0) > 50) throw new ShopError("Please contact Areté for orders of more than 50 items.");
  return [...selected.values()].sort((a, b) => a.variantId.localeCompare(b.variantId));
}

export function quoteCart(body, catalog, env) {
  const lines = normalizeCart(body.items, catalog);
  if (!["pickup", "shipping"].includes(body.fulfillment)) throw new ShopError("Please choose pickup or shipping.");
  if (body.fulfillment === "shipping") {
    const variants = variantIndex(catalog);
    const restricted = lines.find((line) => variants.get(line.variantId).product.fulfillment === "pickup_only");
    if (restricted) throw new ShopError(`${restricted.name} is pickup only. Choose pickup for this bag, or remove that item to have the rest shipped.`);
    if (body.address) shippingDestination(lines, body.address, catalog);
  }
  const code = catalog.saleEndsAt ? "" : String(body.memberCode || "").trim().toUpperCase();
  if (code.length > 64) throw new ShopError("Please check your discount code.");
  const memberDiscount = code ? equalSecret(code, String(env.SHOP_MEMBER_CODE || "").trim().toUpperCase()) : false;
  if (code && !memberDiscount) throw new ShopError("That discount code wasn’t recognized. Please check it and try again.");
  const subtotalCents = lines.reduce((sum, line) => sum + line.priceCents * line.quantity, 0);
  const discountCents = memberDiscount ? Math.round(subtotalCents / 10) : 0;
  return { lines, subtotalCents, discountCents, memberDiscount, saleEndsAt: catalog.saleEndsAt, fulfillment: body.fulfillment, merchandiseCents: subtotalCents - discountCents };
}

// Customer delivery fees are separate from the postage purchased at fulfillment.
// Always use the trusted catalogue and the server's discounted merchandise total.
export function shippingCharge(quote, catalog) {
  if (quote.fulfillment === "pickup") return 0;
  const policy = catalog.shippingPolicy;
  if (policy?.type !== "flat_rate") return null;
  if (!Number.isInteger(policy.flatRateCents) || policy.flatRateCents < 0 || !Number.isInteger(policy.freeShippingMinimumCents) || policy.freeShippingMinimumCents <= 0) throw new ShopError("Shipping is being set up. Please choose pickup for now.", 503);
  return quote.merchandiseCents >= policy.freeShippingMinimumCents ? 0 : policy.flatRateCents;
}

export function signQuote(payload, secret) {
  if (!secret || secret.length < 32) throw new ShopError("Shipping is not ready yet. Please choose pickup for now.", 503);
  const value = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(value).digest("base64url");
  return `${value}.${signature}`;
}

export function readQuote(token, secret, now = Date.now()) {
  if (typeof token !== "string" || token.length > 12000 || !secret || secret.length < 32) throw new ShopError("Please calculate shipping again.");
  const [value, signature, extra] = token.split(".");
  const expected = createHmac("sha256", secret).update(value || "").digest("base64url");
  if (extra || !equalSecret(signature, expected)) throw new ShopError("Please calculate shipping again.");
  let payload;
  try { payload = JSON.parse(Buffer.from(value, "base64url").toString()); } catch { throw new ShopError("Please calculate shipping again."); }
  if (!Number.isFinite(payload.expiresAt) || payload.expiresAt < now) throw new ShopError("Your shipping price has expired. Please calculate it again.");
  return payload;
}

export function normalizeAddress(value) {
  if (!value || value.country !== "US") throw new ShopError("Shipping is currently available within the United States.");
  const address = Object.fromEntries(["name", "street1", "street2", "city", "state", "zip", "country"].map((key) => [key, String(value[key] || "").trim()]));
  if (["name", "street1", "city", "state", "zip"].some((key) => !address[key] || address[key].length > 150) || address.street2.length > 150 || !/^[A-Z]{2}$/.test(address.state) || !/^\d{5}(?:-\d{4})?$/.test(address.zip)) throw new ShopError("Please enter your full shipping address.");
  return address;
}

export function needsGroundShipping(lines, catalog) {
  const variants = variantIndex(catalog);
  return lines.some((line) => variants.get(line.variantId)?.product.fulfillment === "ground_only");
}

export function shippingDestination(lines, value, catalog) {
  const address = normalizeAddress(value);
  // Military ZIP prefixes remain restricted even if the city/state was mistyped.
  const military = /^(?:AA|AE|AP)$/.test(address.state) || /^(?:09\d|340|96[2-6])/.test(address.zip) || /\b(?:A\.?P\.?O\.?|F\.?P\.?O\.?|D\.?P\.?O\.?)\b/i.test(address.city);
  if (military && needsGroundShipping(lines, catalog)) {
    throw new ShopError("The hand sanitizer in this bag cannot be shipped to APO, FPO or DPO addresses. Choose pickup, or remove the sanitizer to ship the other items.");
  }
  return address;
}

export function emptyStock(catalog) {
  return { schema: 2, available: Object.fromEntries([...variantIndex(catalog).keys()].map((id) => [id, 0])), boulevardOnHand: {}, reservations: {}, checkedAt: null };
}

// Subtract these from a fresh Boulevard count when reviewing daily stock.
// Paid orders stop appearing here only after their stock change was recorded
// in Boulevard. This prevents putting uncollected online orders back on sale.
export function inventoryDeductions(stock) {
  const held = {};
  const paidNotRecorded = {};
  for (const reservation of Object.values(stock.reservations)) {
    const target = reservation.status === "reserved" ? held : reservation.status === "paid" && !reservation.boulevardRecordedAt ? paidNotRecorded : null;
    if (target) for (const line of reservation.lines) target[line.variantId] = (target[line.variantId] || 0) + line.quantity;
  }
  return { held, paidNotRecorded };
}

export function reviewInventory(stock, catalog, body) {
  const known = variantIndex(catalog);
  const counts = body.boulevardOnHand;
  const recorded = body.boulevardRecordedOrders || [];
  if (!counts || typeof counts !== "object" || Array.isArray(counts) || typeof body.etag !== "string" || !Array.isArray(recorded) || recorded.length > 100 || recorded.some((id) => typeof id !== "string")) throw new ShopError("Please review the latest Boulevard stock counts first.");
  const entries = Object.entries(counts);
  if (!entries.length || entries.length > known.size) throw new ShopError("Please review the latest Boulevard stock counts first.");
  for (const [id, count] of entries) {
    if (!known.has(id) || (count !== null && (!Number.isInteger(count) || count < -10000 || count > 10000))) throw new ShopError("Please enter a valid shop count for each item, or leave an unknown count unavailable.");
  }
  for (const id of recorded) {
    const order = stock.reservations[id];
    if (order?.status !== "paid") throw new ShopError("Only confirmed paid orders can be marked as recorded in Boulevard.");
    if (order.lines.some((line) => !Object.hasOwn(counts, line.variantId))) throw new ShopError("Include fresh Boulevard counts for every item in the recorded orders.");
  }
  // Proposed bookkeeping markers affect only this calculation, not stored data.
  const proposed = { ...stock, reservations: Object.fromEntries(Object.entries(stock.reservations).map(([id, order]) => [id, recorded.includes(id) ? { ...order, boulevardRecordedAt: true } : order])) };
  const deductions = inventoryDeductions(proposed);
  return entries.map(([id, onHand]) => {
    const variant = known.get(id);
    const held = deductions.held[id] || 0;
    const paidNotRecorded = deductions.paidNotRecorded[id] || 0;
    const buffer = keepBackFor(stock, id);
    return { variantId: id, name: variant.product.name, option: variant.name, shopOnHand: onHand, buffer, held, paidNotRecorded, onlineAvailable: availableFromCount(onHand, held, paidNotRecorded, buffer), needsReview: onHand === null || onHand < 0 };
  });
}

// All stock changes use one atomic compare-and-set operation. Two shoppers
// cannot both reserve the last unit, and repeated payment events are harmless.
export async function changeStock(store, catalog, update, expectedEtag) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const entry = await store.getWithMetadata("inventory", { type: "json", consistency: "strong" });
    if (expectedEtag !== undefined && (entry?.etag || "new") !== expectedEtag) throw new ShopError("Stock changed while you were reviewing it. Please check it again.", 409);
    const data = entry?.data || emptyStock(catalog);
    const result = update(data);
    const written = await store.setJSON("inventory", data, entry ? { onlyIfMatch: entry.etag } : { onlyIfNew: true });
    if (written.modified) return { result, etag: written.etag, data };
    if (expectedEtag !== undefined) throw new ShopError("Stock changed while you were reviewing it. Please check it again.", 409);
  }
  throw new ShopError("The shop is busy. Please try again in a moment.", 409);
}

export async function reserveStock(store, catalog, quote, attemptId, now = Date.now()) {
  if (!/^[a-zA-Z0-9_-]{20,80}$/.test(attemptId || "")) throw new ShopError("Please refresh your bag and try again.");
  const hash = cartHash({ lines: quote.lines, fulfillment: quote.fulfillment, memberDiscount: quote.memberDiscount, shipping: quote.shipping || null });
  return changeStock(store, catalog, (stock) => {
    const existing = stock.reservations[attemptId];
    if (existing) {
      if (existing.hash !== hash) throw new ShopError("Your bag changed. Please start checkout again.", 409);
      if (existing.status === "released") throw new ShopError("This checkout has expired. Please start again.", 409);
      if (existing.status === "paid") throw new ShopError("This order has already been paid for.", 409);
      return existing;
    }
    for (const line of quote.lines) {
      if (!Number.isInteger(stock.available[line.variantId]) || stock.available[line.variantId] < line.quantity) throw new ShopError(`${line.name} no longer has that quantity available. Please update your bag.`, 409);
    }
    for (const line of quote.lines) stock.available[line.variantId] -= line.quantity;
    const reservation = { hash, ...(quote.saleEndsAt && { saleEndsAt: quote.saleEndsAt }), status: "reserved", lines: quote.lines, fulfillment: quote.fulfillment, subtotalCents: quote.subtotalCents, discountCents: quote.discountCents, shippingCents: quote.shipping?.amountCents || 0, shippingRateId: quote.shipping?.rateId || null, createdAt: now, expiresAt: Math.floor(now / 1000) + 31 * 60, sessionId: null };
    stock.reservations[attemptId] = reservation;
    return reservation;
  });
}

export async function attachSession(store, catalog, attemptId, sessionId) {
  return changeStock(store, catalog, (stock) => {
    const reservation = stock.reservations[attemptId];
    if (!reservation || (reservation.sessionId && reservation.sessionId !== sessionId)) throw new ShopError("This checkout needs attention. Please contact Areté.", 409);
    reservation.sessionId = sessionId;
  });
}

export async function settleSession(store, catalog, session, now = Date.now()) {
  if (session.metadata?.shop !== "arete-retail" || !session.metadata?.attemptId) return;
  return changeStock(store, catalog, (stock) => {
    const reservation = stock.reservations[session.metadata.attemptId];
    if (!reservation || (reservation.sessionId && reservation.sessionId !== session.id)) throw new ShopError("Unknown shop checkout.", 409);
    if (session.currency !== "usd" || session.amount_subtotal !== reservation.subtotalCents || (session.total_details?.amount_shipping || 0) !== reservation.shippingCents) throw new ShopError("Checkout totals need review.", 409);
    reservation.sessionId = session.id;
    if (session.payment_status === "paid") {
      if (reservation.status === "released") throw new ShopError("This order needs a stock review.", 409);
      reservation.status = "paid";
      reservation.paidAt ||= now;
      reservation.totalCents = session.amount_total;
    } else if (session.status === "expired" && reservation.status === "reserved") {
      reservation.status = "released";
      const deductions = inventoryDeductions(stock);
      for (const line of reservation.lines) {
        const maximum = availableFromCount(stock.boulevardOnHand?.[line.variantId], deductions.held[line.variantId], deductions.paidNotRecorded[line.variantId], keepBackFor(stock, line.variantId));
        stock.available[line.variantId] = Math.min((stock.available[line.variantId] || 0) + line.quantity, maximum);
      }
    }
  });
}

export async function updateInventory(store, catalog, body, now = Date.now()) {
  if (typeof body.etag !== "string") throw new ShopError("Please review the current stock first.");
  return changeStock(store, catalog, (stock) => {
    const rows = reviewInventory(stock, catalog, body);
    for (const id of body.boulevardRecordedOrders || []) stock.reservations[id].boulevardRecordedAt ||= new Date(now).toISOString();
    stock.boulevardOnHand ||= {};
    Object.assign(stock.boulevardOnHand, body.boulevardOnHand);
    Object.assign(stock.available, Object.fromEntries(rows.map((row) => [row.variantId, row.onlineAvailable])));
    stock.checkedAt = new Date(now).toISOString();
    stock.schema = 2;
    return rows;
  }, body.etag);
}

// Owner-approved opening allocation for explicitly listed new variants only.
// This is deployment configuration, not a public request parameter. Existing
// reviewed counts (including zero/null), stock and order history take precedence.
export async function initializeOpeningStock(store, catalog, ids) {
  const known = variantIndex(catalog);
  const eligible = (stock, id) => known.has(id) &&
    known.get(id).product.purchaseMode !== "studio_only" &&
    !Object.hasOwn(stock.boulevardOnHand || {}, id) &&
    !(stock.available[id] > 0) &&
    !Object.values(stock.reservations).some(order => order.lines.some(line => line.variantId === id));
  const entry = await store.getWithMetadata("inventory", { type: "json", consistency: "strong" });
  if (!entry?.data || !ids.some(id => eligible(entry.data, id))) return;
  return changeStock(store, catalog, stock => {
    stock.boulevardOnHand ||= {};
    for (const id of ids) {
      if (!eligible(stock, id)) continue;
      // Jen approved one sellable unit; retain the normal one-unit buffer.
      const openingCount = ONLINE_STOCK_BUFFER + 1;
      stock.boulevardOnHand[id] = openingCount;
      stock.available[id] = availableFromCount(openingCount);
    }
  });
}

// Online stock for every option in ids, worked out again from the Boulevard
// count. Options with no Boulevard count stay at 0.
export function recompute(stock, ids) {
  const deductions = inventoryDeductions(stock);
  for (const id of ids) stock.available[id] = availableFromCount(stock.boulevardOnHand?.[id], deductions.held[id], deductions.paidNotRecorded[id], keepBackFor(stock, id));
}

// Staff and agents set the Boulevard count of one or more options, and
// optionally "sell the last one online too". counts: { variantId: whole number }.
// keepBack: { variantId: 0 or 1 }. by: who sent the count (shown on the staff
// page). expected: { variantId: count the sender saw, or null }. Unknown
// options and bad numbers are refused.
export async function setStockCounts(store, catalog, { counts = {}, keepBack = {}, expected = {}, by = "staff" }, now = Date.now()) {
  const known = variantIndex(catalog);
  const ids = [...new Set([...Object.keys(counts), ...Object.keys(keepBack)])];
  if (!ids.length || ids.length > known.size) throw new ShopError("Give at least one product option to change.");
  for (const id of ids) {
    if (!known.has(id)) throw new ShopError(`Unknown product option "${id}".`, 404);
    if (Object.hasOwn(counts, id) && (!Number.isInteger(counts[id]) || counts[id] < 0 || counts[id] > 9999)) throw new ShopError(`The Boulevard count for "${known.get(id).product.name}" must be a whole number from 0 to 9999.`);
    if (Object.hasOwn(keepBack, id) && ![0, 1].includes(keepBack[id])) throw new ShopError("Keep back must be 0 or 1.");
  }
  return changeStock(store, catalog, (stock) => {
    stock.boulevardOnHand ||= {};
    stock.keepBack ||= {};
    stock.countedAt ||= {};
    stock.countedBy ||= {};
    // expected: the count the sender last saw. If it changed since (an agent
    // or another person saved a newer count), nothing is saved.
    for (const [id, count] of Object.entries(expected)) {
      const saved = stock.boulevardOnHand[id] ?? null;
      if (saved !== count) throw new ShopError(`The Boulevard count of ${known.get(id).product.name} changed to ${saved ?? "nothing"} meanwhile. Nothing was saved. Check the new count and try again.`, 409);
    }
    for (const [id, count] of Object.entries(counts)) { stock.boulevardOnHand[id] = count; stock.countedAt[id] = new Date(now).toISOString(); stock.countedBy[id] = String(by).slice(0, 30); }
    for (const [id, value] of Object.entries(keepBack)) { if (value === 0) stock.keepBack[id] = 0; else delete stock.keepBack[id]; }
    recompute(stock, ids);
    stock.schema = 2;
    return ids.map((id) => ({ variantId: id, boulevardCount: stock.boulevardOnHand[id] ?? null, keepBack: keepBackFor(stock, id), online: stock.available[id] }));
  });
}

// A paid online sale was entered in Boulevard (or, with entered=false, the
// mark is taken back). Entering a sale lowers Boulevard's count by the same
// amount, so the saved count goes down with it and the online count stays the
// same. countsAfter, when given, replaces the saved count with the exact number
// read in Boulevard. Calling it twice is harmless.
export async function recordSaleInBoulevard(store, catalog, { sessionId, entered = true, countsAfter = {} }, now = Date.now()) {
  if (typeof sessionId !== "string" || !/^cs_(?:test|live)_[A-Za-z0-9]+$/.test(sessionId)) throw new ShopError("Order not found.", 404);
  const known = variantIndex(catalog);
  for (const [id, count] of Object.entries(countsAfter)) {
    if (!known.has(id) || !Number.isInteger(count) || count < 0 || count > 9999) throw new ShopError("Counts after the sale must be whole numbers for known product options.");
  }
  return changeStock(store, catalog, (stock) => {
    const reservation = Object.values(stock.reservations).find((entry) => entry.sessionId === sessionId);
    if (reservation?.status !== "paid") throw new ShopError("Only paid online orders can be marked as entered in Boulevard.", 409);
    stock.boulevardOnHand ||= {};
    const ids = reservation.lines.map((line) => line.variantId);
    if (Boolean(reservation.boulevardRecordedAt) !== entered) {
      for (const line of reservation.lines) {
        const count = stock.boulevardOnHand[line.variantId];
        if (Number.isInteger(count)) stock.boulevardOnHand[line.variantId] = Math.max(0, count + (entered ? -line.quantity : line.quantity));
      }
      if (entered) reservation.boulevardRecordedAt = new Date(now).toISOString(); else delete reservation.boulevardRecordedAt;
    }
    Object.assign(stock.boulevardOnHand, countsAfter);
    recompute(stock, [...new Set([...ids, ...Object.keys(countsAfter)])]);
    return { sessionId, enteredInBoulevard: Boolean(reservation.boulevardRecordedAt), lines: reservation.lines.map((line) => ({ variantId: line.variantId, boulevardCount: stock.boulevardOnHand[line.variantId] ?? null, online: stock.available[line.variantId] })) };
  });
}
