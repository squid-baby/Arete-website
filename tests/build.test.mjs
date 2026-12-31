// Checks the build step (scripts/build.mjs) and the files that search engines
// and AI assistants read: robots.txt, sitemap.xml, llms.txt.
//
// Run with:  node --test
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { build, loadBookingRoutes, rewriteFloatHelmLinks } from "../scripts/build.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
const read = (...p) => readFileSync(join(...p), "utf8");

// Pages that are drawn by React in the browser (they have an empty #root).
const reactPages = readdirSync(root).filter(
  (f) => f.endsWith(".html") && read(root, f).includes('type="text/babel"'),
);

// The words a crawler sees when it does not run JavaScript.
const visibleWords = (html) =>
  html
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;

let built;
before(() => {
  built = build();
});

test("every React page is built", () => {
  assert.ok(reactPages.length >= 13, `expected 13+ React pages, found ${reactPages.length}`);
  assert.deepEqual([...built].sort(), [...reactPages].sort());
});

for (const page of reactPages) {
  test(`${page}: text and H1 are in the HTML without JavaScript`, () => {
    const html = read(dist, page);
    assert.match(html, /<h1[\s>]/, "no <h1> in the built HTML");
    const words = visibleWords(html);
    assert.ok(words >= 250, `only ${words} words readable without JavaScript`);
  });

  test(`${page}: ships compiled scripts, not the Babel compiler`, () => {
    const html = read(dist, page);
    assert.doesNotMatch(html, /@babel\/standalone/);
    assert.doesNotMatch(html, /type="text\/babel"/);
    for (const [, src] of html.matchAll(/<script src="([^"?]+\.js)\?v=/g)) {
      assert.ok(statSync(join(dist, src)).size > 0, `${src} is missing from dist/`);
    }
  });

  test(`${page}: keeps its structured data`, () => {
    const src = read(root, page);
    const html = read(dist, page);
    const count = (s) => (s.match(/application\/ld\+json/g) ?? []).length;
    assert.ok(count(html) >= count(src), "a JSON-LD block was lost");
    for (const [, json] of html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)) {
      assert.doesNotThrow(() => JSON.parse(json), "JSON-LD is not valid JSON");
    }
  });
}

test("no built page links to the old FloatHelm booking site", () => {
  const files = readdirSync(dist, { recursive: true }).filter((f) => f.endsWith(".html"));
  for (const f of files) assert.doesNotMatch(read(dist, f), /floathelm\.com/, f);
});

test("FloatHelm links become the matching Boulevard links", () => {
  const routes = loadBookingRoutes();
  const out = rewriteFloatHelmLinks('<a href="https://aretefloattank.floathelm.com/store/giftcards">', routes);
  assert.equal(out, `<a href="${routes.widget}?path=%2Fcart%2Fmenu%2FGift%20Cards%2FGIFT_CARD">`);
  const unknown = rewriteFloatHelmLinks('href="https://aretefloattank.floathelm.com/booking"', routes);
  assert.equal(unknown, `href="${routes.widget}"`);
});

test("service page booking buttons link to the intended Boulevard appointments", () => {
  const expected = [
    ["float.html", "/cart/menu/Float Tank/s_cc7f5fd3-a524-4a0d-a9e8-62091ed65ca5"],
    ["Contrast-Therapy.html", "/cart/menu/Contrast%20Therapy%20%28Cold%20Plunge%2F%20Sauna%29/s_fae2e953-60c5-419d-864a-3407c63a298c"],
    ["red_light.html", "/cart/menu/Sauna | RLT | Halotherapy/s_7ae386a7-b03b-42f6-bd97-a25d94e59cc2"],
  ];
  for (const [page, path] of expected) {
    const html = read(dist, page);
    const href = html.match(/class="hero__cta-row"><a href="([^"]+)"/)[1];
    const target = new URL(href.replaceAll("&amp;", "&"));
    assert.equal(target.origin, "https://www.joinblvd.com", page);
    assert.equal(target.searchParams.get("path"), path, page);
    assert.equal(target.searchParams.get("visitType"), "SELF_VISIT", page);
    if (page === "float.html") {
      const marked = [...html.matchAll(/<a href="([^"]+)" data-booking-offer="float_60"/g)];
      assert.deepEqual(marked.map(([, link]) => link), Array(3).fill(href));
    }
    if (page === "Contrast-Therapy.html") {
      const marked = [...html.matchAll(/<a href="([^"]+)" data-booking-offer="contrast"/g)];
      assert.deepEqual(marked.map(([, link]) => link), Array(2).fill(href));
    }
    if (page === "red_light.html") {
      const marked = [...html.matchAll(/<a href="([^"]+)" data-sauna-red-light="true"/g)];
      assert.deepEqual(marked.map(([, link]) => link), Array(4).fill(href));
    }
  }
});

