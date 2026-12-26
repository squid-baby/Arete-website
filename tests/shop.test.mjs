import { test } from "node:test";
import assert from "node:assert/strict";
import Stripe from "stripe";
import { readFile } from "node:fs/promises";
import { catalogForContext, shopEnvironment, initializeOpeningStock } from "../netlify/lib/shop-core.mjs";

test("sandbox checkout can open in an approved preview without opening production", () => {
  const source = { checkoutEnabled: false, products: [] };
  const testSettings = { SHOP_MODE: "test", SHOP_CHECKOUT_ENABLED: "1", CONTEXT: "deploy-preview" };
  assert.equal(catalogForContext(source, testSettings).checkoutEnabled, true);
  for (const override of [{ CONTEXT: "production" }, { CONTEXT: undefined }, { SHOP_MODE: "live" }, { SHOP_CHECKOUT_ENABLED: "0" }]) assert.equal(catalogForContext(source, { ...testSettings, ...override }).checkoutEnabled, false);
  assert.equal(source.checkoutEnabled, false);
  assert.equal(catalogForContext(source, shopEnvironment({ ...testSettings, CONTEXT: undefined }, { deploy: { context: "deploy-preview" } })).checkoutEnabled, true);
  assert.equal(catalogForContext(source, shopEnvironment(testSettings, { deploy: { context: "production" } })).checkoutEnabled, false);
});
import { emptyStock, inventoryDeductions, reviewInventory, normalizeCart, quoteCart, shippingCharge, reserveStock, attachSession, settleSession, updateInventory, signQuote, readQuote, cartHash } from "../netlify/lib/shop-core.mjs";
import { createShopService, loadCatalog } from "../netlify/lib/shop-service.mjs";

const catalog = { checkoutEnabled: true, products: [
  { id: "patches", name: "Eye patches", brand: "Test", category: "Self-care", variants: [{ id: "patch-blue", name: "Blue", sku: "PATCH1", image: "assets/shop/test.jpg", priceCents: 1399, stock: null, availability: "coming_soon" }] },
  { id: "sauce", name: "Sauce", brand: "Test", category: "Pantry", variants: [{ id: "sauce-mild", name: "Mild", sku: "SAUCE1", image: "assets/shop/test2.jpg", priceCents: 799, stock: null, availability: "coming_soon" }] },
] };
const memberCode = "PRIVATE_TEST_MEMBER_CODE";
const env = { SHOP_MODE: "test", SHOP_ORIGIN: "https://preview.example.com", STRIPE_SECRET_KEY: "sk_test_not_a_real_key", STRIPE_WEBHOOK_SECRET: "whsec_test_only", STRIPE_EXPECTED_ACCOUNT: "acct_approved", SHOP_ADMIN_KEY: "test-only-stock-key-at-least-32-characters", SHOP_CHECKOUT_ENABLED: "1", SHOP_TAX_READY: "1", SHOP_FOOD_TAX_CODE: "txcd_40060003", SHOP_MEMBER_CODE: memberCode, SHOP_MEMBER_COUPON_ID: "coupon_test" };
const time = 1806600000000;
const attempt = "attempt_test_000000000001";
const body = (extra = {}) => ({ items: [{ variantId: "patch-blue", quantity: 1 }], fulfillment: "pickup", attemptId: attempt, ...extra });
const address = { name: "Preview Customer", street1: "123 Example St", street2: "", city: "Carrboro", state: "NC", zip: "27510", country: "US" };

function flatCatalog(priceCents = 10000) {
  const data = structuredClone(catalog);
  data.shippingPolicy = { type: "flat_rate", carrier: "USPS", flatRateCents: 1000, freeShippingMinimumCents: 10000, thresholdBasis: "after_discounts_before_tax" };
  data.products[0].variants[0].priceCents = priceCents;
  return data;
}

// This implements the storage service's conditional writes, including conflicts.
// Separate copies on reads are essential to exercise real simultaneous shoppers.
function memoryStore(initial) {
  let value = initial ? structuredClone(initial) : null;
  let version = initial ? 1 : 0;
  return {
    async getWithMetadata() { return value ? { data: structuredClone(value), etag: String(version) } : null; },
    async setJSON(key, data, options) {
      if ((options.onlyIfNew && value) || (options.onlyIfMatch && options.onlyIfMatch !== String(version))) return { modified: false };
      value = structuredClone(data); version++;
      return { modified: true, etag: String(version) };
    },
    read: () => structuredClone(value),
  };
}
function stocked(amount = 6) { const data = emptyStock(catalog); for (const id of Object.keys(data.available)) { data.available[id] = amount; data.boulevardOnHand[id] = amount + 1; } return data; }
test("opening allocation initializes only new items and never restocks reviewed or sold items", async () => {
  const data = stocked();
  delete data.boulevardOnHand["patch-blue"];
  data.available["patch-blue"] = 0;
  const store = memoryStore(data);
  await initializeOpeningStock(store, catalog, ["patch-blue", "sauce-mild", "unknown"]);
  assert.equal(store.read().available["patch-blue"], 1);
  assert.equal(store.read().available["sauce-mild"], 6);
  const current = await store.getWithMetadata();
  await updateInventory(store, catalog, {etag:current.etag,boulevardOnHand:{"patch-blue":0}});
  await initializeOpeningStock(store, catalog, ["patch-blue"]);
  assert.equal(store.read().available["patch-blue"], 0);
});
function sessionFor(reservation, extra = {}) {
  return { id: "cs_test_order1", metadata: { shop: "arete-retail", attemptId: attempt, fulfillment: reservation.fulfillment }, currency: "usd", amount_subtotal: reservation.subtotalCents, amount_total: reservation.subtotalCents - reservation.discountCents + reservation.shippingCents, total_details: { amount_shipping: reservation.shippingCents }, status: "open", payment_status: "unpaid", ...extra };
}
function harness(options = {}) {
  const store = options.store || memoryStore(stocked());
  const calls = { accounts: 0, sessions: [], customers: [], retrieves: [], coupons: [] };
  const sessions = new Map();
  const sdk = new Stripe("sk_test_not_a_real_key");
  const stripe = {
    accounts: { retrieve: async () => { calls.accounts++; return { id: options.account || "acct_approved" }; } },
    coupons: { retrieve: async (id) => { calls.coupons.push(id); return options.coupon || { valid: true, percent_off: 10 }; } },
    customers: { create: async (params, config) => { calls.customers.push({ params, config }); return { id: "cus_preview" }; } },
    checkout: { sessions: {
      create: async (params, config) => {
        calls.sessions.push({ params, config });
        const session = { id: `cs_test_order${calls.sessions.length}`, metadata: params.metadata, currency: "usd", amount_subtotal: params.line_items.reduce((sum, line) => sum + line.price_data.unit_amount * line.quantity, 0), amount_total: 1500, total_details: { amount_shipping: params.shipping_options?.[0].shipping_rate_data.fixed_amount.amount || 0 }, url: "https://checkout.stripe.com/c/pay/cs_test_preview", status: "open", payment_status: "unpaid" };
        sessions.set(session.id, session); return session;
      },
      retrieve: async (id) => { calls.retrieves.push(id); if (!sessions.has(id)) throw new Error("Unknown fixture session"); return structuredClone(sessions.get(id)); },
    } },
    webhooks: sdk.webhooks,
  };
  const settings = { ...env, ...options.env };
  const taxConfig = options.taxConfig || { products: { sauce: { code: "txcd_40040000", verified: true } } };
  const service = createShopService({ catalog: options.catalog || catalog, store, stripe, env: settings, shippingConfig: options.shippingConfig, taxConfig, fetchImpl: options.fetchImpl, preview: options.preview || false, now: () => options.time || time });
  async function request(action, data, { method = "POST", headers = {}, allowCheckout = action === "checkout" } = {}) {
    return service.handle(new Request(`${settings.SHOP_ORIGIN}/.netlify/functions/shop?action=${action}`, { method, headers: { "content-type": "application/json", origin: settings.SHOP_ORIGIN, ...headers }, ...(["GET", "HEAD"].includes(method) ? {} : { body: JSON.stringify(data) }) }), { allowCheckout });
  }
  return { ...service, request, store, calls, sessions, stripe, settings };
}

