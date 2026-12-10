// The agent door (MCP server for Codex and Claude). All logic is in
// netlify/lib/shop-mcp.mjs. Setup: docs/SHOP-AGENT-GUIDE.md.
import { adminRuntime } from "../lib/shop-runtime.mjs";
import { handleMcpRequest } from "../lib/shop-mcp.mjs";

export default async function handler(request, context) {
  try { const admin = await adminRuntime(context); return await handleMcpRequest(request, { admin, env: admin.env }); }
  catch (error) {
    console.error("Agent door runtime failed:", error?.name || "Error");
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "The shop is temporarily unavailable." } }), { status: 503, headers: { "Content-Type": "application/json" } });
  }
}

export const config = { rateLimit: { action: "rate_limit", aggregateBy: ["ip", "domain"], windowLimit: 120, windowSize: 60 } };
