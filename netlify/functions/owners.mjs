// The owners page's door. All logic is in netlify/lib/owners-*.mjs.
import { ownersRuntime } from "../lib/owners-runtime.mjs";
import { handleOwnersPage } from "../lib/owners-doors.mjs";
import { json } from "../lib/shop-service.mjs";

export default async function handler(request, context) {
  try { return await handleOwnersPage(request, await ownersRuntime(context)); }
  catch (error) {
    console.error("Owners page runtime failed:", error?.name || "Error");
    return json({ error: "This page is temporarily unavailable. Please try again shortly." }, 503);
  }
}

// Also slows down password guessing.
export const config = { rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowLimit: 120, windowSize: 60 } };
