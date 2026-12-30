// The staff page's door to the shop tools (/.netlify/functions/shop-admin).
//   POST ?action=login   { password }      signs in (12-hour cookie)
//   POST ?action=logout                    signs out
//   GET  ?action=me                        { signedIn }
//   GET  ?photo=<file>                     a photo that is not live yet
//   POST { tool, input }                   runs one tool from shop-admin.mjs
// Agents use the MCP door instead (shop-mcp.mjs), with the same tools.
import { ShopError } from "./shop-core.mjs";
import { json } from "./shop-service.mjs";
import { staffDoor, requireSameSite } from "./shop-auth.mjs";

const MAX_BODY = 4_500_000; // a 3 MB photo as base64, plus room

async function readJson(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) throw new ShopError("Please refresh the page and try again.", 415);
  const text = await request.text();
  if (text.length > MAX_BODY) throw new ShopError("That is too large. Photos must be 3 MB or less.", 413);
  try { const value = JSON.parse(text); if (value && typeof value === "object" && !Array.isArray(value)) return value; } catch { /* below */ }
  throw new ShopError("Please refresh the page and try again.");
}

const signedInAnswer = (signedIn, cookie) => new Response(JSON.stringify({ signedIn }), { status: 200, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", "Set-Cookie": cookie } });

// A private page's door: sign-in, sign-out, and one tool per request.
//   door   a passwordDoor from shop-auth.mjs
//   run    runs one tool: (name, input, who) => result
//   extra  optional: answers a signed-in GET that is not a tool, or null
export async function handleToolPage(request, { door, run, env, now = Date.now, extra = async () => null }) {
  try {
    const url = new URL(request.url);
    const action = url.searchParams.get("action");
    if (request.method === "POST") requireSameSite(request, env);
    if (action === "login" && request.method === "POST") {
      const { password } = await readJson(request);
      return signedInAnswer(true, door.signIn(password, env, now()));
    }
    if (action === "logout" && request.method === "POST") return signedInAnswer(false, door.signOut(env));
    const who = door.whoOrNull(request, env, now());
    if (action === "me" && request.method === "GET") return json({ signedIn: Boolean(who) });
    if (!who) throw new ShopError("Please sign in.", 401);
    if (request.method === "GET") { const answer = await extra(url); if (answer) return answer; }
    if (request.method !== "POST") throw new ShopError("This request isn’t supported.", 405);
    const body = await readJson(request);
    if (typeof body.tool !== "string") throw new ShopError("Say which tool to run.");
    return json({ result: await run(body.tool, body.input, who) });
  } catch (error) {
    if (!(error instanceof ShopError)) console.error("Private page request failed:", error?.name || "Error");
    return json({ error: error instanceof ShopError ? error.message : "Something went wrong. Please try again." }, error instanceof ShopError ? error.status : 503);
  }
}

export function handleAdminRequest(request, { admin, env, now }) {
  return handleToolPage(request, { door: staffDoor, run: admin.run, env, now, extra: async (url) => {
    const photo = url.searchParams.get("photo");
    if (!photo) return null;
    const found = await admin.drafts.photo(photo);
    if (!found) throw new ShopError("Photo not found.", 404);
    return new Response(found.bytes, { status: 200, headers: { "Content-Type": found.type, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff" } });
  } });
}
