// The agent door: an MCP server (Model Context Protocol, "Streamable HTTP"
// without streaming) at https://floatarete.com/.netlify/functions/shop-mcp
//
// Codex and Claude connect with the agent key (Netlify setting SHOP_AGENT_KEY)
// sent as "Authorization: Bearer <key>". Each request is one JSON-RPC message
// (or a list of them); each answer is plain JSON. The tools are the same ones
// the staff page uses (shop-admin.mjs). Setup steps: docs/SHOP-AGENT-GUIDE.md.
import { ShopError } from "./shop-core.mjs";
import { agentOrNull } from "./shop-auth.mjs";

const VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS = "Tools for the Areté online shop (floatarete.com): products, prices, photos, stock (Boulevard counts), online orders, and online sales to enter in Boulevard. Call read_me_first before anything else: it has step-by-step recipes. Prices are in cents. Online count = Boulevard count minus 1. Boulevard itself has no API: use computer use there.";

const reply = (body, status = 200) => new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...(body === null ? {} : { "Content-Type": "application/json" }), "Cache-Control": "no-store" } });
const rpcError = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

export async function handleMcpRequest(request, { admin, env }) {
  const origin = request.headers.get("origin");
  if (origin && origin !== (env.SHOP_ORIGIN || "https://floatarete.com")) return reply(rpcError(null, -32600, "Requests from other websites are not allowed."), 403);
  if (request.method !== "POST") return reply(rpcError(null, -32600, "Send JSON-RPC messages with POST. This server does not stream."), 405);
  const who = agentOrNull(request, env);
  if (!who) return reply(rpcError(null, -32001, "Missing or wrong agent key. Send Authorization: Bearer <SHOP_AGENT_KEY>."), 401);
  let message;
  try { const text = await request.text(); if (text.length > 4_500_000) return reply(rpcError(null, -32600, "Message too large."), 413); message = JSON.parse(text); }
  catch { return reply(rpcError(null, -32700, "The message is not valid JSON."), 400); }
  const answers = (await Promise.all((Array.isArray(message) ? message : [message]).map((m) => answer(m, admin, who)))).filter(Boolean);
  if (!answers.length) return reply(null, 202);
  return reply(Array.isArray(message) ? answers : answers[0]);
}

async function answer(message, admin, who) {
  if (!message || message.jsonrpc !== "2.0" || typeof message.method !== "string") return rpcError(message?.id, -32600, "Not a JSON-RPC 2.0 message.");
  const { id, method, params = {} } = message;
  if (id === undefined) return null; // a notification, such as notifications/initialized
  if (method === "initialize") {
    const version = VERSIONS.includes(params.protocolVersion) ? params.protocolVersion : VERSIONS[0];
    return { jsonrpc: "2.0", id, result: { protocolVersion: version, capabilities: { tools: { listChanged: false } }, serverInfo: { name: "arete-shop", title: "Areté online shop", version: "1.0.0" }, instructions: INSTRUCTIONS } };
  }
  if (method === "ping") return { jsonrpc: "2.0", id, result: {} };
  if (method === "tools/list") {
    return { jsonrpc: "2.0", id, result: { tools: admin.tools.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: { title: t.title, readOnlyHint: Boolean(t.readOnly), destructiveHint: Boolean(t.destructive), idempotentHint: Boolean(t.readOnly), openWorldHint: false } })) } };
  }
  if (method === "tools/call") {
    try {
      const result = await admin.run(params.name, params.arguments, who);
      return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(result, null, 2) }], structuredContent: result, isError: false } };
    } catch (error) {
      if (!(error instanceof ShopError)) console.error("Agent tool failed:", error?.name || "Error");
      const text = error instanceof ShopError ? error.message : "The shop could not do that. Please try again shortly.";
      return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: `Error: ${text}` }], isError: true } };
    }
  }
  return rpcError(id, -32601, `Unknown method "${method}".`);
}