test("cart totals use catalogue prices and validate quantities and identities", () => {
  const lines = normalizeCart([{ variantId: "patch-blue", quantity: 2, priceCents: 1 }, { variantId: "patch-blue", quantity: 1 }], catalog);
  assert.equal(lines.length, 1); assert.equal(lines[0].priceCents, 1399); assert.equal(lines[0].quantity, 3);
  for (const items of [[], [{ variantId: "unknown", quantity: 1 }], [{ variantId: "patch-blue", quantity: -1 }], [{ variantId: "patch-blue", quantity: 1.5 }], [{ variantId: "patch-blue", quantity: 21 }], [{ variantId: "patch-blue", quantity: 20 }, { variantId: "patch-blue", quantity: 1 }]]) assert.throws(() => normalizeCart(items, catalog));
});

test("member code gives 10% off merchandise and rejects an unknown code", () => {
  const quote = quoteCart(body({ memberCode: ` ${memberCode.toLowerCase()} ` }), catalog, env);
  assert.equal(quote.discountCents, 140); assert.equal(quote.merchandiseCents, 1259);
  assert.throws(() => quoteCart(body({ memberCode: "wrong" }), catalog, env), /wasn’t recognized/);
  assert.throws(() => quoteCart(body({ fulfillment: "teleport" }), catalog, env));
});

test("flat shipping is $10 below $100 and free at $100 after discount rounding; pickup is always free", () => {
  for (const [priceCents, code, expectedMerchandise, expectedShipping] of [
    [9999, "", 9999, 1000], [10000, "", 10000, 0], [10001, "", 10001, 0],
    [10000, memberCode, 9000, 1000], [11110, memberCode, 9999, 1000], [11111, memberCode, 10000, 0],
  ]) {
    const data = flatCatalog(priceCents);
    const quote = quoteCart(body({ fulfillment: "shipping", memberCode: code }), data, env);
    assert.equal(quote.merchandiseCents, expectedMerchandise);
    assert.equal(shippingCharge(quote, data), expectedShipping);
    assert.equal(shippingCharge({ ...quote, fulfillment: "pickup" }, data), 0);
  }
});

test("flat shipping quotes ignore shopper-supplied prices and make no carrier request", async () => {
  let requests = 0;
  const h = harness({ catalog: flatCatalog(10000), fetchImpl: async () => { requests++; throw Error("No carrier request expected"); } });
  const tampered = body({ fulfillment: "shipping", memberCode, address, shippingCents: 0, shippingToken: "forged", shippingPolicy: { flatRateCents: 0, freeShippingMinimumCents: 1 } });
  const quote = await (await h.request("quote", tampered)).json();
  assert.equal(quote.merchandiseCents, 9000); assert.equal(quote.shippingCents, 1000); assert.equal(quote.totalBeforeTaxCents, 10000);
  const shipping = await (await h.request("shipping", tampered)).json();
  assert.equal(shipping.shippingCents, 1000); assert.equal(shipping.carrier, "USPS");
  assert.equal(requests, 0); assert.equal(h.calls.sessions.length, 0);
  assert.equal(h.store.read().available["patch-blue"], 6);
});

test("checkout sends the authoritative $10 or zero shipping fee and destination to Stripe", async () => {
  for (const [priceCents, code, expectedShipping] of [[9999, "", 1000], [10000, "", 0], [10000, memberCode, 1000], [11111, memberCode, 0]]) {
    const data = flatCatalog(priceCents);
    const h = harness({ catalog: data, shippingConfig: { enabled: true }, fetchImpl: async () => { throw Error("No carrier request expected"); } });
    const response = await h.request("checkout", body({ fulfillment: "shipping", memberCode: code, address, shippingCents: 1 }));
    assert.equal(response.status, 200);
    const params = h.calls.sessions[0].params;
    assert.equal(params.shipping_options[0].shipping_rate_data.fixed_amount.amount, expectedShipping);
    assert.equal(params.shipping_options[0].shipping_rate_data.display_name, "Standard USPS shipping");
    assert.equal(params.shipping_options[0].shipping_rate_data.tax_behavior, "exclusive");
    assert.equal(params.shipping_options[0].shipping_rate_data.tax_code, "txcd_92010001");
    assert.equal(params.payment_intent_data.metadata.shippoRateId, undefined);
    assert.equal(h.calls.customers[0].params.shipping.address.line1, address.street1);
    assert.equal(h.store.read().reservations[attempt].shippingCents, expectedShipping);
    assert.equal(JSON.stringify(h.store.read()).includes(address.street1), false);
    const paid = sessionFor(h.store.read().reservations[attempt], { payment_status: "paid", status: "complete" });
    await settleSession(h.store, data, paid, time); await settleSession(h.store, data, paid, time + 1);
    assert.equal(h.store.read().available["patch-blue"], 5);
  }
});

