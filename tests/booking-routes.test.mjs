import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync(new URL("../booking-notice.js", import.meta.url), "utf8");
const widget = "https://www.joinblvd.com/b/52268a33-85eb-4646-b0f0-8a61f9510654/widget";

function browser(withWidget = true, pathname = "/", hostname = "floatarete.com") {
  let handleClick;
  const calls = [];
  const dialogs = [];
  const events = [];
  const makeElement = () => ({
    open: false, buttons: {}, setAttribute() {}, addEventListener() {},
    showModal() { this.open = true; }, close() { this.open = false; },
    querySelector(selector) {
      return this.buttons[selector] ||= { addEventListener(name, fn) { this[name] = fn; } };
    },
  });
  const document = {
    head: { appendChild() {} }, body: { appendChild() {} },
    referrer: "https://floatarete.com/retail?order=example-private-token",
    createElement(tag) { const el = makeElement(); if (tag === "dialog") dialogs.push(el); return el; },
    querySelectorAll: () => [], querySelector: () => ({ parentNode: { insertBefore() {} } }),
    addEventListener(name, fn) { if (name === "click") handleClick = fn; },
  };
  const current = new URL(pathname, `https://${hostname}`);
  const location = { href: current.href, origin: current.origin, pathname: current.pathname, hostname, assign: (url) => calls.push({ fallback: url }) };
  const window = { location, gtag: (...args) => events.push(JSON.parse(JSON.stringify(args))), blvd: withWidget ? { openBookingWidget: (options) => calls.push(options.urlParams) } : undefined };
  vm.runInNewContext(source, { document, window, URL });
  function click(href, dataset = {}, proceed = true) {
    const anchor = { href, dataset };
    handleClick({ button: 0, target: { closest: () => anchor }, preventDefault() {}, stopImmediatePropagation() {} });
    const note = dialogs.find(el => el.open);
    if (note && proceed) note.buttons[".arete-booking-note__continue"].click();
    return calls.length ? JSON.parse(JSON.stringify(calls.at(-1))) : undefined;
  }
  return { click, events, dialogs };
}

test("regular booking explicitly resets the gift-card mode and remembered destination", () => {
  const page = browser();
  const gift = widget + "?path=%2Fcart%2Fmenu%2FGift%20Cards%2FGIFT_CARD&visitType=GIFT_CARD";
  assert.equal(page.click(gift).visitType, "GIFT_CARD");
  assert.deepEqual(page.click("https://floatarete.com/#book-now"), { path: "/cart/menu", visitType: "SELF_VISIT" });
  assert.equal(page.click(gift).visitType, "GIFT_CARD");
  assert.deepEqual(page.click(widget), { path: "/cart/menu", visitType: "SELF_VISIT" });
});

test("service links retain their requested destination after gift-card checkout", () => {
  const page = browser();
  page.click(widget + "?visitType=GIFT_CARD");
  const path = "/cart/menu/Float Tank?type=SERVICE";
  assert.deepEqual(page.click(widget + "?path=" + encodeURIComponent(path)), { path, visitType: "SELF_VISIT" });
});

test("the red light add-on instruction only appears for the combo", () => {
  const page = browser();
  const path = "/cart/menu/Sauna | RLT | Halotherapy/s_7ae386a7-b03b-42f6-bd97-a25d94e59cc2";
  const url = widget + "?path=" + encodeURIComponent(path);
  assert.deepEqual(page.click(url, { saunaRedLight: "true" }), { path, visitType: "SELF_VISIT" });
  assert.equal(page.dialogs[0].querySelector(".arete-booking-note__addon").hidden, false);
  assert.deepEqual(page.click(url), { path, visitType: "SELF_VISIT" });
  assert.equal(page.dialogs[0].querySelector(".arete-booking-note__addon").hidden, true);
});

test("gift-card links without an explicit mode still open gift cards", () => {
  const path = "/cart/menu/Gift Cards/GIFT_CARD";
  assert.deepEqual(browser().click(widget + "?path=" + encodeURIComponent(path)), { path, visitType: "GIFT_CARD" });
});

test("the full-page fallback also resets ordinary booking to the main menu", () => {
  const result = browser(false).click("https://floatarete.com/#book-now");
  const url = new URL(result.fallback);
  assert.equal(url.searchParams.get("visitType"), "SELF_VISIT");
  assert.equal(url.searchParams.get("path"), "/cart/menu");
});

test("Book Now on a shop product page opens booking instead of going to the home page", () => {
  // Product pages use <base href="/">, so the menu's #book-now becomes /#book-now there.
  const page = browser(true, "/shop/fresh-catch-eye-patches");
  assert.deepEqual(page.click("https://floatarete.com/#book-now"), { path: "/cart/menu", visitType: "SELF_VISIT" });
});


test("booking tracking distinguishes clicking, continuing, and gift purchases without sharing private URL details", () => {
  const page = browser(true, "/float.html?email=person@example.org#other");
  const gift = widget + "?path=%2Fcart%2Fmenu%2FGift%20Cards%2FGIFT_CARD";
  page.click(gift);
  assert.deepEqual(page.events, []);
  page.click("https://floatarete.com/#book-now", {}, false);
  assert.deepEqual(page.events.map((event) => event[1]), ["arete_booking_click"]);
  page.click("https://floatarete.com/#book-now");
  assert.deepEqual(page.events.map((event) => event[1]), ["arete_booking_click", "arete_booking_click", "arete_booking_open"]);
  assert.deepEqual(page.events[2], ["event", "arete_booking_open", {
    send_to: "G-E4KK9FDJ4T", page_location: "https://floatarete.com/float.html", page_referrer: "https://floatarete.com",
  }]);
  const preview = browser(true, "/float.html", "preview.example");
  preview.click("https://preview.example/#book-now");
  assert.deepEqual(preview.events, []);
});

test("the three booking button events preserve the service without sending private details", () => {
  const page = browser(true, "/red_light.html?guest=private#bundle");
  const service = widget + "?path=%2Fcart%2Fmenu%2FFloat%20Tank";
  page.click(service, { bookingOffer: "float_60" }, false);
  page.click(service, { bookingOffer: "contrast" });
  page.click(service, { saunaRedLight: "true" });
  page.click(service, { bookingOffer: "guest@example.com" });
  assert.deepEqual(page.events.map(([, name]) => name).filter((name) => /_(float_60|contrast|sauna_red_light)$/.test(name)), [
    "arete_booking_click_float_60", "arete_booking_click_contrast", "arete_booking_open_contrast",
    "arete_booking_click_sauna_red_light", "arete_booking_open_sauna_red_light",
  ]);
  assert.doesNotMatch(JSON.stringify(page.events), /private|guest@|#bundle/);
});