test("sauna and red light prices agree across visible pages and search markup", () => {
  const redLight = read(dist, "red_light.html");
  assert.match(redLight, /\$30 sauna \+ \$20 red light add-on/);
  assert.match(redLight, /<div class="plan__price"[^>]*>\$50<\/div>/);
  assert.doesNotMatch(redLight, /\$75|5-Pack|\$53 \/ visit|\$189|\$265/);
  assert.match(redLight, /href="packages\.html#rlt"/);
  assert.match(read(dist, "sauna.html"), /\$50 total for a 30-minute infrared sauna \(\$30\) and a 20-minute red light add-on \(\$20\)/);
  const faq = read(dist, "faq.html");
  assert.match(faq, /\$50 total for a 30-minute sauna \(\$30\) and a 20-minute red light add-on \(\$20\)/);
  const schema = (html, type) => [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)]
    .map(([, json]) => JSON.parse(json)).find(entry => entry["@type"] === type);
  const faqPairing = schema(faq, "FAQPage").mainEntity.find(q => q.name === "How much is sauna with red light, and how do I book it?");
  assert.match(faqPairing.acceptedAnswer.text, /\$50 total.*\$30.*\$20/);
  assert.deepEqual(schema(redLight, "Service").offers.map(offer => offer.price), ["20.00", "50.00"]);
  const packs = schema(read(dist, "packages.html"), "OfferCatalog").itemListElement;
  assert.equal(packs.find(offer => offer.name === "8 Red Light Therapy Sessions").price, "144");
  assert.match(read(dist, "llms.txt"), /Sauna \+ red light: \$50 total \(\$30 for a 30-minute sauna \+ \$20 for a 20-minute red light add-on\)/);
});

test("FAQ page has FAQPage schema in the HTML, one entry per question", () => {
  const src = read(root, "faq.html");
  const groups = JSON.parse(src.match(/<script[^>]*id="faq-data"[^>]*>([\s\S]*?)<\/script>/)[1]);
  const questions = groups.flatMap((g) => g.items);
  const html = read(dist, "faq.html");
  const schema = JSON.parse(html.match(/<script type="application\/ld\+json" id="__faq-schema">([\s\S]*?)<\/script>/)[1]);
  assert.equal(schema["@type"], "FAQPage");
  assert.equal(schema.mainEntity.length, questions.length);
});

test("project files are not published", () => {
  const published = readdirSync(dist);
  for (const f of [".github", "node_modules", "scripts", "tests", "docs", "package.json", "AGENTS.md", "README.md", "netlify", "shop-shipping.json", "shop-tax.json"]) {
    assert.ok(!published.includes(f), `${f} should not be in dist/`);
  }
  for (const f of ["_redirects", "robots.txt", "sitemap.xml", "llms.txt"]) {
    assert.ok(published.includes(f), `${f} must be in dist/`);
  }
});

test("robots.txt welcomes AI assistants and lists the sitemap", () => {
  const robots = read(root, "robots.txt");
  for (const bot of ["GPTBot", "OAI-SearchBot", "ClaudeBot", "Claude-SearchBot", "PerplexityBot", "Google-Extended", "meta-webindexer"]) {
    assert.match(robots, new RegExp(`^User-agent: ${bot}$`, "m"), `${bot} not named`);
  }
  assert.doesNotMatch(robots, /^Disallow: \/$/m, "something blocks the whole site");
  assert.match(robots, /^Sitemap: https:\/\/floatarete\.com\/sitemap\.xml$/m);
});