test("flat-fee shipping stays closed until enabled and rejects incomplete or non-US destinations before stock is reserved", async () => {
  const h = harness({ catalog: flatCatalog(), shippingConfig: { enabled: true } });
  for (const destination of [undefined, { ...address, zip: "bad" }, { ...address, street1: "" }, { ...address, country: "CA" }]) {
    assert.equal((await h.request("checkout", body({ fulfillment: "shipping", address: destination }))).status, 400);
  }
  assert.equal(h.calls.sessions.length, 0); assert.equal(h.store.read().available["patch-blue"], 6);
  const closed = harness({ catalog: flatCatalog(), shippingConfig: { enabled: false } });
  assert.equal((await closed.request("checkout", body({ fulfillment: "shipping", address }))).status, 503);
  assert.equal(closed.calls.sessions.length, 0); assert.equal(closed.store.read().available["patch-blue"], 6);
  assert.equal((await closed.request("checkout", body())).status, 200);
});

test("changing a flat-fee delivery address cannot reuse an earlier checkout attempt", async () => {
  const h = harness({ catalog: flatCatalog(), shippingConfig: { enabled: true } });
  assert.equal((await h.request("checkout", body({ fulfillment: "shipping", address }))).status, 200);
  assert.equal((await h.request("checkout", body({ fulfillment: "shipping", address: { ...address, street1: "456 Other St" } }))).status, 409);
  assert.equal(h.calls.sessions.length, 1); assert.equal(h.store.read().available["patch-blue"], 5);
});

test("free-shipping qualification cannot override pickup-only or studio-only restrictions", async () => {
  for (const restriction of [{ fulfillment: "pickup_only" }, { purchaseMode: "studio_only" }]) {
    const data = flatCatalog(20000); Object.assign(data.products[0], restriction);
    const h = harness({ catalog: data, shippingConfig: { enabled: true } });
    for (const action of ["quote", "shipping", "checkout"]) assert.equal((await h.request(action, body({ fulfillment: "shipping", address }))).status, 400);
    assert.equal(h.calls.sessions.length, 0); assert.equal(h.store.read().available["patch-blue"], 6);
  }
});

test("studio-only items cannot be quoted or checked out even with a valid price and stock", async () => {
  const restricted = structuredClone(catalog);
  restricted.products[0].purchaseMode = "studio_only";
  const h = harness({ catalog: restricted });
  assert.throws(() => normalizeCart(body().items, restricted), /studio only/);
  for (const action of ["quote", "checkout"]) assert.equal((await h.request(action, body())).status, 400);
  assert.equal(h.calls.sessions.length, 0);
  assert.equal(h.store.read().available["patch-blue"], 6);
});

test("a mixed bag containing pickup-only items cannot request shipping or reserve shipping stock", async () => {
  const restricted = structuredClone(catalog);
  restricted.products[0].fulfillment = "pickup_only";
  const items = [{ variantId: "patch-blue", quantity: 1 }, { variantId: "sauce-mild", quantity: 1 }];
  assert.equal(quoteCart(body({ items }), restricted, env).fulfillment, "pickup");
  assert.throws(() => quoteCart(body({ items, fulfillment: "shipping" }), restricted, env), /pickup only/);
  let carrierRequests = 0;
  const h = harness({ catalog: restricted, shippingConfig: { enabled: true }, env: { SHIPPO_API_KEY: "test-only" }, fetchImpl: async () => { carrierRequests++; throw Error("Must not contact carrier"); } });
  for (const action of ["quote", "shipping", "checkout"]) assert.equal((await h.request(action, body({ items, fulfillment: "shipping", address }))).status, 400);
  assert.equal(carrierRequests, 0); assert.equal(h.calls.sessions.length, 0);
  assert.equal(h.store.read().available["patch-blue"], 6);
});

test("studio galleries and pickup-only items do not require shipping weights to open configured shipping", async () => {
  const restricted = structuredClone(catalog);
  restricted.products[1].fulfillment = "pickup_only";
  restricted.products.push({ id: "ornaments", name: "Ornament gallery", purchaseMode: "studio_only", variants: [{ id: "ornament-studio", priceCents: null }] });
  const h = harness({ catalog: restricted, env: { SHOP_MODE: "live", STRIPE_SECRET_KEY: "rk_live_test_fixture", CONTEXT: "production", SHOP_ORIGIN: "https://floatarete.com", SHIPPO_API_KEY: "test-only" }, shippingConfig: { enabled: true, rules: [{}], weightsOz: { "patch-blue": { value: 2, verified: true } } } });
  const result = await (await h.request("catalog", null, { method: "GET" })).json();
  assert.equal(result.checkoutEnabled, true);
});

test("ground-only sanitizer cannot be sent to military addresses, even with free shipping or client overrides", async () => {
  for (const price of [9000, 10000]) {
    const data = flatCatalog(price);
    data.products[0].fulfillment = "ground_only";
    data.products[0].name = "Hand sanitizer";
    let carrierRequests = 0;
    const h = harness({ catalog: data, shippingConfig: { enabled: true }, fetchImpl: async () => { carrierRequests++; throw Error("Carrier must not be contacted"); } });
    const before = h.store.read();
    for (const destination of [
      { state: "AA", city: "APO", zip: "34002" }, { state: "AE", city: "FPO", zip: "09012" },
      { state: "AP", city: "DPO", zip: "96205" }, { state: "NC", city: "A.P.O.", zip: "27510" },
      { state: "NC", city: "Carrboro", zip: "09012" }, { state: "FL", city: "Apopka", zip: "34002" },
      { state: "CA", city: "San Diego", zip: "96605-1234" },
    ]) for (const action of ["quote", "shipping", "checkout"]) {
      const result = await h.request(action, body({ fulfillment: "shipping", address: { ...address, ...destination }, shippingGroundOnly: false, productFulfillment: "standard", shippingCents: 0 }));
      assert.equal(result.status, 400);
      assert.match((await result.json()).error, /APO, FPO or DPO/);
    }
    assert.equal(carrierRequests, 0);
    assert.equal(h.calls.customers.length, 0); assert.equal(h.calls.sessions.length, 0);
    assert.deepEqual(h.store.read(), before);
  }
});

