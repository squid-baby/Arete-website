import { getStore } from "@netlify/blobs";
import Stripe from "stripe";
import { readFile } from "node:fs/promises";
import { createShopService, loadCatalog } from "./shop-service.mjs";
import { catalogForContext, shippingForContext, shopEnvironment } from "./shop-core.mjs";

import { prepareTaxTestStock } from "./shop-tax-test-stock.mjs";

let service;
export async function shopRuntime(platformContext) {
  if (!service) {
    const env = shopEnvironment(process.env, platformContext);
    const catalog = catalogForContext(await loadCatalog(), env);
    const shippingConfig = shippingForContext(JSON.parse(await readFile("shop-shipping.json", "utf8")), catalog, env);
    const taxConfig = JSON.parse(await readFile("shop-tax.json", "utf8"));
    const mode = env.SHOP_MODE === "live" && env.CONTEXT === "production" ? "live" : "test";
    const store = getStore({ name: `arete-retail-${mode}`, consistency: "strong" });
    await prepareTaxTestStock(store, catalog, env);
    const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 15000 }) : null;
    service = createShopService({ catalog, shippingConfig, taxConfig, store, stripe, env });
  }
  return service;
}
