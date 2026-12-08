import { getStore } from "@netlify/blobs";
import Stripe from "stripe";
import { readFile } from "node:fs/promises";
import { createShopService, loadCatalog } from "./shop-service.mjs";
import { catalogForContext, shippingForContext, shopEnvironment, initializeOpeningStock } from "./shop-core.mjs";

let service;
export async function shopRuntime(platformContext) {
  if (!service) {
    const env = shopEnvironment(process.env, platformContext);
    const catalog = catalogForContext(await loadCatalog(), env);
    const shippingConfig = shippingForContext(JSON.parse(await readFile("shop-shipping.json", "utf8")), catalog, env);
    const taxConfig = JSON.parse(await readFile("shop-tax.json", "utf8"));
    const mode = env.SHOP_MODE === "live" && env.CONTEXT === "production" ? "live" : "test";
    const store = getStore({ name: `arete-retail-${mode}`, consistency: "strong" });
    if (mode === "live") await initializeOpeningStock(store, catalog, [
      "birdie-30-asst-colors-variant",
      "birdie-box-asst-colors-variant",
      "birdie-disc-asst-colors-variant",
      "sweet-water-decor-fraser-fir-12oz-variant",
      "sweet-water-decor-santas-workshop-15oz-variant",
    ]);
    const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 15000 }) : null;
    service = createShopService({ catalog, shippingConfig, taxConfig, store, stripe, env });
  }
  return service;
}