test("sitemap, llms.txt and canonicals use the final URLs, not ones that redirect", () => {
  const redirected = /floatarete\.com\/(Massage\.html|Contrast-Therapy\.html|home\.html)/;
  assert.doesNotMatch(read(root, "sitemap.xml"), redirected);
  assert.doesNotMatch(read(root, "llms.txt"), redirected);
  for (const f of readdirSync(root).filter((f) => f.endsWith(".html"))) {
    const canonical = read(root, f).match(/rel="canonical" href="([^"]+)"/);
    if (canonical) assert.doesNotMatch(canonical[1], redirected, f);
  }
});

test("every canonical page is in the sitemap, and noindex pages are not", () => {
  const sitemap = read(root, "sitemap.xml");
  for (const f of readdirSync(root).filter((f) => f.endsWith(".html"))) {
    const html = read(root, f);
    const canonical = html.match(/rel="canonical" href="([^"]+)"/);
    if (!canonical) continue;
    const listed = sitemap.includes(`<loc>${canonical[1]}</loc>`);
    const slug = f.replace(/\.html$/, "");
    if (/<meta(?=[^>]*name="robots")(?=[^>]*content="[^"]*noindex)[^>]*>/.test(html)) {
      assert.ok(!listed, `${f} is noindex but in the sitemap`);
      for (const loc of [`/${slug}<`, `/${slug}.html<`]) assert.ok(!sitemap.includes(loc), `${f} is noindex but in the sitemap`);
    }
    else assert.ok(listed, `${canonical[1]} (${f}) missing`);
  }
});

test("the home page leads first-time guests from booking guidance to all six services", () => {
  const html = read(dist, "index.html");
  assert.match(html, /<h1[^>]*>A quiet arrival\.<br\s*\/?\s*>A private room\.<br\s*\/?\s*><em>Time to yourself\.<\/em><\/h1>/);
  assert.match(html, /href="https:\/\/www\.joinblvd\.com\/b\/[^"]+\/widget"[^>]*>Book your first visit/);
  assert.match(html, /href="#first-visit"[^>]*>What to expect/);
  const firstVisit = html.match(/<section[^>]*id="first-visit"[^>]*>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(firstVisit, "the homepage has a first-visit guide");
  assert.match(firstVisit, /href="#services"[^>]*>Explore all services/);
  const services = html.match(/<section[^>]*id="services"[^>]*>([\s\S]*?)<\/section>/)?.[1];
  assert.ok(services, "the all-services link has a destination");
  assert.deepEqual([...services.matchAll(/<h3 class="service-name">([^<]+)<\/h3>/g)].map((match) => match[1]), [
    "Float Tank", "Infrared Sauna", "Contrast Therapy", "Massage", "Red Light Therapy", "Halotherapy"
  ]);
  assert.deepEqual([...services.matchAll(/href="([^"]+)" class="service-more"/g)].map((match) => match[1]), [
    "float.html", "sauna.html", "/contrast-therapy", "/massage", "red_light.html", "halotherapy.html"
  ]);
});

test("the homepage uses the studio name on the page and in its titles", () => {
  const html = read(dist, "index.html");
  assert.match(html, /<title>Float Tank, Sauna &amp; Massage \| Areté Wellness Studio \| Carrboro, NC<\/title>/);
  assert.match(html, /<meta property="og:title" content="Areté Wellness Studio \| Carrboro, NC"/);
  assert.match(html, /home-hero__eyebrow">Areté Wellness Studio · Carrboro, NC<\/p>/);
});

test("home page images have alt text and are small", () => {
  const home = read(root, "home.jsx");
  for (const [tag] of home.matchAll(/<img [^>]*>/g)) {
    assert.doesNotMatch(tag, /alt=""/, `empty alt: ${tag}`);
  }
  for (const [, src] of home.matchAll(/src="(assets\/[^"?]+)/g)) {
    const kb = statSync(join(root, src)).size / 1024;
    assert.ok(kb < 400, `${src} is ${Math.round(kb)} KB`);
  }
  assert.ok(statSync(join(root, "assets/arete-logo.png")).size < 200 * 1024, "logo is over 200 KB");
});

