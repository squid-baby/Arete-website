// Checks that hours, prices and the new gift card and Carrboro pages agree
// everywhere on the site. AI assistants skip or repeat wrong facts when the
// site says different things in different places.
//
// Run with:  node --test
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(join(root, f), "utf8");
const htmlPages = readdirSync(root).filter((f) => f.endsWith(".html"));

const jsonLd = (html) =>
  [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

// Confirmed by Jen, October 2026.
const HOURS = [
  { dayOfWeek: ["Tuesday", "Wednesday", "Thursday", "Friday"], opens: "10:00", closes: "18:30" },
  { dayOfWeek: ["Saturday", "Sunday"], opens: "10:00", closes: "16:00" },
];

// Lowest price on each service page (the "from" price), as shown to visitors.
const FROM_PRICES = {
  "Float Therapy": "65", "Infrared Sauna": "25", "Contrast Therapy": "50",
  "Massage": "125", "Red Light Therapy": "20", "Halotherapy": "10",
};

for (const page of htmlPages) {
  const business = jsonLd(read(page)).find((d) => d["@id"] === "https://floatarete.com/#business");
  if (!business) continue;

  test(`${page}: business schema has the confirmed hours`, () => {
    const hours = business.openingHoursSpecification.map(({ dayOfWeek, opens, closes }) => ({
      dayOfWeek: [dayOfWeek].flat(), opens, closes,
    }));
    assert.deepEqual(hours, HOURS);
  });

  test(`${page}: business schema prices match the service pages`, () => {
    for (const offer of business.hasOfferCatalog?.itemListElement ?? []) {
      const name = offer.itemOffered.name;
      if (name in FROM_PRICES) assert.equal(offer.price, FROM_PRICES[name], name);
    }
  });
}

test("FAQ and About pages show the confirmed hours", () => {
  for (const f of ["faq.jsx", "about.jsx"]) {
    const src = read(f);
    assert.match(src, /<h4>Tue–Fri<\/h4><p>10 AM – 6:30 PM<\/p>/, f);
    assert.match(src, /<h4>Sat–Sun<\/h4><p>10 AM – 4 PM<\/p>/, f);
    assert.match(src, /<h4>Monday<\/h4><p>Closed<\/p>/, f);
    assert.doesNotMatch(src, /9 AM|8 PM|9 PM|By appointment/, f);
  }
});

test("llms.txt has the confirmed hours and no old ones", () => {
  const llms = read("llms.txt");
  assert.match(llms, /Tuesday–Friday 10 AM – 6:30 PM; Saturday–Sunday 10 AM – 4 PM; closed Monday/);
  assert.doesNotMatch(llms, /9 AM|8 PM|9 PM/);
});

test("llms.txt prices match the service pages", () => {
  const llms = read("llms.txt");
  // The price a service page shows on the pricing card whose name starts with `card`.
  const cardPrice = (file, card) => {
    const m = read(file).match(new RegExp(`name: "${card}[^"]*", price: "\\$?(\\d+)"`));
    assert.ok(m, `${file}: no pricing card named "${card}"`);
    return m[1];
  };
  const expected = [
    ["sauna-therapy.jsx", "15 Min", (p) => `15 min $${p}`],
    ["sauna-therapy.jsx", "30 Min", (p) => `30 min $${p}`],
    ["massage-therapy.jsx", "60 Min", (p) => `60 min $${p}`],
    ["massage-therapy.jsx", "75 Min", (p) => `75 min $${p}`],
    ["massage-therapy.jsx", "90 Min", (p) => `90 min $${p}`],
    ["red-light-therapy.jsx", "First Light", (p) => `first visit $${p}; single`],
    ["red-light-therapy.jsx", "Single Red Light", (p) => `single $${p}`],
    ["red-light-therapy.jsx", "Sauna \\+ Red Light", (p) => `sauna + red light $${p}`],
  ];
  for (const [file, card, text] of expected) {
    const line = text(cardPrice(file, card));
    assert.ok(llms.includes(line), `llms.txt should say "${line}" (from ${file})`);
  }
});

test("the FAQ answers about hours, couples and gift cards", () => {
  const faq = read("faq.html");
  const groups = JSON.parse(faq.match(/id="faq-data">([\s\S]*?)<\/script>/)[1]);
  const questions = groups.flatMap((g) => g.items.map((i) => i.q)).join("\n");
  for (const topic of [/hours/i, /two people/i, /redeem gift cards/i]) {
    assert.match(questions, topic);
  }
});

for (const page of ["gift-cards.html", "visit-carrboro.html"]) {
  test(`${page}: has an H1, a question H2, FAQ schema, and is listed for crawlers`, () => {
    const html = read(page);
    assert.match(html, /<h1[^>]*>/);
    assert.match(html, /<h2>[^<]*\?<\/h2>/, "no question-style H2");
    const faq = jsonLd(html).find((d) => d["@type"] === "FAQPage");
    assert.ok(faq && faq.mainEntity.length >= 4, "FAQPage schema missing or short");
    assert.match(read("sitemap.xml"), new RegExp(`<loc>https://floatarete.com/${page}</loc>`));
    assert.match(read("llms.txt"), new RegExp(`https://floatarete.com/${page}`));
    assert.doesNotMatch(html, /9 AM|8 PM|9 PM/);
  });
}

test("gift card page states the gift card terms and links to Boulevard", () => {
  const html = read("gift-cards.html");
  assert.match(html, /one year/);
  assert.match(html, /email right away/);
  assert.match(html, /printed gift card in an envelope/);
  assert.match(html, /joinblvd\.com\/b\/[^"]+GIFT_CARD/);
  const product = jsonLd(html).find((d) => d["@type"] === "Product");
  assert.equal(product.offers.seller["@id"], "https://floatarete.com/#business");
});

test("every menu's Gift Cards link opens the gift card page", () => {
  const files = [
    ...readdirSync(root).filter((f) => f.endsWith(".jsx") || f.endsWith(".html")),
    ...readdirSync(join(root, "blog")).map((f) => join("blog", f)),
  ];
  for (const f of files) {
    for (const [line] of read(f).matchAll(/<a [^>]*>Gift Cards<\/a>/g)) {
      assert.match(line, /href="\/gift-cards\.html"/, `${f}: ${line}`);
    }
  }
});

test("home page shows real guest reviews and the Google rating", () => {
  const home = read("home.jsx");
  assert.match(home, /<Reviews \/>/);
  assert.match(home, /const GOOGLE_RATING = "Rated [\d.]+ from \d+ Google reviews \([A-Z][a-z]+ \d{4}\)";/);
  assert.match(home, /const GUEST_REVIEWS = \[\s*\{/);
});

test("the float page gives one salt amount", () => {
  const src = read("float-therapy.jsx") + read("float.html");
  assert.doesNotMatch(src, /twelve hundred|1,200/i);
});

test("guest quotes are real Google reviews or the Google rating, not sample text", () => {
  const samples = /Maya R\.|Daniel K\.|Mara K\.|Priya S\.|Reese P\.|Marlee K\.|Lena P\./;
  for (const f of readdirSync(root).filter((f) => f.endsWith(".jsx"))) {
    const src = read(f);
    assert.doesNotMatch(src, samples, f);
    for (const [, who] of src.matchAll(/className="quote__who">([^<{]+)</g)) {
      assert.match(who, /Google/, `${f}: "${who}" is not marked as a Google review`);
    }
  }
});
