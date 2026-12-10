// Who is asking: a signed-in staff member, an agent, or nobody.
//
// Staff: one password (Netlify setting SHOP_STAFF_PASSWORD). Signing in gives
// a 12-hour session cookie that page scripts cannot read. The cookie is signed
// with SHOP_ADMIN_KEY and the password, so a new password signs everyone out.
// Agents (Codex, Claude): "Authorization: Bearer <SHOP_AGENT_KEY>".
import { createHmac } from "node:crypto";
import { ShopError, equalSecret } from "./shop-core.mjs";

export const SESSION_HOURS = 12;
const COOKIE = "arete_staff";
const COOKIE_PATH = "/.netlify/functions/shop-admin";

const sign = (value, env) => createHmac("sha256", env.SHOP_ADMIN_KEY).update(`${value}|${createHmac("sha256", "staff").update(env.SHOP_STAFF_PASSWORD).digest("hex")}`).digest("base64url");
const staffReady = (env) => (env.SHOP_STAFF_PASSWORD || "").length >= 8 && (env.SHOP_ADMIN_KEY || "").length >= 32;
const secure = (env) => (env.SHOP_ORIGIN || "https://floatarete.com").startsWith("https:") ? "; Secure" : "";

export function signIn(password, env, now = Date.now()) {
  if (!staffReady(env)) throw new ShopError("Staff sign-in is not set up yet. Add SHOP_STAFF_PASSWORD in Netlify.", 503);
  if (typeof password !== "string" || !equalSecret(password, env.SHOP_STAFF_PASSWORD)) throw new ShopError("That password is not right.", 401);
  const expires = now + SESSION_HOURS * 3600 * 1000;
  return `${COOKIE}=${expires}.${sign(String(expires), env)}; Path=${COOKIE_PATH}; HttpOnly; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${secure(env)}`;
}
export const signOut = (env) => `${COOKIE}=; Path=${COOKIE_PATH}; HttpOnly; SameSite=Strict; Max-Age=0${secure(env)}`;

function staffSession(request, env, now) {
  if (!staffReady(env)) return false;
  const value = (request.headers.get("cookie") || "").split(/;\s*/).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1) || "";
  const [expires, signature] = value.split(".");
  return /^\d{13}$/.test(expires || "") && Number(expires) > now && equalSecret(signature, sign(expires, env));
}

// Requests that change data must come from our own website.
// A browser sends its page's address (Origin) with every POST. It must be the
// main site or the address this request came to, so each deploy preview (which
// has its own address) works, and pages on other sites are refused.
export function requireSameSite(request, env) {
  const origin = request.headers.get("origin");
  const allowed = [env.SHOP_ORIGIN || "https://floatarete.com", new URL(request.url).origin];
  if ((origin && !allowed.includes(origin)) || request.headers.get("sec-fetch-site") === "cross-site") throw new ShopError("Please use the Areté staff page.", 403);
}

export function staffOrNull(request, env, now = Date.now()) {
  return staffSession(request, env, now) ? { role: "staff", name: "staff" } : null;
}

export function agentOrNull(request, env) {
  if ((env.SHOP_AGENT_KEY || "").length < 32) return null;
  if (!equalSecret(request.headers.get("authorization") || "", `Bearer ${env.SHOP_AGENT_KEY}`)) return null;
  const name = String(request.headers.get("x-agent-name") || "agent").toLowerCase().replace(/[^a-z0-9 _-]/g, "").slice(0, 30) || "agent";
  return { role: "agent", name };
}
