// The owners' agent door (MCP server for Codex and Claude). All logic is in
// netlify/lib/owners-*.mjs. Setup: docs/OWNERS-GUIDE.md.
import { ownersRuntime } from "../lib/owners-runtime.mjs";
import { handleOwnersMcp } from "../lib/owners-doors.mjs";

export default async function handler(request, context) {
  try { return await handleOwnersMcp(request, await ownersRuntime(context)); }
  catch (error) {
    console.error("Owners agent door runtime failed:", error?.name || "Error");
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "The owners page is temporarily unavailable." } }), { status: 503, headers: { "Content-Type": "application/json" } });
  }
}

export const config = { rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowLimit: 120, windowSize: 60 } };
