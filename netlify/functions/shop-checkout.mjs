import { shopRuntime } from "../lib/shop-runtime.mjs";
import { json } from "../lib/shop-service.mjs";

export default async function handler(request, context) {
  try {
    const url = new URL(request.url);
    url.searchParams.set("action", "checkout");
    return await (await shopRuntime(context)).handle(new Request(url, request), { allowCheckout: true });
  } catch { return json({ error: "Checkout is temporarily unavailable. Please try again shortly." }, 503); }
}

export const config = { method: "POST", rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowLimit: 5, windowSize: 60 } };