test("mixed ground-only bags can ship to ordinary US addresses or use free pickup", async () => {
  const data = flatCatalog(9000); data.products[0].fulfillment = "ground_only";
  const h = harness({ catalog: data, shippingConfig: { enabled: true } });
  const items = [{ variantId: "patch-blue", quantity: 1 }, { variantId: "sauce-mild", quantity: 1 }];
  const destination = { ...address, city: "Apopka", state: "FL", zip: "32703" };
  assert.equal((await h.request("checkout", body({ items, fulfillment: "shipping", address: destination }))).status, 200);
  const params = h.calls.sessions[0].params;
  assert.equal(params.shipping_options[0].shipping_rate_data.display_name, "USPS ground shipping");
  assert.equal(params.shipping_options[0].shipping_rate_data.fixed_amount.amount, 1000);
  assert.equal(params.shipping_options[0].shipping_rate_data.tax_behavior, "exclusive");
  assert.equal(params.shipping_options[0].shipping_rate_data.tax_code, "txcd_92010001");
  const pickup = harness({ catalog: data });
  assert.equal((await pickup.request("checkout", body({ items, fulfillment: "pickup" }))).status, 200);
  assert.equal(pickup.calls.sessions[0].params.shipping_options, undefined);
});

test("legacy carrier pricing cannot offer unreviewed air services for ground-only goods", async () => {
  const data = structuredClone(catalog); data.products[0].fulfillment = "ground_only";
  let carrierRequests = 0;
  const h = harness({ catalog: data, shippingConfig: { enabled: true }, env: { SHIPPO_API_KEY: "test-only" }, fetchImpl: async () => { carrierRequests++; throw Error("No quote request expected"); } });
  assert.equal((await h.request("shipping", body({ fulfillment: "shipping", address }))).status, 503);
  assert.equal(carrierRequests, 0);
});

test("flat-fee live checkout requires fulfillment review but not weights for unavailable products", async () => {
  const settings = { SHOP_MODE: "live", STRIPE_SECRET_KEY: "rk_live_test_fixture", CONTEXT: "production", SHOP_ORIGIN: "https://floatarete.com" };
  for (const reviewed of [false, undefined, true]) {
    const data = flatCatalog();
    const h = harness({ catalog: data, env: settings, shippingConfig: { enabled: true, fulfillmentReviewed: reviewed, weightsOz: {}, rules: [] } });
    assert.equal((await (await h.request("catalog", undefined, { method: "GET" })).json()).checkoutEnabled, reviewed === true);
  }
  for (const options of [{ env: { ...settings, SHOP_CHECKOUT_ENABLED: "0" } }, { catalog: { ...flatCatalog(), checkoutEnabled: false }, env: settings }, { env: settings, shippingConfig: { enabled: false, fulfillmentReviewed: true } }]) {
    const h = harness({ catalog: flatCatalog(), env: settings, shippingConfig: { enabled: true, fulfillmentReviewed: true }, ...options });
    assert.equal((await (await h.request("catalog", undefined, { method: "GET" })).json()).checkoutEnabled, false);
  }
});

test("mixed groceries and candy use their own reviewed tax categories, ignoring client and legacy overrides", async () => {
  const data = structuredClone(catalog); data.products[0].category = "Pantry";
  const h = harness({ catalog: data, taxConfig: { products: { patches: { code: "txcd_40100001", verified: true }, sauce: { code: "txcd_40040000", verified: true } } } });
  assert.equal((await h.request("checkout", body({ items: [{ variantId: "patch-blue", quantity: 1 }, { variantId: "sauce-mild", quantity: 1 }], tax_code: "txcd_00000000", taxCode: "txcd_00000000" }))).status, 200);
  assert.deepEqual(h.calls.sessions[0].params.line_items.map(line => line.price_data.product_data.tax_code), ["txcd_40100001", "txcd_40040000"]);
  assert.ok(h.calls.sessions[0].params.line_items.every(line => line.price_data.tax_behavior === "exclusive"));
  assert.equal(h.calls.sessions[0].params.automatic_tax.enabled, true);
});

test("unreviewed and unsupported food tax categories never reserve stock or create payment pages", async () => {
  for (const entry of [undefined, { code: "txcd_40100001", verified: false }, { code: "txcd_12345678", verified: true }, { code: "txcd_40060003", verified: true }]) {
    const h = harness({ taxConfig: { products: entry ? { sauce: entry } : {} } });
    const before = h.store.read();
    const result = await h.request("checkout", body({ items: [{ variantId: "sauce-mild", quantity: 1 }], taxCode: "txcd_40040000" }));
    assert.equal(result.status, 503);
    assert.equal(h.calls.customers.length, 0); assert.equal(h.calls.sessions.length, 0);
    assert.deepEqual(h.store.read(), before);
    const published = await (await h.request("catalog", undefined, { method: "GET" })).json();
    assert.equal(published.products.find(product => product.id === "sauce").variants[0].stock, 0);
    assert.equal(published.products.find(product => product.id === "sauce").variants[0].availability, "coming_soon");
    assert.ok(published.products.find(product => product.id === "patches").variants[0].stock > 0);
  }
});

test("private product-tax review notes do not appear in the customer catalogue", async () => {
  const h = harness({ taxConfig: { products: { sauce: { code: "txcd_40040000", verified: true, reviewNote: "PRIVATE_TAX_REVIEW_ONLY" } } } });
  const text = await (await h.request("catalog", undefined, { method: "GET" })).text();
  assert.ok(!text.includes("PRIVATE_TAX_REVIEW_ONLY")); assert.ok(!text.includes("txcd_40040000")); assert.ok(!text.includes("verified"));
});

test("simultaneous shoppers cannot both reserve the last unit", async () => {
  const store = memoryStore(stocked(1)); const quote = quoteCart(body(), catalog, env);
  const results = await Promise.allSettled([reserveStock(store, catalog, quote, attempt, time), reserveStock(store, catalog, quote, "attempt_test_000000000002", time)]);
  assert.equal(results.filter((entry) => entry.status === "fulfilled").length, 1);
  assert.equal(results.find((entry) => entry.status === "rejected").reason.status, 409);
  assert.equal(store.read().available["patch-blue"], 0);
});

test("retrying checkout reserves once and does not accept a changed bag", async () => {
  const store = memoryStore(stocked(3)); const quote = quoteCart(body(), catalog, env);
  await Promise.all([reserveStock(store, catalog, quote, attempt, time), reserveStock(store, catalog, quote, attempt, time)]);
  assert.equal(store.read().available["patch-blue"], 2);
  await assert.rejects(reserveStock(store, catalog, quoteCart(body({ items: [{ variantId: "patch-blue", quantity: 2 }] }), catalog, env), attempt, time), /bag changed/);
});

