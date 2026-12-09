// Checks the local shop preview: it must open pages at the same addresses as
// the live site, and work without internet access to unpkg.com.
//
// Run with:  node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { rewriteRules, rewritePath, useLocalReact, staticFiles } from "../scripts/preview-server.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const rules = rewriteRules(readFileSync(join(root, "_redirects"), "utf8"));

test("the preview follows the live site's page rules", () => {
  assert.equal(rewritePath("/shop/fresh-catch-eye-patches", rules), "/shop/fresh-catch-eye-patches.html");
  assert.equal(rewritePath("/shop/fresh-catch-eye-patches/", rules), "/shop/fresh-catch-eye-patches.html");
  assert.equal(rewritePath("/reset", rules), "/reset.html");
  assert.equal(rewritePath("/contrast-therapy", rules), "/Contrast-Therapy.html");
  assert.equal(rewritePath("/about", rules), null, "301 redirects are not page rules");
});

test("page rules accept :names and a trailing *", () => {
  const custom = rewriteRules("/a/:one/b/:two  /x/:two-:one.html  200\n/files/*  /store/:splat  200\n/old  /new  301");
  assert.equal(rewritePath("/a/1/b/2", custom), "/x/2-1.html");
  assert.equal(rewritePath("/files/deep/name.txt", custom), "/store/deep/name.txt");
  assert.equal(custom.length, 2);
});

test("React loads from node_modules, not unpkg.com", () => {
  const html = '<script src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script><script src="https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js"></script>';
  assert.equal(useLocalReact(html), '<script src="/__preview/react/umd/react.production.min.js"></script><script src="/__preview/react-dom/umd/react-dom.production.min.js"></script>');
});

test("the preview serves product pages, real files first, and local React", async () => {
  const site = mkdtempSync(join(tmpdir(), "preview-"));
  mkdirSync(join(site, "shop"));
  writeFileSync(join(site, "shop", "thing.html"), '<script src="https://unpkg.com/react@18.3.1/umd/react.production.min.js"></script>');
  writeFileSync(join(site, "shop", "real"), "a real file");
  const serve = staticFiles({ publicRoot: site, modulesRoot: join(root, "node_modules"), redirects: "/shop/:slug  /shop/:slug.html  200" });
  const server = createServer(async (request, response) => {
    if (!(await serve(new URL(request.url, "http://x").pathname, request.method, response))) { response.writeHead(404); response.end(); }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const page = await fetch(`${base}/shop/thing`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /src="\/__preview\/react\/umd\/react\.production\.min\.js"/);
    assert.equal(await (await fetch(`${base}/shop/real`)).text(), "a real file");
    assert.equal((await fetch(`${base}/shop/missing`)).status, 404);
    const react = await fetch(`${base}/__preview/react/umd/react.production.min.js`);
    assert.equal(react.status, 200);
    assert.match(react.headers.get("content-type"), /javascript/);
  } finally { server.close(); }
  // A path that climbs out of the site folder is refused.
  writeFileSync(join(site, "..", "outside-preview.txt"), "secret");
  assert.equal(await serve("/../outside-preview.txt", "GET", { writeHead() { throw new Error("served"); }, end() {} }), false);
});
