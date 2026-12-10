import { freshStore } from "./shop-store.mjs";
import Stripe from "stripe";
import { readFile } from "node:fs/promises";
import { createShopService, loadCatalog } from "./shop-service.mjs";
import { catalogForContext, shippingForContext, shopEnvironment, initializeOpeningStock } from "./shop-core.mjs";
import { orderTools } from "./shop-orders.mjs";
import { draftQueue } from "./shop-drafts.mjs";
import { githubFiles } from "./shop-github.mjs";
import { adminTools } from "./shop-admin.mjs";

// What every shop function shares: settings, the product data as deployed,
// the private storage and the payment client. Made once per function start.
let context;
async function shopContext(platformContext) {
  if (!context) {
    const env = shopEnvironment(process.env, platformContext);
    const rawCatalog = await loadCatalog();
    const catalog = catalogForContext(rawCatalog, env);
    const shippingConfig = shippingForContext(JSON.parse(await readFile("shop-shipping.json", "utf8")), catalog, env);
    const taxConfig = JSON.parse(await readFile("shop-tax.json", "utf8"));
    const archive = JSON.parse(await readFile("shop-archive.json", "utf8"));
    const mode = env.SHOP_MODE === "live" && env.CONTEXT === "production" ? "live" : "test";
    // Opened fresh for every action: a kept store stops working when its
    // storage pass expires. See shop-store.mjs.
    const store = freshStore({ name: `arete-retail-${mode}`, consistency: "strong" });
    const stripe = env.STRIPE_SECRET_KEY ? new Stripe(env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 15000 }) : null;
    context = { env, rawCatalog, catalog, shippingConfig, taxConfig, archive, mode, store, stripe };
  }
  return context;
}

let service;
export async function shopRuntime(platformContext) {
  if (!service) {
    const { env, catalog, shippingConfig, taxConfig, mode, store, stripe } = await shopContext(platformContext);
    if (mode === "live") await initializeOpeningStock(store, catalog, [
      "birdie-30-asst-colors-variant",
      "birdie-box-asst-colors-variant",
      "birdie-disc-asst-colors-variant",
      "sweet-water-decor-fraser-fir-12oz-variant",
      "sweet-water-decor-santas-workshop-15oz-variant",
    ]);
    service = createShopService({ catalog, shippingConfig, taxConfig, store, stripe, env });
  }
  return service;
}

// The staff page and the agent door (MCP) share these tools.
let admin;
export async function adminRuntime(platformContext) {
  if (!admin) {
    const { env, rawCatalog, taxConfig, archive, store, stripe } = await shopContext(platformContext);
    const drafts = draftQueue({ store, github: githubFiles({ env }) });
    const guide = await readFile("docs/SHOP-AGENT-GUIDE.md", "utf8");
    admin = { env, drafts, ...adminTools({ store, deployed: { catalog: rawCatalog, tax: taxConfig, archive }, orders: orderTools({ store, stripe, env }), drafts, guide }) };
  }
  return admin;
}