// ---------- Shop product pages (/shop/<slug>) ----------
const catalog = JSON.parse(read(root, "retail.html").match(/id="retail-catalog-data">([\s\S]*?)<\/script>/)[1]);

test("every shop product has its own built page with preview tags and schema", () => {
  const files = readdirSync(join(dist, "shop"));
  assert.equal(files.length, catalog.products.length, "one page per product");
  for (const product of catalog.products) {
    const html = read(dist, "shop", `${product.slug}.html`);
    const url = `https://floatarete.com/shop/${product.slug}`;
    assert.match(html, /<base href="\/" \/>/, `${product.slug}: relative links need the site root`);
    assert.ok(html.includes(`<link rel="canonical" href="${url}" />`), `${product.slug}: canonical`);
    assert.ok(html.includes(`<meta property="og:url" content="${url}" />`), `${product.slug}: og:url`);
    assert.match(html, /<meta property="og:type" content="product" \/>/);
    const image = html.match(/<meta property="og:image" content="https:\/\/floatarete\.com\/([^"]+)" \/>/);
    assert.ok(image, `${product.slug}: no og:image`);
    assert.ok(statSync(join(dist, image[1])).size > 0, `${product.slug}: preview photo missing`);
    assert.doesNotMatch(html, /floatarete\.com\/retail\.html" \/>/, `${product.slug}: still points at the shop page`);
    const schemas = [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const schema = schemas.find((s) => s["@type"] === "Product");
    assert.ok(schema, `${product.slug}: no Product schema`);
    assert.equal(schema.name, product.name);
    assert.equal(schema.url, url);
    assert.ok(schema.offers?.priceCurrency === "USD", `${product.slug}: no price in schema`);
    assert.ok(html.includes(`id="retail-product-page">{"slug":"${product.slug}"}`), `${product.slug}: page does not say which product to show`);
    // The product text is in the HTML, so link previews and search engines read it without JavaScript.
    assert.match(html, /<h1 id="shop-product-title">/, `${product.slug}: no product heading in the HTML`);
  }
});

test("the three launch products have their requested addresses", () => {
  for (const slug of ["fresh-catch-eye-patches", "nodpod-weighted-sleep-mask", "santas-workshop-soy-candle"]) {
    assert.ok(statSync(join(dist, "shop", `${slug}.html`)).size > 0, slug);
  }
});

test("every product address is in the built sitemap", () => {
  const sitemap = read(dist, "sitemap.xml");
  for (const product of catalog.products) assert.ok(sitemap.includes(`<loc>https://floatarete.com/shop/${product.slug}</loc>`), product.slug);
});

test("_redirects shows product pages at /shop/<slug>", () => {
  assert.match(read(root, "_redirects"), /^\/shop\/:slug\s+\/shop\/:slug\.html\s+200$/m);
});

// Remove this test with the holiday line in faq.html after Dec 27, 2026.
test("FAQ page states the holiday hours without JavaScript, in the text and the schema", () => {
  const line = "Holiday hours: Tuesday, Dec 22, 10 AM–1 PM. Closed Wednesday, Dec 23 through Saturday, Dec 26. Sunday, Dec 27, 11:30 AM–3 PM. Gift cards are available anytime online or at the self-serve station on the front porch.";
  const html = read(dist, "faq.html");
  assert.ok(html.includes(`<p>${line}</p>`), "holiday hours missing from the page text");
  const schema = JSON.parse(html.match(/id="__faq-schema">([\s\S]*?)<\/script>/)[1]);
  const answer = schema.mainEntity.find((e) => /What are your hours/.test(e.name)).acceptedAnswer.text;
  assert.ok(answer.startsWith(line), "holiday hours missing from the FAQ schema");
});