test("confirmed payments and repeated events use stock only once", async () => {
  const store = memoryStore(stocked(2));
  const { result } = await reserveStock(store, catalog, quoteCart(body(), catalog, env), attempt, time);
  await attachSession(store, catalog, attempt, "cs_test_order1");
  const paid = sessionFor(result, { payment_status: "paid", status: "complete" });
  await settleSession(store, catalog, paid, time); await settleSession(store, catalog, paid, time + 1);
  await settleSession(store, catalog, { ...paid, payment_status: "unpaid", status: "expired" }, time + 2);
  assert.equal(store.read().available["patch-blue"], 1); assert.equal(store.read().reservations[attempt].status, "paid");
  assert.equal(store.read().reservations[attempt].paidAt, time);
});

test("unpaid completion is not a sale; confirmed expiry restores stock only once", async () => {
  const store = memoryStore(stocked(2));
  const { result } = await reserveStock(store, catalog, quoteCart(body(), catalog, env), attempt, time);
  const session = sessionFor(result, { status: "complete" });
  await settleSession(store, catalog, session, time);
  assert.equal(store.read().reservations[attempt].status, "reserved");
  await settleSession(store, catalog, { ...session, status: "expired" }, time);
  await settleSession(store, catalog, { ...session, status: "expired" }, time);
  assert.equal(store.read().available["patch-blue"], 2);
  await assert.rejects(settleSession(store, catalog, { ...session, payment_status: "paid" }, time), /stock review/);
});

test("a mismatched session or changed payment totals cannot settle an order", async () => {
  const store = memoryStore(stocked());
  const { result } = await reserveStock(store, catalog, quoteCart(body(), catalog, env), attempt, time);
  await attachSession(store, catalog, attempt, "cs_test_order1");
  await assert.rejects(settleSession(store, catalog, sessionFor(result, { id: "cs_test_other", payment_status: "paid" })), /Unknown/);
  await assert.rejects(settleSession(store, catalog, sessionFor(result, { amount_subtotal: 1, payment_status: "paid" })), /totals/);
  assert.equal(store.read().reservations[attempt].status, "reserved");
});

test("signed shipping prices reject tampering, expiry, and a different bag", async () => {
  const payload = { address, cartHash: cartHash(quoteCart(body(), catalog, env).lines), amountCents: 700, rateId: "rate_test", label: "USPS Ground Advantage", expiresAt: time + 1000 };
  const token = signQuote(payload, env.SHOP_ADMIN_KEY);
  assert.deepEqual(readQuote(token, env.SHOP_ADMIN_KEY, time), payload);
  assert.throws(() => readQuote(`${token}x`, env.SHOP_ADMIN_KEY, time));
  assert.throws(() => readQuote(token, env.SHOP_ADMIN_KEY, time + 1001), /expired/);
  const h = harness();
  assert.equal((await h.request("quote", body({ fulfillment: "shipping", shippingToken: token, items: [{ variantId: "patch-blue", quantity: 2 }] }))).status, 400);
  const response = await h.request("quote", body({ fulfillment: "shipping", shippingToken: token, memberCode }));
  const result = await response.json();
  assert.equal(result.discountCents, 140); assert.equal(result.shippingCents, 700); assert.equal(result.totalBeforeTaxCents, 1959);
});

test("private stock access requires the key and rejects stale daily adjustments", async () => {
  const h = harness();
  assert.equal((await h.request("inventory", null, { method: "GET" })).status, 401);
  assert.equal((await harness({ env: { SHOP_ADMIN_KEY: undefined } }).request("inventory", null, { method: "GET", headers: { authorization: "Bearer undefined" } })).status, 401);
  const headers = { authorization: `Bearer ${env.SHOP_ADMIN_KEY}` };
  const current = await (await h.request("inventory", null, { method: "GET", headers })).json();
  assert.equal(current.setup.configured, true);
  assert.equal(current.setup.checkoutEnabled, true);
  assert.equal(current.setup.taxReady, true);
  for (const secret of [env.SHOP_ADMIN_KEY, env.STRIPE_SECRET_KEY, env.STRIPE_WEBHOOK_SECRET]) assert.equal(JSON.stringify(current).includes(secret), false);
  assert.equal((await (await h.request("catalog", null, { method: "GET" })).json()).setup, undefined);
  await reserveStock(h.store, catalog, quoteCart(body(), catalog, env), attempt, time);
  const stale = await h.request("inventory", { etag: current.etag, boulevardOnHand: { "patch-blue": 10 } }, { method: "PUT", headers });
  assert.equal(stale.status, 409); assert.equal(h.store.read().available["patch-blue"], 5);
  const latest = await h.store.getWithMetadata();
  await updateInventory(h.store, catalog, { etag: latest.etag, boulevardOnHand: { "patch-blue": 5 } }, time);
  assert.equal(h.store.read().available["patch-blue"], 3); assert.equal(h.store.read().checkedAt, new Date(time).toISOString());
});

test("preview, missing setup, and nonproduction live configuration cannot take payments", async () => {
  for (const options of [{ preview: true }, { catalog: { ...catalog, checkoutEnabled: false } }, { env: { SHOP_TAX_READY: "0" } }, { env: { STRIPE_WEBHOOK_SECRET: "" } }, { env: { SHOP_MODE: "live", STRIPE_SECRET_KEY: "sk_live_not_a_real_key", CONTEXT: "deploy-preview", SHOP_ORIGIN: "https://floatarete.com" } }]) {
    const h = harness(options); const response = await h.request("checkout", body());
    assert.equal(response.status, 503); assert.equal(h.calls.sessions.length, 0); assert.equal(h.store.read().available["patch-blue"], 6);
  }
});

