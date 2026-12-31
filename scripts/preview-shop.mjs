// Local catalogue and bag preview. This never loads payment/carrier credentials,
// takes orders, or writes to the hosted shop's inventory.
// It also serves the staff page (/admin, password: preview-only) and the agent
// door (MCP) with sample data in memory. See scripts/preview-admin.mjs.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createShopService, loadCatalog } from "../netlify/lib/shop-service.mjs";
import { staticFiles } from "./preview-server.mjs";
import { previewAdmin, PREVIEW_PASSWORD, PREVIEW_AGENT_KEY } from "./preview-admin.mjs";
import { previewOwners, PREVIEW_OWNERS_PASSWORD } from "./preview-owners.mjs";
import { handleOwnersPage, handleOwnersMcp } from "../netlify/lib/owners-doors.mjs";
import { handleAdminRequest } from "../netlify/lib/shop-admin-http.mjs";
import { handleMcpRequest } from "../netlify/lib/shop-mcp.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const publicRoot = resolve(root, "dist");
const port = Number(process.env.SHOP_PREVIEW_PORT || 8765);
const origin = `http://127.0.0.1:${port}`;
const catalog = await loadCatalog(root);
const store = { getWithMetadata: async () => null };
const service = createShopService({ catalog, store, preview: true, env: { SHOP_ORIGIN: origin, SHOP_MEMBER_CODE: process.env.SHOP_MEMBER_CODE } });
const admin = await previewAdmin({ root, origin });
const owners = await previewOwners({ root, origin });
// The private pages and agent doors, by function name.
const doors = {
  "shop-admin": (request) => handleAdminRequest(request, { admin, env: admin.env }),
  "shop-mcp": (request) => handleMcpRequest(request, { admin, env: admin.env }),
  owners: (request) => handleOwnersPage(request, owners),
  "owners-mcp": (request) => handleOwnersMcp(request, owners),
};
const serveFile = staticFiles({ publicRoot, modulesRoot: resolve(root, "node_modules"), redirects: await readFile(resolve(root, "_redirects"), "utf8") });

createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url, origin);
    if (url.pathname.startsWith("/.netlify/functions/")) {
      const door = doors[url.pathname.split("/").pop()];
      const chunks = []; let bytes = 0;
      for await (const chunk of incoming) {
        bytes += chunk.length;
        if (bytes > (door ? 5_000_000 : 20000)) { outgoing.writeHead(413); outgoing.end("Request too large"); return; }
        chunks.push(chunk);
      }
      if (door) {
        const request = new Request(url, { method: incoming.method, headers: incoming.headers, ...(!["GET", "HEAD"].includes(incoming.method) ? { body: Buffer.concat(chunks) } : {}) });
        const response = await door(request);
        outgoing.writeHead(response.status, Object.fromEntries(response.headers));
        outgoing.end(Buffer.from(await response.arrayBuffer()));
        return;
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
    if (!(await serveFile(decodeURIComponent(url.pathname), incoming.method, outgoing))) { outgoing.writeHead(404); outgoing.end(); }
  } catch (error) {
    outgoing.writeHead(error.code === "ENOENT" ? 404 : 500);
    outgoing.end("Preview unavailable");
  }
}).listen(port, "127.0.0.1", () => {
  console.log(`Shop preview: ${origin}/retail.html#shop (payments disabled)`);
  console.log(`Staff page: ${origin}/admin (password: ${PREVIEW_PASSWORD}, sample data only)`);
  const ownersData = process.env.OWNERS_PREVIEW_REPORT_FILE ? "verified imports in memory" : "sample data only";
  console.log(`Owners page: ${origin}/owners (password: ${PREVIEW_OWNERS_PASSWORD}, ${ownersData})`);
  console.log(`Agent door (MCP): ${origin}/.netlify/functions/shop-mcp (key: ${PREVIEW_AGENT_KEY})`);
  const first = catalog.products[0];
  if (first) console.log(`Product page example: ${origin}/shop/${first.slug}`);
});
