// The parts of the local shop preview that tests can check without a network.
//
// 1. Addresses: the preview follows the "200" rules in _redirects the same way
//    Netlify does, so /shop/<slug>, /reset and /holiday open as on the live site.
// 2. React: pages load React from unpkg.com. The preview serves the same files
//    from node_modules instead, so it also works without internet access.
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, relative } from "node:path";

const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".jsx": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".otf": "font/otf", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8" };

// "200" rules from _redirects, for example "/shop/:slug  /shop/:slug.html  200".
// Redirects (301, 302) are left out: the preview shows pages, not old addresses.
export function rewriteRules(text) {
  return text.split("\n")
    .map((line) => line.replace(/#.*/, "").trim().split(/\s+/))
    .filter((parts) => parts.length === 3 && parts[2] === "200" && !/^https?:/.test(parts[1]))
    .map(([from, to]) => {
      const names = [];
      const pattern = from.replace(/[.+?^${}()|[\]\\]/g, "\\$&")
        .replace(/:([a-z]+)/gi, (_, name) => { names.push(name); return "([^/]+)"; })
        .replace(/\*$/, () => { names.push("splat"); return "(.*)"; });
      return { match: new RegExp(`^${pattern}/?$`), names, to };
    });
}

export function rewritePath(pathname, rules) {
  for (const rule of rules) {
    const found = pathname.match(rule.match);
    if (!found) continue;
    return rule.names.reduce((target, name, index) => target.replace(name === "splat" ? ":splat" : `:${name}`, found[index + 1]), rule.to);
  }
  return null;
}

const UNPKG_REACT = /https:\/\/unpkg\.com\/(react|react-dom)@[^/"]+\/umd\/([a-z.-]+\.js)/g;
export const useLocalReact = (html) => html.replace(UNPKG_REACT, "/__preview/$1/umd/$2");

// Serves a built site folder. Returns false when the address is not a file,
// so the caller can answer 404.
export function staticFiles({ publicRoot, modulesRoot, redirects = "" }) {
  const rules = rewriteRules(redirects);
  const fileAt = async (path) => {
    if (relative(publicRoot, path).startsWith("..")) return null;
    try { return (await stat(path)).isFile() ? path : null; } catch { return null; }
  };
  return async function serve(pathname, method, outgoing) {
    const vendor = pathname.match(/^\/__preview\/(react|react-dom)\/umd\/([a-z.-]+\.js)$/);
    let path = vendor ? resolve(modulesRoot, vendor[1], "umd", vendor[2]) : await fileAt(resolve(publicRoot, `.${pathname === "/" ? "/index.html" : pathname}`));
    // As on Netlify, a real file wins over a rule with the same address.
    if (!path && !vendor) {
      const target = rewritePath(pathname, rules);
      path = target ? await fileAt(resolve(publicRoot, `.${target}`)) : null;
    }
    if (!path) return false;
    let body = await readFile(path);
    if (extname(path) === ".html") body = Buffer.from(useLocalReact(body.toString("utf8")));
    outgoing.writeHead(200, { "Content-Type": MIME[extname(path)] || "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    outgoing.end(method === "HEAD" ? undefined : body);
    return true;
  };
}
