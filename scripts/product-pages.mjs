// Product pages for the online shop.
//
// Every product in the retail catalogue (the JSON block in retail.html) gets
// its own page at https://floatarete.com/shop/<slug>. The build writes each one
// to dist/shop/<slug>.html, and _redirects serves it at the clean address.
//
// The page is a copy of retail.html with:
//   - its own title, description, canonical address and social preview tags,
//   - Product schema for search engines,
//   - a small data block that tells retail.jsx which product to show.
//
// A product's "slug" is its permanent web address. Set it once when the
// product is added and never change it: links in posts and emails use it.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const SITE = "https://floatarete.com";
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function readCatalog(html) {
  const data = html.match(/<script type="application\/json" id="retail-catalog-data">([\s\S]*?)<\/script>/)?.[1];
  if (!data) throw new Error("retail.html: the product catalogue block is missing");
  return JSON.parse(data);
}

// Stops the build with a clear message when a product has no usable address.
export function checkSlugs(products) {
  const seen = new Map();
  for (const product of products) {
    if (typeof product.slug !== "string" || !SLUG.test(product.slug)) {
      throw new Error(`Product "${product.name}" (id ${product.id}) needs a "slug": lowercase words joined by dashes, for example "fresh-catch-eye-patches".`);
    }
    if (seen.has(product.slug)) throw new Error(`Products "${seen.get(product.slug)}" and "${product.name}" have the same slug "${product.slug}".`);
    seen.set(product.slug, product.name);
  }
}

export const productPath = (product) => `/shop/${product.slug}`;
export const productUrl = (product) => SITE + productPath(product);

const escapeAttr = (text) => String(text).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const jsonForScript = (value) => JSON.stringify(value, null, 2).replace(/</g, "\\u003c");
const dollars = (cents) => (cents / 100).toFixed(2);

// One or two plain sentences for search results and link previews.
export function summary(text, limit = 155) {
  const paragraphs = text.split(/\n\s*\n/);
  const plain = (paragraphs.find((paragraph) => !/^\s*please note\b/i.test(paragraph)) || paragraphs[0]).replace(/\s+/g, " ").trim();
  if (plain.length <= limit) return plain;
  const cut = plain.slice(0, limit - 1);
  return cut.slice(0, cut.lastIndexOf(" ")).replace(/[,;:.\-–—\s]+$/, "") + "…";
}

const pageTitle = (product) => `${product.name} | The Retail Room at Areté`;

function priceRange(product) {
  if (product.priceRangeCents) return product.priceRangeCents;
  const prices = product.variants.map((variant) => variant.priceCents).filter((cents) => Number.isInteger(cents) && cents > 0);
  return prices.length ? [Math.min(...prices), Math.max(...prices)] : null;
}

const productImages = (product) => [...new Set([
  ...product.variants.map((variant) => variant.image),
  ...(product.images || []).map((image) => image.src),
].filter(Boolean))];

export function productSchema(product) {
  const url = productUrl(product);
  const schema = {
    "@context": "https://schema.org",
    "@type": "Product",
    "@id": `${url}#product`,
    name: product.name,
    description: product.description.replace(/\s+/g, " ").trim(),
    image: productImages(product).map((src) => `${SITE}/${src}`),
    brand: { "@type": "Brand", name: product.brand },
    category: product.category,
    url,
  };
  if (product.variants.length === 1 && product.variants[0].sku) schema.sku = product.variants[0].sku;
  const range = priceRange(product);
  // Stock changes during the day, so availability is not written into the
  // page. The page checks live stock when it opens.
  if (range) {
    const common = { priceCurrency: "USD", url, itemCondition: "https://schema.org/NewCondition", seller: { "@id": `${SITE}/#business` } };
    schema.offers = range[0] === range[1]
      ? { "@type": "Offer", price: dollars(range[0]), ...common }
      : { "@type": "AggregateOffer", lowPrice: dollars(range[0]), highPrice: dollars(range[1]), offerCount: product.variants.length, ...common };
  }
  return schema;
}

