// Local catalogue and bag preview. This never loads payment/carrier credentials,
// takes orders, or writes to the hosted shop's inventory.
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { createShopService, loadCatalog } from "../netlify/lib/shop-service.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const publicRoot = resolve(root, "dist");
const port = Number(process.env.SHOP_PREVIEW_PORT || 8765);
const origin = `http://127.0.0.1:${port}`;
const catalog = await loadCatalog(root);
const store = { getWithMetadata: async () => null };
const service = createShopService({ catalog, store, preview: true, env: { SHOP_ORIGIN: origin, SHOP_MEMBER_CODE: process.env.SHOP_MEMBER_CODE } });
const mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".jsx": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".ico": "image/x-icon", ".txt": "text/plain; charset=utf-8" };

createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, origin);
    if (url.pathname.startsWith("/.netlify/functions/")) {
      const chunks = []; let bytes = 0;
      for await (const chunk of incoming) {
        bytes += chunk.length;
        if (bytes > 20000) { outgoing.writeHead(413); outgoing.end("Request too large"); return; }
        chunks.push(chunk);
      }
      const checkout = url.pathname === "/.netlify/functions/shop-checkout";
      if (!checkout && url.pathname !== "/.netlify/functions/shop") { outgoing.writeHead(404); outgoing.end(); return; }
      if (checkout) url.searchParams.set("action", "checkout");
      const request = new Request(url, { method: incoming.method, headers: incoming.headers, ...(!["GET", "HEAD"].includes(incoming.method) ? { body: Buffer.concat(chunks) } : {}) });
      const response = await service.handle(request, { allowCheckout: checkout });
      outgoing.writeHead(response.status, Object.fromEntries(response.headers));
      outgoing.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    if (!["GET", "HEAD"].includes(incoming.method)) { outgoing.writeHead(405); outgoing.end(); return; }
    const pathname = decodeURIComponent(url.pathname);
    const path = resolve(publicRoot, `.${pathname === "/" ? "/index.html" : pathname}`);
    if (relative(publicRoot, path).startsWith("..") || !(await stat(path)).isFile()) { outgoing.writeHead(404); outgoing.end(); return; }
    const file = await readFile(path);
    outgoing.writeHead(200, { "Content-Type": mime[extname(path)] || "application/octet-stream", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    outgoing.end(incoming.method === "HEAD" ? undefined : file);
  } catch (error) {
    outgoing.writeHead(error.code === "ENOENT" ? 404 : 500);
    outgoing.end("Preview unavailable");
  }
}).listen(port, "127.0.0.1", () => console.log(`Shop preview: ${origin}/retail.html#shop (payments disabled)`));
