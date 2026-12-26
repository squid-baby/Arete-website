import { retailPrices } from "./shop-sale.mjs";
import { orderTools } from "./shop-orders.mjs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ShopError, ONLINE_STOCK_BUFFER, variantIndex, quoteCart, shippingCharge, needsGroundShipping, shippingDestination, signQuote, readQuote, cartHash, equalSecret, emptyStock, inventoryDeductions, reviewInventory, reserveStock, attachSession, settleSession, updateInventory } from "./shop-core.mjs";
import { productTaxCode } from "./shop-tax.mjs";

export async function loadCatalog(root = process.cwd()) {
  const html = await readFile(resolve(root, "retail.html"), "utf8");
  const data = html.match(/<script type="application\/json" id="retail-catalog-data">([\s\S]*?)<\/script>/)?.[1];
  if (!data) throw new Error("Shop catalog not found");
  return JSON.parse(data);
}

export const json = (value, status = 200) => new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });

async function readBody(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new ShopError("Please refresh the shop and try again.", 415);
  const text = await request.text();
  if (text.length > 20000) throw new ShopError("That request is too large.", 413);
  try {
    const value = JSON.parse(text);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("Invalid body");
    return value;
  } catch { throw new ShopError("Please refresh the shop and try again."); }
}

function requireSameOrigin(request, origin) {
  const supplied = request.headers.get("origin");
  if (supplied && supplied !== origin) throw new ShopError("Please start from the Areté shop.", 403);
  const fetchSite = request.headers.get("sec-fetch-site");
  if (fetchSite === "cross-site") throw new ShopError("Please start from the Areté shop.", 403);
}

