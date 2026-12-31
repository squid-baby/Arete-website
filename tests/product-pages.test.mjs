// Checks the shop's product addresses and the product page HTML.
//
// Run with:  node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readCatalog, checkSlugs, productPageSource, productSchema, summary, imageSize, sitemapEntries } from "../scripts/product-pages.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const retail = readFileSync(join(root, "retail.html"), "utf8");
const catalog = readCatalog(retail);
const bySlug = (slug) => catalog.products.find((product) => product.slug === slug);

test("every product has a unique, well-formed permanent address", () => {
  assert.doesNotThrow(() => checkSlugs(catalog.products));
});

test("a product without a slug, or with a repeated slug, stops the build", () => {
  assert.throws(() => checkSlugs([{ id: "a", name: "Thing" }]), /needs a "slug"/);
  assert.throws(() => checkSlugs([{ id: "a", name: "Thing", slug: "Bad Slug" }]), /needs a "slug"/);
  assert.throws(() => checkSlugs([{ id: "a", name: "A", slug: "same" }, { id: "b", name: "B", slug: "same" }]), /same slug/);
});

test("Nodpod is one product with a color choice, and every color keeps its stock ID", () => {
  const nodpod = catalog.products.filter((product) => product.brand.toLowerCase() === "nodpod");
  assert.equal(nodpod.length, 1);
  assert.equal(nodpod[0].slug, "nodpod-weighted-sleep-mask");
  assert.deepEqual(nodpod[0].variants.map((variant) => variant.name), ["Fawn", "Mocha Leopard", "Evergreen Plaid", "Elephant"]);
  assert.deepEqual(nodpod[0].variants.map((variant) => variant.id), ["0d687ed54604fd", "5ff3392721a59f", "8851a83eea1527", "38e9ac44e46ad4"]);
});

test("private shipping weights still match a product option", () => {
  const shipping = JSON.parse(readFileSync(join(root, "shop-shipping.json"), "utf8"));
  const archived = JSON.parse(readFileSync(join(root, "shop-archive.json"), "utf8"));
  const variants = new Set([...catalog.products, ...archived.products].flatMap((product) => product.variants.map((variant) => variant.id)));
  for (const id of Object.keys(shipping.weightsOz || {})) assert.ok(variants.has(id), `shipping weight ${id} has no product option`);
});

test("a product page has its own title, description, preview tags and schema", () => {
  const product = bySlug("fresh-catch-eye-patches");
  const html = productPageSource(retail, product, root);
  assert.match(html, /<title>Fresh Catch Eye Patches · 8 Pairs \| The Retail Room at Areté<\/title>/);
  assert.match(html, /<link rel="canonical" href="https:\/\/floatarete\.com\/shop\/fresh-catch-eye-patches" \/>/);
  assert.match(html, /<meta property="og:image" content="https:\/\/floatarete\.com\/assets\/shop\/1f9dc76699720d8e\.jpg" \/>/);
  assert.match(html, /<meta property="og:image:width" content="1000" \/>/);
  assert.match(html, /<meta property="product:price:amount" content="13\.99" \/>/);
  assert.doesNotMatch(html, /"@type": "Store"/, "the shop's Store schema is replaced");
  assert.equal((html.match(/<title>/g) || []).length, 1);
  assert.equal((html.match(/name="description"/g) || []).length, 1);
});

test("text with quotes and ampersands is escaped in the page head", () => {
  const product = { ...bySlug("fresh-catch-eye-patches"), name: `Tom & "Jerry" <b>` };
  const html = productPageSource(retail, product, root);
  assert.ok(html.includes("<title>Tom &amp; &quot;Jerry&quot; &lt;b&gt; | The Retail Room at Areté</title>"));
});

test("product schema: one price is an Offer, a price range is an AggregateOffer", () => {
  const product = bySlug("fresh-catch-eye-patches");
  assert.equal(productSchema(product).offers.price, "13.99");
  const variant = product.variants[0];
  const range = productSchema({ ...product, variants: [variant, { ...variant, id: "sample-option", priceCents: 4400 }] });
  assert.equal(range.offers["@type"], "AggregateOffer");
  assert.equal(range.offers.lowPrice, "13.99");
  assert.equal(range.offers.highPrice, "44.00");
  assert.equal(productSchema(bySlug("nodpod-weighted-sleep-mask")).sku, undefined, "several colors share one page, so no single SKU");
});

test("descriptions are cut to a short sentence for previews", () => {
  assert.equal(summary("Short text.\n\nSecond paragraph."), "Short text.");
  const long = summary("word ".repeat(80));
  assert.ok(long.length <= 155 && long.endsWith("…"), long);
});

test("image size is read from JPEG and PNG files", () => {
  assert.deepEqual(imageSize(readFileSync(join(root, "assets/shop/1f9dc76699720d8e.jpg"))), { width: 1000, height: 1000 });
  const png = Buffer.alloc(32); png.write("\x89PNG", 0, "latin1"); png.writeUInt32BE(640, 16); png.writeUInt32BE(480, 20);
  assert.deepEqual(imageSize(png), { width: 640, height: 480 });
  assert.equal(imageSize(Buffer.from("not an image")), null);
});

test("sitemap entries use the clean product address and no build-day date", () => {
  const entries = sitemapEntries([{ slug: "a-thing" }]);
  assert.match(entries, /<loc>https:\/\/floatarete\.com\/shop\/a-thing<\/loc>/);
  assert.doesNotMatch(entries, /lastmod/);
});

test("a \"Please note\" paragraph is skipped in previews", () => {
  assert.equal(summary("Please note: colors vary.\n\nA silk scarf bangle."), "A silk scarf bangle.");
});

test("shop cards link to product pages; the old pop-up is gone", () => {
  const jsx = readFileSync(join(root, "retail-shop.jsx"), "utf8");
  assert.match(jsx, /className="shop-product__details" href=\{href\}/);
  assert.doesNotMatch(jsx, /shop-dialog/);
});

test("the retail page loads its three script parts in order, and declares React hooks once", () => {
  const scripts = [...retail.matchAll(/<script type="text\/babel" src="(retail[^"?]*)/g)].map((m) => m[1]);
  assert.deepEqual(scripts, ["retail-shop.jsx", "retail-product-page.jsx", "retail.jsx"]);
  // Scripts on one page share top-level names; a second declaration stops the page.
  const declaring = scripts.filter((file) => /const \{ useState, useEffect \} = React/.test(readFileSync(join(root, file), "utf8")));
  assert.deepEqual(declaring, ["retail-shop.jsx"]);
});
