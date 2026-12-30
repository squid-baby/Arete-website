// Who is asking: a signed-in staff member, an agent, or nobody.
//
// Staff: one password (Netlify setting SHOP_STAFF_PASSWORD). Signing in gives
// a 12-hour session cookie that page scripts cannot read. The cookie is signed
// with SHOP_ADMIN_KEY and the password, so a new password signs everyone out.
// Agents (Codex, Claude): "Authorization: Bearer <SHOP_AGENT_KEY>".
import { createHmac } from "node:crypto";
import { ShopError, equalSecret } from "./shop-core.mjs";

export const SESSION_HOURS = 12;
const secure = (env) => (env.SHOP_ORIGIN || "https://floatarete.com").startsWith("https:") ? "; Secure" : "";

// One password door: its own password, its own cookie, its own address. The
// staff page and the owners page each have one, so a session for one page is
// never a session for the other.
export function passwordDoor({ role, passwordKey, cookie, path }) {
  const sign = (value, env) => createHmac("sha256", env.SHOP_ADMIN_KEY).update(`${value}|${createHmac("sha256", role).update(env[passwordKey]).digest("hex")}`).digest("base64url");
  const ready = (env) => (env[passwordKey] || "").length >= 8 && (env.SHOP_ADMIN_KEY || "").length >= 32;
  const setCookie = (value, seconds, env) => `${cookie}=${value}; Path=${path}; HttpOnly; SameSite=Strict; Max-Age=${seconds}${secure(env)}`;
  return {
    signIn(password, env, now = Date.now()) {
      if (!ready(env)) throw new ShopError(`Sign-in is not set up yet. Add ${passwordKey} in Netlify.`, 503);
      if (typeof password !== "string" || !equalSecret(password, env[passwordKey])) throw new ShopError("That password is not right.", 401);
      const expires = now + SESSION_HOURS * 3600 * 1000;
      return setCookie(`${expires}.${sign(String(expires), env)}`, SESSION_HOURS * 3600, env);
    },
    signOut: (env) => setCookie("", 0, env),
    whoOrNull(request, env, now = Date.now()) {
      if (!ready(env)) return null;
      const value = (request.headers.get("cookie") || "").split(/;\s*/).find((part) => part.startsWith(`${cookie}=`))?.slice(cookie.length + 1) || "";
      const [expires, signature] = value.split(".");
      return /^\d{13}$/.test(expires || "") && Number(expires) > now && equalSecret(signature, sign(expires, env)) ? { role, name: role } : null;
    },
  };
}
export const staffDoor = passwordDoor({ role: "staff", passwordKey: "SHOP_STAFF_PASSWORD", cookie: "arete_staff", path: "/.netlify/functions/shop-admin" });

// Requests that change data must come from our own website.
// A browser sends its page's address (Origin) with every POST. It must be the
// main site or the address this request came to, so each deploy preview (which
// has its own address) works, and pages on other sites are refused.
export function requireSameSite(request, env) {
  const origin = request.headers.get("origin");
  const allowed = [env.SHOP_ORIGIN || "https://floatarete.com", new URL(request.url).origin];
  if ((origin && !allowed.includes(origin)) || request.headers.get("sec-fetch-site") === "cross-site") throw new ShopError("Please use the page on floatarete.com.", 403);
}

// keyName: the Netlify setting that holds this door's agent key.
export function agentOrNull(request, env, keyName = "SHOP_AGENT_KEY") {
  if ((env[keyName] || "").length < 32) return null;
  if (!equalSecret(request.headers.get("authorization") || "", `Bearer ${env[keyName]}`)) return null;
  const name = String(request.headers.get("x-agent-name") || "agent").toLowerCase().replace(/[^a-z0-9 _-]/g, "").slice(0, 30) || "agent";
  return { role: "agent", name };
}