export function createShopService({ catalog, store, stripe, env = {}, shippingConfig = {}, taxConfig = {}, fetchImpl = fetch, now = Date.now, preview = false }) {
  const orders = orderTools({store, stripe, env, fetchImpl});
  const variants = variantIndex(catalog);
  const origin = env.SHOP_ORIGIN || "https://floatarete.com";
  const mode = env.SHOP_MODE === "live" ? "live" : env.SHOP_MODE === "test" ? "test" : "preview";
  let accountVerified = false;

  const configured = () => Boolean(!preview && stripe && env.STRIPE_EXPECTED_ACCOUNT && env.STRIPE_WEBHOOK_SECRET && env.SHOP_ADMIN_KEY?.length >= 32 && (mode === "test" || mode === "live") && (mode !== "live" || (env.CONTEXT === "production" && origin === "https://floatarete.com")) && (mode !== "live" || /^(?:sk|rk)_live_/.test(env.STRIPE_SECRET_KEY || "")) && (mode !== "test" || /^(?:sk|rk)_test_/.test(env.STRIPE_SECRET_KEY || "")));
  const flatShipping = catalog.shippingPolicy?.type === "flat_rate";
  // Flat customer fees are independent of parcel weights. The studio weighs and
  // measures the packed parcels when buying postage, after reviewing fulfillment.
  const shippingReady = () => Boolean(shippingConfig.enabled && (flatShipping
    ? shippingConfig.fulfillmentReviewed === true
    : env.SHIPPO_API_KEY && shippingConfig.rules?.length && [...variants.values()].filter((variant) => variant.product.purchaseMode !== "studio_only" && variant.product.fulfillment !== "pickup_only").every((variant) => shippingConfig.weightsOz?.[variant.id]?.verified && shippingConfig.weightsOz[variant.id].value > 0)));
  const ready = () => Boolean(configured() && catalog.checkoutEnabled && env.SHOP_CHECKOUT_ENABLED === "1" && env.SHOP_TAX_READY === "1" && (mode === "test" || shippingReady()));

  async function verifyAccount() {
    if (!configured()) throw new ShopError("Online ordering is not open yet. Please check back soon.", 503);
    if (!accountVerified) {
      const account = await stripe.accounts.retrieve(null);
      if (account.id !== env.STRIPE_EXPECTED_ACCOUNT) throw new ShopError("Checkout is temporarily unavailable. Please contact Areté.", 503);
      accountVerified = true;
    }
  }

  async function stockSnapshot() {
    const result = await store.getWithMetadata("inventory", { type: "json", consistency: "strong" });
    return { data: result?.data || emptyStock(catalog), etag: result?.etag || "new" };
  }

  async function reconcileExpired() {
    if (!configured()) return;
    await verifyAccount();
    const { data } = await stockSnapshot();
    const pending = Object.values(data.reservations).filter((entry) => entry.status === "reserved" && entry.sessionId && entry.expiresAt * 1000 < now()).slice(0, 3);
    await Promise.all(pending.map(async (pendingOrder) => {
      // Time alone never releases stock. Stripe must confirm expiry or payment.
      const session = await stripe.checkout.sessions.retrieve(pendingOrder.sessionId);
      await settleSession(store, catalog, session, now());
    }));
  }

  async function catalogResponse() {
    await reconcileExpired();
    const { data } = await stockSnapshot();
    const isReady = ready();
    const serverTime = now();
    const priced = retailPrices(catalog, serverTime);
    return json({ ...priced, serverTime, checkoutEnabled: isReady, mode: isReady ? mode : "preview", shippingEnabled: Boolean(shippingConfig.enabled && (flatShipping || env.SHIPPO_API_KEY)), memberDiscountEnabled: !priced.saleEndsAt && Boolean(env.SHOP_MEMBER_CODE), products: priced.products.map((product) => {
      let taxReviewed = true;
      try { productTaxCode(product, taxConfig); } catch { taxReviewed = false; }
      return { ...product, variants: product.variants.map((variant) => {
        const available = taxReviewed ? data.available[variant.id] || 0 : 0;
        return { ...variant, stock: available, availability: isReady ? !taxReviewed ? "coming_soon" : available > 0 ? "available" : "sold_out" : variant.availability };
      }) };
    }) });
  }

  function shippingParcel(lines) {
    const units = lines.reduce((sum, line) => sum + line.quantity, 0);
    const categories = new Set(lines.map((line) => variants.get(line.variantId).product.category));
    const rule = shippingConfig.rules?.find((candidate) => units <= candidate.maxUnits && [...categories].every((category) => candidate.categories.includes(category)));
    if (!rule || ![rule.lengthIn, rule.widthIn, rule.heightIn, rule.packingOz].every((value) => Number.isFinite(value) && value > 0)) throw new ShopError("We don’t have a shipping option for this bag yet. Please contact Areté.", 503);
    let weight = rule.packingOz;
    for (const line of lines) {
      const item = shippingConfig.weightsOz?.[line.variantId];
      if (!item?.verified || !Number.isFinite(item.value) || item.value <= 0) throw new ShopError("Shipping for this item is not ready yet. Please check back soon.", 503);
      weight += item.value * line.quantity;
    }
    return { length: String(rule.lengthIn), width: String(rule.widthIn), height: String(rule.heightIn), distance_unit: "in", weight: String(Math.ceil(weight)), mass_unit: "oz" };
  }

  const currentQuote = body => quoteCart(body, retailPrices(catalog, now()), env);

  async function shippingRates(body) {
    const quote = currentQuote({ ...body, fulfillment: "shipping" });
    if (flatShipping) {
      shippingDestination(quote.lines, body.address, catalog);
      return json({ shippingCents: shippingCharge(quote, catalog), carrier: "USPS", label: needsGroundShipping(quote.lines, catalog) ? "USPS ground shipping" : "Standard USPS shipping" });
    }
    if (needsGroundShipping(quote.lines, catalog)) throw new ShopError("Shipping for this item is being checked. Please choose pickup for now.", 503);
    if (!shippingConfig.enabled || !env.SHIPPO_API_KEY) throw new ShopError("Shipping is being set up. You can still preview free pickup.", 503);
    const address = shippingDestination(quote.lines, body.address, catalog);
    const parcel = shippingParcel(quote.lines);
    const response = await fetchImpl("https://api.goshippo.com/shipments/", {
      method: "POST", headers: { Authorization: `ShippoToken ${env.SHIPPO_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ address_from: shippingConfig.origin, address_to: address, parcels: [parcel], async: false }),
      signal: AbortSignal.timeout(18000),
    });
    if (!response.ok) throw new ShopError("Shipping prices are unavailable right now. Please try again shortly.", 503);
    const shipment = await response.json();
    const rates = (shipment.rates || []).filter((rate) => rate.currency === "USD" && /^\d+(?:\.\d{1,2})?$/.test(String(rate.amount)) && Number(rate.amount) > 0 && rate.object_id && rate.provider && rate.servicelevel?.name && (!shippingConfig.allowedServices?.length || shippingConfig.allowedServices.includes(rate.servicelevel?.token))).sort((a, b) => Number(a.amount) - Number(b.amount)).slice(0, 3);
    if (!rates.length) throw new ShopError("No shipping options were found. Please check the address or contact Areté.");
    return json({ rates: rates.map((rate) => {
      const value = { cartHash: cartHash(quote.lines), address, rateId: rate.object_id, amountCents: Math.round(Number(rate.amount) * 100), label: `${rate.provider} ${rate.servicelevel.name}`, expiresAt: now() + 15 * 60 * 1000 };
      return { label: value.label, amountCents: value.amountCents, estimatedDays: Number.isInteger(rate.estimated_days) ? rate.estimated_days : null, token: signQuote(value, env.SHOP_ADMIN_KEY) };
    }) });
  }

  function withShipping(body, quote) {
    if (quote.fulfillment === "pickup") return quote;
    if (flatShipping) {
      if (!shippingConfig.enabled) throw new ShopError("Shipping is being set up. Please choose free pickup for now.", 503);
      return { ...quote, shipping: { address: shippingDestination(quote.lines, body.address, catalog), amountCents: shippingCharge(quote, catalog), label: needsGroundShipping(quote.lines, catalog) ? "USPS ground shipping" : "Standard USPS shipping" } };
    }
    const shipping = readQuote(body.shippingToken, env.SHOP_ADMIN_KEY, now());
    if (shipping.cartHash !== cartHash(quote.lines) || !Number.isInteger(shipping.amountCents) || shipping.amountCents <= 0 || !shipping.rateId || !shipping.label) throw new ShopError("Your bag changed. Please calculate shipping again.");
    shippingDestination(quote.lines, shipping.address, catalog);
    if (needsGroundShipping(quote.lines, catalog)) throw new ShopError("Please choose pickup while shipping for this item is being checked.", 503);
    return { ...quote, shipping };
  }

  async function checkCoupon(quote) {
    if (!quote.memberDiscount) return;
    if (!env.SHOP_MEMBER_COUPON_ID) throw new ShopError("The member discount is temporarily unavailable. Please contact Areté.", 503);
    const coupon = await stripe.coupons.retrieve(env.SHOP_MEMBER_COUPON_ID);
    if (!coupon.valid || coupon.percent_off !== 10 || coupon.amount_off || coupon.applies_to?.products?.length) throw new ShopError("The member discount is temporarily unavailable. Please contact Areté.", 503);
  }

  async function createCheckout(body) {
    if (!ready()) throw new ShopError("Online ordering is not open yet. Please check back soon.", 503);
    await verifyAccount();
    const quote = withShipping(body, currentQuote(body));
    if (body.expectedMerchandiseCents !== undefined && body.expectedMerchandiseCents !== quote.merchandiseCents) {
      throw new ShopError("Prices have changed. Please refresh the shop and review your bag before paying.", 409);
    }
    await checkCoupon(quote);
    // Classify each product before reserving stock. A single food-code fallback
    // cannot safely cover groceries, drink mixes, and candy.
    const taxCodes = new Map(quote.lines.map((line) => [line.variantId, productTaxCode(variants.get(line.variantId).product, taxConfig)]));
    await reconcileExpired();
    const { result: reservation } = await reserveStock(store, catalog, quote, body.attemptId, now());
    if (reservation.sessionId) {
      const existing = await stripe.checkout.sessions.retrieve(reservation.sessionId);
      if (existing.status !== "open" || !/^https:\/\/checkout\.stripe\.com\//.test(existing.url || "")) throw new ShopError("This checkout has ended. Please start again.", 409);
      return json({ url: existing.url });
    }
    // Checkout uses an existing Customer's saved shipping address for tax.
    // For pickup, that location is the studio rather than a buyer's home.
    let customerData;
    if (quote.shipping) {
      const { name, street1, street2, city, state, zip, country } = quote.shipping.address;
      customerData = { name, shipping: { name, address: { line1: street1, line2: street2, city, state, postal_code: zip, country } } };
    } else {
      customerData = { shipping: { name: "Pickup at Areté", address: { line1: "213 E. Braxton Foushee St", city: "Carrboro", state: "NC", postal_code: "27510", country: "US" } } };
    }
    const customer = await stripe.customers.create({ ...customerData, metadata: { shop: "arete-retail", fulfillment: quote.fulfillment } }, { idempotencyKey: `arete-customer-${body.attemptId}` });
    const params = {
      mode: "payment", ui_mode: "hosted_page", allowed_payment_method_types: ["card"],
      automatic_tax: { enabled: true }, billing_address_collection: "required",
      name_collection: { individual: { enabled: true, optional: false } },
      line_items: quote.lines.map((line) => ({ quantity: line.quantity, price_data: { currency: "usd", unit_amount: line.priceCents, tax_behavior: "exclusive", product_data: { name: `${line.name}${line.option ? ` — ${line.option}` : ""}`, images: [`${origin}/${line.image}`], tax_code: taxCodes.get(line.variantId), metadata: { sku: line.sku, variantId: line.variantId, shop: "arete-retail" } } } })),
      expires_at: reservation.expiresAt,
      success_url: `${origin}/retail.html?order={CHECKOUT_SESSION_ID}#shop`, cancel_url: `${origin}/retail.html#shop`,
      metadata: { shop: "arete-retail", attemptId: body.attemptId, fulfillment: quote.fulfillment },
      payment_intent_data: { metadata: { shop: "arete-retail", attemptId: body.attemptId, fulfillment: quote.fulfillment, ...(quote.shipping?.rateId ? { shippoRateId: quote.shipping.rateId } : {}) } },
      ...(quote.memberDiscount ? { discounts: [{ coupon: env.SHOP_MEMBER_COUPON_ID }] } : {}),
      customer: customer.id, customer_update: { address: "auto", name: "auto" },
      ...(quote.shipping ? { shipping_options: [{ shipping_rate_data: { tax_behavior: "exclusive", tax_code: "txcd_92010001", type: "fixed_amount", fixed_amount: { amount: quote.shipping.amountCents, currency: "usd" }, display_name: quote.shipping.label } }] } : {}),
      custom_text: { submit: { message: quote.shipping ? `Ships to ${quote.shipping.address.name}, ${quote.shipping.address.street1}${quote.shipping.address.street2 ? `, ${quote.shipping.address.street2}` : ""}, ${quote.shipping.address.city}, ${quote.shipping.address.state} ${quote.shipping.address.zip}. Return to your bag to change this address.` : "Pickup at Areté, 213 E. Braxton Foushee St, Carrboro. Please wait for pickup confirmation before collecting your order." } },
    };
    const session = await stripe.checkout.sessions.create(params, { idempotencyKey: `arete-checkout-${body.attemptId}` });
    await attachSession(store, catalog, body.attemptId, session.id);
    if (!/^https:\/\/checkout\.stripe\.com\//.test(session.url || "")) throw new ShopError("Checkout is temporarily unavailable.", 503);
    return json({ url: session.url });
  }

  async function handle(request, { allowCheckout = false } = {}) {
    try {
      const action = new URL(request.url).searchParams.get("action") || "catalog";
      if (request.method === "GET" && action === "catalog") return await catalogResponse();
      if (action === "inventory") {
        if (!env.SHOP_ADMIN_KEY || env.SHOP_ADMIN_KEY.length < 32 || !equalSecret(request.headers.get("authorization"), `Bearer ${env.SHOP_ADMIN_KEY}`)) throw new ShopError("Please sign in to manage stock.", 401);
        if (request.method === "GET") {
          await reconcileExpired();
          const snapshot = await stockSnapshot();
          // Only the authenticated stock workflow can inspect these setup flags.
          // Never include secret values or upstream responses.
          const setup = {
            mode, context: env.CONTEXT || "unknown", configured: configured(),
            catalogEnabled: Boolean(catalog.checkoutEnabled),
            checkoutEnabled: env.SHOP_CHECKOUT_ENABLED === "1",
            taxReady: env.SHOP_TAX_READY === "1", shippingReady: shippingReady(),
            stripePresent: Boolean(stripe), accountPresent: Boolean(env.STRIPE_EXPECTED_ACCOUNT),
            webhookPresent: Boolean(env.STRIPE_WEBHOOK_SECRET),
            stripeKeyMatchesMode: /^(?:sk|rk)_test_/.test(env.STRIPE_SECRET_KEY || "") && mode === "test" || /^(?:sk|rk)_live_/.test(env.STRIPE_SECRET_KEY || "") && mode === "live",
          };
          return json({ ...snapshot, stockBuffer: ONLINE_STOCK_BUFFER, deductionsFromBoulevard: inventoryDeductions(snapshot.data), setup });
        }
        if (request.method === "POST") {
          const body = await readBody(request);
          const snapshot = await stockSnapshot();
          if (body.etag !== snapshot.etag) throw new ShopError("Stock changed while you were reviewing it. Please check it again.", 409);
          return json({ previewOnly: true, etag: snapshot.etag, stockBuffer: ONLINE_STOCK_BUFFER, rows: reviewInventory(snapshot.data, catalog, body) });
        }
        if (request.method === "PUT") { const updated = await updateInventory(store, catalog, await readBody(request), now()); return json({ etag: updated.etag, checkedAt: updated.data.checkedAt, stockBuffer: ONLINE_STOCK_BUFFER, rows: updated.result }); }
      }
      if (request.method === "POST") {
        requireSameOrigin(request, origin);
        const body = await readBody(request);
        if (action === "quote") {
          const quote = currentQuote(body);
          const shipping = shippingCharge(quote, catalog) ?? (body.shippingToken ? withShipping(body, quote).shipping.amountCents : null);
          return json({ saleEndsAt: quote.saleEndsAt, subtotalCents: quote.subtotalCents, discountCents: quote.discountCents, merchandiseCents: quote.merchandiseCents, memberDiscount: quote.memberDiscount, shippingCents: shipping, totalBeforeTaxCents: shipping === null ? null : quote.merchandiseCents + shipping });
        }
        if (action === "shipping") return await shippingRates(body);
        if (action === "checkout" && allowCheckout) return await createCheckout(body);
        if (action === "status") {
          await verifyAccount();
          if (!/^cs_(?:test|live)_[A-Za-z0-9]+$/.test(body.sessionId || "")) throw new ShopError("Order not found.", 404);
          const session = await stripe.checkout.sessions.retrieve(body.sessionId);
          if (session.metadata?.shop !== "arete-retail") throw new ShopError("Order not found.", 404);
          await settleSession(store, catalog, session, now());
          return json({ paid: session.payment_status === "paid", totalCents: session.amount_total, fulfillment: session.metadata.fulfillment, reference: session.id.slice(-8).toUpperCase() });
        }
      }
      throw new ShopError("This request isn’t supported.", 405);
    } catch (error) {
      // Never expose credentials, customer data, or upstream service responses.
      if (!(error instanceof ShopError)) console.error("Shop request failed:", error?.type || error?.name || "Error");
      return json({ error: error instanceof ShopError ? error.message : "The shop is temporarily unavailable. Please try again shortly." }, error instanceof ShopError ? error.status : 503);
    }
  }

  async function webhook(request) {
    if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
    if (!configured()) return json({ error: "Checkout is not configured" }, 503);
    let event;
    try {
      const body = await request.text();
      if (body.length > 150000) return json({ error: "Payload too large" }, 413);
      event = stripe.webhooks.constructEvent(body, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET);
    } catch { return json({ error: "Invalid signature" }, 400); }
    if (!["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.expired"].includes(event.type) || event.data.object.metadata?.shop !== "arete-retail") return json({ received: true });
    try {
      await verifyAccount();
      const session = await stripe.checkout.sessions.retrieve(event.data.object.id);
      await settleSession(store, catalog, session, now());
      await orders.paid(session);
      return json({ received: true });
    } catch { return json({ error: "Please retry delivery" }, 500); }
  }

  // Hosted payment pages can outlive the offer. Only close unpaid sessions
  // created with sale prices. Stripe must confirm expiry before stock returns.
  async function closeSaleCheckouts() {
    await verifyAccount();
    const { data } = await stockSnapshot();
    const pending = Object.values(data.reservations).filter(entry =>
      entry.status === "reserved" && entry.sessionId && entry.saleEndsAt <= now());
    const results = await Promise.allSettled(pending.map(async entry => {
      let session = await stripe.checkout.sessions.retrieve(entry.sessionId);
      if (session.status === "open") session = await stripe.checkout.sessions.expire(entry.sessionId);
      await settleSession(store, catalog, session, now());
    }));
    if (results.some(result => result.status === "rejected")) throw new Error("Sale checkout expiry needs a retry.");
  }

  return { handle, webhook, closeSaleCheckouts };
}