test("daily checks distinguish reserved items from paid orders already recorded in Boulevard", async () => {
  const store = memoryStore(stocked(4));
  const { result } = await reserveStock(store, catalog, quoteCart(body({ items: [{ variantId: "patch-blue", quantity: 2 }] }), catalog, env), attempt, time);
  assert.deepEqual(inventoryDeductions(store.read()), { held: { "patch-blue": 2 }, paidNotRecorded: {} });
  await settleSession(store, catalog, sessionFor(result, { payment_status: "paid", status: "complete" }), time);
  assert.deepEqual(inventoryDeductions(store.read()), { held: {}, paidNotRecorded: { "patch-blue": 2 } });
  const snapshot = await store.getWithMetadata();
  await updateInventory(store, catalog, { etag: snapshot.etag, boulevardOnHand: { "patch-blue": 3 }, boulevardRecordedOrders: [attempt] }, time);
  assert.deepEqual(inventoryDeductions(store.read()), { held: {}, paidNotRecorded: {} });
  assert.equal(store.read().available["patch-blue"], 2); // Recording does not restock a sale.
  await assert.rejects(updateInventory(store, catalog, { etag: (await store.getWithMetadata()).etag, boulevardOnHand: { "patch-blue": 3 }, boulevardRecordedOrders: ["unknown"] }, time), /confirmed paid/);
});

test("daily stock keeps one of each option in store and never makes unknown stock sellable", () => {
  for (const [onHand, expected] of [[5,4], [2,1], [1,0], [0,0], [-4,0], [null,0]]) {
    const rows = reviewInventory(emptyStock(catalog), catalog, { etag: "new", boulevardOnHand: { "patch-blue": onHand, "sauce-mild": 2 } });
    assert.equal(rows[0].onlineAvailable, expected); assert.equal(rows[0].buffer, 1); assert.equal(rows[1].onlineAvailable, 1);
  }
});

test("inventory previews do not change stock and applying the same count never subtracts the buffer twice", async () => {
  const h = harness(); const headers = { authorization: `Bearer ${env.SHOP_ADMIN_KEY}` };
  const proposal = { etag: "1", boulevardOnHand: { "patch-blue": 5 } };
  const preview = await (await h.request("inventory", proposal, { headers })).json();
  assert.equal(preview.previewOnly, true); assert.equal(preview.rows[0].onlineAvailable, 4); assert.equal(h.store.read().available["patch-blue"], 6);
  assert.equal((await h.request("inventory", proposal, { method: "PUT", headers })).status, 200);
  assert.equal(h.store.read().available["patch-blue"], 4);
  proposal.etag = (await h.store.getWithMetadata()).etag;
  await h.request("inventory", proposal, { method: "PUT", headers });
  assert.equal(h.store.read().available["patch-blue"], 4);
  assert.equal((await h.request("inventory", { etag: proposal.etag, available: { "patch-blue": 50 } }, { method: "PUT", headers })).status, 409);
  assert.equal((await h.request("inventory", { etag: (await h.store.getWithMetadata()).etag, available: { "patch-blue": 50 } }, { method: "PUT", headers })).status, 400);
});

test("unpaid checkout expiry cannot put the store buffer back on sale after an in-store sale", async () => {
  const store = memoryStore(stocked(2));
  const { result } = await reserveStock(store, catalog, quoteCart(body({ items: [{ variantId: "patch-blue", quantity: 2 }] }), catalog, env), attempt, time);
  await updateInventory(store, catalog, { etag: (await store.getWithMetadata()).etag, boulevardOnHand: { "patch-blue": 2 } }, time);
  await settleSession(store, catalog, sessionFor(result, { status: "expired" }), time);
  assert.equal(store.read().available["patch-blue"], 1);
  await updateInventory(store, catalog, { etag: (await store.getWithMetadata()).etag, boulevardOnHand: { "patch-blue": 1 } }, time);
  assert.equal(store.read().available["patch-blue"], 0);
});

test("cross-site requests and the generic checkout route cannot bypass protections", async () => {
  const h = harness();
  assert.equal((await h.request("checkout", body(), { allowCheckout: false })).status, 405);
  assert.equal((await h.request("checkout", body(), { headers: { origin: "https://other.example.com" } })).status, 403);
  assert.equal(h.calls.sessions.length, 0);
});

test("a different Stripe merchant is refused before any stock reservation", async () => {
  const h = harness({ account: "acct_wrong_merchant" });
  assert.equal((await h.request("checkout", body())).status, 503);
  assert.equal(h.calls.sessions.length, 0); assert.equal(h.store.read().available["patch-blue"], 6);
});

test("checkout uses server prices, the private 10% coupon, and an idempotent session", async () => {
  const h = harness(); const request = body({ memberCode, items: [{ variantId: "patch-blue", quantity: 2, priceCents: 1 }] });
  assert.equal((await h.request("checkout", request)).status, 200);
  assert.equal((await h.request("checkout", request)).status, 200);
  assert.equal(h.calls.sessions.length, 1); assert.equal(h.store.read().available["patch-blue"], 4);
  const { params, config } = h.calls.sessions[0];
  assert.equal(params.line_items[0].price_data.unit_amount, 1399); assert.equal(params.line_items[0].quantity, 2);
  assert.equal(params.ui_mode, "hosted_page"); assert.equal(params.automatic_tax.enabled, true);
  assert.deepEqual(params.allowed_payment_method_types, ["card"]);
  assert.equal(params.payment_method_types, undefined);
  assert.deepEqual(params.discounts, [{ coupon: "coupon_test" }]); assert.equal(params.allow_promotion_codes, undefined);
  assert.equal(params.shipping_options, undefined); assert.equal(config.idempotencyKey, `arete-checkout-${attempt}`);
  assert.equal(h.calls.customers[0].params.shipping.address.postal_code, "27510");
  assert.equal(h.calls.customers[0].params.metadata.fulfillment, "pickup");
  assert.equal(params.name_collection.individual.enabled, true);
  assert.equal(params.expires_at, Math.floor(time / 1000) + 31 * 60);
});

test("a wrongly configured coupon or unconfirmed food tax category blocks checkout", async () => {
  for (const coupon of [{ valid: false, percent_off: 10 }, { valid: true, percent_off: 20 }, { valid: true, percent_off: 10, applies_to: { products: ["other"] } }]) {
    const h = harness({ coupon }); assert.equal((await h.request("checkout", body({ memberCode }))).status, 503); assert.equal(h.calls.sessions.length, 0);
  }
  const h = harness({ taxConfig: { products: {} } });
  assert.equal((await h.request("checkout", body({ items: [{ variantId: "sauce-mild", quantity: 1 }] }))).status, 503);
});

