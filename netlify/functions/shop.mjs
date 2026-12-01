import { shopRuntime } from "../lib/shop-runtime.mjs";
import { json } from "../lib/shop-service.mjs";

export default async function handler(request, context) {
  try { return await (await shopRuntime(context)).handle(request); }
  catch (error) {
    // Log only the error class, never credentials or upstream payloads.
    console.error("Shop runtime failed:", error?.type || error?.name || "Error");
    return json({ error: "The shop is temporarily unavailable. Please try again shortly." }, 503);
  }
}

export const config = { rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowLimit: 60, windowSize: 60 } };