// Width and height of a JPEG or PNG, so link previews can draw at once.
export function imageSize(buffer) {
  if (buffer.length > 24 && buffer.toString("ascii", 1, 4) === "PNG") return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8) return null;
  let at = 2;
  while (at + 9 < buffer.length) {
    if (buffer[at] !== 0xff) return null;
    const marker = buffer[at + 1];
    const length = buffer.readUInt16BE(at + 2);
    // SOF0-SOF15 hold the frame size, except DHT (C4), JPG (C8) and DAC (CC).
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: buffer.readUInt16BE(at + 5), width: buffer.readUInt16BE(at + 7) };
    }
    at += 2 + length;
  }
  return null;
}

function replaceOnce(html, pattern, value, label) {
  if (!pattern.test(html)) throw new Error(`retail.html: could not find the ${label} to replace for product pages`);
  return html.replace(pattern, () => value);
}

// Makes the source HTML for one product page from retail.html.
export function productPageSource(retailHtml, product, root) {
  const url = productUrl(product);
  const title = escapeAttr(pageTitle(product));
  const description = escapeAttr(summary(product.description));
  const image = product.variants[0].image || product.images?.[0]?.src;
  const size = image ? imageSize(readFileSync(join(root, image))) : null;
  const range = priceRange(product);
  const imageTags = image ? [
    `<meta property="og:image" content="${SITE}/${escapeAttr(image)}" />`,
    ...(size ? [`<meta property="og:image:width" content="${size.width}" />`, `<meta property="og:image:height" content="${size.height}" />`] : []),
    `<meta property="og:image:alt" content="${escapeAttr(product.name)}" />`,
  ].join("\n  ") : "";

  let html = retailHtml;
  // Every relative address on the page (styles, photos, scripts, menu links)
  // must still start at the site root when the page lives under /shop/.
  html = replaceOnce(html, /<meta charset="utf-8" \/>/, '<meta charset="utf-8" />\n  <base href="/" />', "charset tag");
  html = replaceOnce(html, /<title>[^<]*<\/title>/, `<title>${title}</title>`, "title");
  html = replaceOnce(html, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${description}" />`, "description");
  html = replaceOnce(html, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${url}" />`, "canonical link");
  html = replaceOnce(html, /<!-- ===== Open Graph ===== -->[\s\S]*?<!-- ===== Twitter ===== -->[\s\S]*?(?=\n\s*<!-- =====)/, [
    "<!-- ===== Open Graph ===== -->",
    '  <meta property="og:type" content="product" />',
    '  <meta property="og:site_name" content="Areté Float + Wellness" />',
    `  <meta property="og:title" content="${title}" />`,
    `  <meta property="og:description" content="${description}" />`,
    `  <meta property="og:url" content="${url}" />`,
    ...(imageTags ? [`  ${imageTags}`] : []),
    ...(range ? [`  <meta property="product:price:amount" content="${dollars(range[0])}" />`, '  <meta property="product:price:currency" content="USD" />'] : []),
    "",
    "  <!-- ===== Twitter ===== -->",
    '  <meta name="twitter:card" content="summary_large_image" />',
    `  <meta name="twitter:title" content="${title}" />`,
    `  <meta name="twitter:description" content="${description}" />`,
    ...(image ? [`  <meta name="twitter:image" content="${SITE}/${escapeAttr(image)}" />`] : []),
  ].join("\n"), "social preview tags");
  html = replaceOnce(html, /<script type="application\/ld\+json">\s*\{\s*"@context": "https:\/\/schema.org",\s*"@type": "Store"[\s\S]*?<\/script>/,
    `<script type="application/ld+json">\n${jsonForScript(productSchema(product))}\n  </script>`, "Store schema");
  const catalogue = html.match(/<script type="application\/json" id="retail-catalog-data">[\s\S]*?<\/script>/);
  if (!catalogue) throw new Error("retail.html: could not find the catalogue block for product pages");
  const at = catalogue.index + catalogue[0].length;
  return `${html.slice(0, at)}\n  <script type="application/json" id="retail-product-page">${JSON.stringify({ slug: product.slug })}</script>${html.slice(at)}`;
}

// No <lastmod>: the build cannot tell when one product last changed, and a
// date that changes on every build teaches search engines to ignore it.
export function sitemapEntries(products) {
  return products.map((product) => `  <url>\n    <loc>${productUrl(product)}</loc>\n    <changefreq>weekly</changefreq>\n    <priority>0.6</priority>\n  </url>`).join("\n");
}