test("shipping quotes require accepted item weights and use only carrier rate requests", async () => {
  const shippingConfig = { enabled: true, origin: { street1: "213 E Braxton Foushee St", city: "Carrboro", state: "NC", zip: "27510", country: "US" }, weightsOz: { "patch-blue": { value: 2.2, verified: true }, "sauce-mild": { value: 10, verified: true } }, rules: [{ maxUnits: 4, categories: ["Self-care", "Pantry"], lengthIn: 8, widthIn: 6, heightIn: 4, packingOz: 2 }], allowedServices: [] };
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push({ url, options });
    return new Response(JSON.stringify({ rates: [
      { object_id: "rate_expensive", amount: "10.00", currency: "USD", provider: "UPS", servicelevel: { name: "Ground", token: "ups_ground" } },
      { object_id: "rate_wrong_currency", amount: "1.00", currency: "EUR", provider: "X", servicelevel: { name: "X" } },
      { object_id: "rate_cheaper", amount: "6.75", currency: "USD", provider: "USPS", servicelevel: { name: "Ground Advantage", token: "usps_ground_advantage" }, estimated_days: 3 },
    ] }), { status: 200 });
  };
  const h = harness({ shippingConfig, fetchImpl, env: { SHIPPO_API_KEY: "shippo_test_not_real" } });
  const response = await h.request("shipping", body({ address })); assert.equal(response.status, 200);
  const result = await response.json(); assert.equal(result.rates.length, 2); assert.equal(result.rates[0].amountCents, 675);
  assert.equal(requests[0].url, "https://api.goshippo.com/shipments/");
  const submitted = JSON.parse(requests[0].options.body); assert.equal(submitted.parcels[0].weight, "5"); assert.equal(submitted.async, false);
  const checkout = await h.request("checkout", body({ fulfillment: "shipping", shippingToken: result.rates[0].token, address: { ...address, street1: "Do not use this" } }));
  assert.equal(checkout.status, 200);
  assert.equal(h.calls.customers[0].params.shipping.address.line1, address.street1);
  assert.equal(h.calls.sessions[0].params.shipping_address_collection, undefined);
  assert.equal(h.calls.sessions[0].params.shipping_options[0].shipping_rate_data.fixed_amount.amount, 675);
  assert.equal(JSON.stringify(h.store.read()).includes(address.street1), false);
  assert.equal(requests.length, 1); // No label purchase or transaction endpoint.
  const unmeasured = structuredClone(shippingConfig); unmeasured.weightsOz["patch-blue"].verified = false;
  assert.equal((await harness({ shippingConfig: unmeasured, fetchImpl, env: { SHIPPO_API_KEY: "shippo_test_not_real" } }).request("shipping", body({ address }))).status, 503);
  assert.equal(requests.length, 1);
});

test("Faire weight inputs retain sources and cover every option at flat-rate launch", async () => {
  const config = JSON.parse(await readFile(new URL('../shop-shipping.json', import.meta.url), 'utf8'));
  const data = await loadCatalog();
  const ids = data.products.filter((product) => product.purchaseMode !== "studio_only").flatMap((product) => product.variants.map((variant) => variant.id));
  assert.deepEqual(Object.keys(config.weightsOz).sort(), ids.sort());
  assert.equal(config.enabled, true); assert.equal(config.fulfillmentReviewed, true); assert.equal(config.weightPolicy.scaleAvailable, true);
  assert.ok(Object.values(config.weightsOz).filter((entry) => entry.verified).length >= 22);
  assert.equal(config.weightsOz['e6f156c896ecae'].value, 32);
  assert.equal(config.weightsOz['e6f156c896ecae'].verified, false);
  assert.equal(config.weightsOz['a469a73bad4851'].value, null);
  assert.equal(config.weightsOz['29893012d0cb15'].value, null);
  assert.equal(config.weightsOz['3fdf0293840930'].value, 0.5);
  for (const entry of Object.values(config.weightsOz)) if (entry.verified) { assert.ok(entry.value > 0); assert.match(entry.source, /^faire/); }
});

test("the signed Stripe webhook confirms payments even while new checkout is paused", async () => {
  const h = harness(); await h.request("checkout", body());
  const session = h.sessions.get("cs_test_order1"); session.payment_status = "paid"; session.status = "complete";
  const paused = harness({ store: h.store, env: { SHOP_CHECKOUT_ENABLED: "0" } }); paused.sessions.set(session.id, session);
  const payload = JSON.stringify({ id: "evt_test", type: "checkout.session.completed", data: { object: { id: session.id, metadata: session.metadata } } });
  const signature = h.stripe.webhooks.generateTestHeaderString({ payload, secret: env.STRIPE_WEBHOOK_SECRET });
  const makeRequest = (value) => new Request("https://preview.example.com/.netlify/functions/stripe-webhook", { method: "POST", headers: { "stripe-signature": value }, body: payload });
  assert.equal((await paused.webhook(makeRequest("invalid"))).status, 400);
  assert.equal((await paused.webhook(makeRequest(signature))).status, 200);
  assert.equal((await paused.webhook(makeRequest(signature))).status, 200);
  assert.equal(h.store.read().reservations[attempt].status, "paid"); assert.equal(h.store.read().available["patch-blue"], 5);
});

test("clock expiry alone never restores an uncertain checkout reservation", async () => {
  const store = memoryStore(stocked(1)); await reserveStock(store, catalog, quoteCart(body(), catalog, env), attempt, time - 2 * 60 * 60 * 1000);
  const h = harness({ store }); const response = await h.request("catalog", null, { method: "GET" });
  assert.equal(response.status, 200); assert.equal(h.store.read().available["patch-blue"], 0); assert.equal(h.calls.retrieves.length, 0);
});

test("public catalogue contains no member code, stock key, or customer records", async () => {
  const h = harness(); const text = await (await h.request("catalog", null, { method: "GET" })).text();
  assert.equal(text.includes(memberCode), false); assert.equal(text.includes(env.SHOP_ADMIN_KEY), false); assert.equal(text.includes("reservations"), false);
});

