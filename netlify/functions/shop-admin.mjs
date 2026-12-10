// The staff page's door. All logic is in netlify/lib/shop-admin-http.mjs.
import { adminRuntime } from "../lib/shop-runtime.mjs";
import { handleAdminRequest } from "../lib/shop-admin-http.mjs";
import { json } from "../lib/shop-service.mjs";

export default async function handler(request, context) {
  try { const admin = await adminRuntime(context); return await handleAdminRequest(request, { admin, env: admin.env }); }
  catch (error) {
    console.error("Staff page runtime failed:", error?.name || "Error");
    return json({ error: "The staff page is temporarily unavailable. Please try again shortly." }, 503);
  }
}

// Also slows down password guessing.
export const config = { rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowLimit: 120, windowSize: 60 } };