test("the approved launch catalogue has real images and enables stock-controlled checkout", async () => {
  const data = await loadCatalog();
  assert.deepEqual(data.shippingPolicy, { type: "flat_rate", carrier: "USPS", flatRateCents: 1000, freeShippingMinimumCents: 10000, thresholdBasis: "after_discounts_before_tax" });
  assert.equal(data.checkoutEnabled, true); assert.equal(data.products.length, 71); // 74 listings; the four Nodpod colors are one product
  const variants = data.products.flatMap((product) => product.variants);
  assert.equal(new Set(variants.map((variant) => variant.id)).size, variants.length);
  assert.equal(data.products.some((product) => /rogue|mureti|champion green|mole hollow/i.test(product.brand)), false);
  for (const product of data.products) for (const variant of product.variants) { if (product.purchaseMode !== "studio_only") assert.ok(variant.priceCents > 0); assert.match(variant.image, /^assets\/shop\/[a-f0-9]+\.jpg$/); assert.equal(variant.stock, null); }
  for (const product of data.products.filter((product) => product.brand === "Dandarah")) assert.equal(product.purchaseMode, "studio_only");
  const ornaments = data.products.filter((product) => product.brand === "Dandarah" && /Ornaments/.test(product.name));
  assert.equal(ornaments.length, 1); assert.equal(ornaments[0].purchaseMode, "studio_only");
  assert.equal(ornaments[0].images.length, 9); assert.equal(ornaments[0].variants.length, 1);
  assert.equal(data.products.find((product) => product.name === "Incense Matches").fulfillment, "pickup_only");
  assert.equal(data.products.find((product) => product.name === "Tarot Incense Matches").variants[0].priceCents, 500);
  assert.equal(data.products.find((product) => product.name === "Incense Matches").variants[0].priceCents, 300);
});

const saleStart = Date.parse("2026-12-26T05:00:00Z");
const saleEnd = Date.parse("2027-01-02T05:00:00Z");

test("retail sale uses Eastern midnight on every request without changing saved prices or stock", async () => {
  const source = await loadCatalog();
  const original = structuredClone(source);
  const options = { catalog: source, time: saleStart - 1 };
  const h = harness(options);
  const read = async () => (await h.request("catalog", null, {method: "GET"})).json();
  const before = await read();
  assert.equal(before.saleEndsAt, undefined);
  for (options.time of [saleStart, Date.parse("2026-12-31T17:00:00Z"), saleEnd - 1]) {
    const sale = await read();
    assert.equal(sale.saleEndsAt, saleEnd);
    assert.equal(sale.memberDiscountEnabled, false);
    for (const [i, product] of sale.products.entries()) {
      const regular = before.products[i];
      assert.equal(product.purchaseMode, regular.purchaseMode);
      assert.equal(product.fulfillment, regular.fulfillment);
      if (regular.priceRangeCents) {
        assert.deepEqual(product.regularRangeCents, regular.priceRangeCents);
        assert.deepEqual(product.priceRangeCents, regular.priceRangeCents.map(n => Math.round(n * 7 / 10)));
      }
      for (const [j, variant] of product.variants.entries()) {
        const saved = regular.variants[j];
        assert.equal(variant.stock, saved.stock);
        if (saved.priceCents == null) assert.equal(variant.priceCents, null);
        else {
          assert.equal(variant.regularPriceCents, saved.priceCents);
          assert.equal(variant.priceCents, Math.round(saved.priceCents * 7 / 10));
        }
      }
    }
  }
  options.time = saleEnd;
  assert.deepEqual(await read(), { ...before, serverTime: saleEnd });
  assert.deepEqual(source, original);
});

test("automatic retail pricing goes to checkout once, with free pickup or unchanged shipping", async () => {
  for (const [fulfillment, quantity, fee] of [["pickup", 1, 0], ["pickup", 2, 0], ["shipping", 2, 1000], ["shipping", 3, 1000], ["shipping", 4, 0]]) {
    const options = {catalog: flatCatalog(4000), time: saleEnd - 1000, shippingConfig: {enabled:true}};
    const h = harness(options);
    const order = body({fulfillment, address, items:[{variantId:"patch-blue", quantity, priceCents:1}]});
    const quote = await (await h.request("quote", order)).json();
    assert.equal(quote.merchandiseCents, 2800 * quantity);
    assert.equal(quote.shippingCents, fee);
    assert.equal(quote.totalBeforeTaxCents, 2800 * quantity + fee);
    assert.equal((await h.request("checkout", {...order, expectedMerchandiseCents:quote.merchandiseCents})).status, 200);
    const {params} = h.calls.sessions[0];
    assert.equal(params.line_items[0].price_data.unit_amount, 2800);
    assert.equal(params.line_items[0].quantity, quantity);
    assert.equal(params.discounts, undefined);
    assert.equal(params.shipping_options?.[0].shipping_rate_data.fixed_amount.amount ?? 0, fee);
    assert.equal(params.automatic_tax.enabled, true);
    const session = h.sessions.get("cs_test_order1");
    Object.assign(session, {payment_status:"paid", status:"complete", amount_total:quote.totalBeforeTaxCents + 200});
    options.time = saleEnd;
    const status = await (await h.request("status", {sessionId:session.id})).json();
    assert.equal(status.paid, true);
    assert.equal(status.totalCents, session.amount_total);
    assert.equal(h.store.read().reservations[attempt].subtotalCents, quantity * 2800);
    await h.closeSaleCheckouts();
    assert.equal(h.store.read().reservations[attempt].status, "paid");
  }
});

test("no member stacking, unpaid sale checkout closes and old bag cannot silently pay more", async () => {
  const options = {catalog: flatCatalog(4000), time:saleEnd - 1};
  const h = harness(options);
  const sale = body({ memberCode, expectedMerchandiseCents:2800 });
  assert.equal((await h.request("checkout", sale)).status, 200);
  assert.equal(h.calls.coupons.length, 0);
  assert.equal(h.calls.sessions[0].params.discounts, undefined);
  assert.equal(h.store.read().available["patch-blue"], 5);
  let expired = 0;
  h.stripe.checkout.sessions.expire = async id => {
    expired++;
    return Object.assign(h.sessions.get(id), {status:"expired"});
  };
  await h.closeSaleCheckouts();
  assert.equal(expired, 0);
  options.time = saleEnd;
  const stale = body({attemptId:attempt + "2", expectedMerchandiseCents:2800});
  assert.equal((await h.request("checkout", stale)).status, 409);
  assert.equal((await h.request("checkout", {...stale,expectedMerchandiseCents:4000})).status, 200);
  assert.equal(h.calls.sessions[1].params.line_items[0].price_data.unit_amount, 4000);
  await h.closeSaleCheckouts();
  await h.closeSaleCheckouts();
  assert.equal(expired, 1);
  assert.equal(h.store.read().available["patch-blue"], 5);
  assert.equal(h.store.read().reservations[attempt].status, "released");
  assert.equal(h.store.read().reservations[stale.attemptId].status, "reserved");
  assert.equal((await (await h.request("quote",body({memberCode}))).json()).merchandiseCents, 3600);
});
