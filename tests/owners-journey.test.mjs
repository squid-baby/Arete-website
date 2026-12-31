import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { cleanJourney, collectJourney, mergeJourney, SERVICES } from "../netlify/lib/owners-journey.mjs";

test("service journeys preserve verified zeros and reject untrusted data and impossible paths", () => {
  assert.deepEqual(cleanJourney({ services: { float: { views: 0 } } }), { services: { float: { views: 0 } } });
  assert.throws(() => cleanJourney({ services: { "/private": { views: 1 } } }), /verified/);
  assert.throws(() => cleanJourney({ services: { float: { person: "guest@example.com" } } }), /verified/);
  assert.throws(() => cleanJourney({ booking: { clicked: 5, continued: 6 } }), /verified/);
  assert.throws(() => cleanJourney({ booking: { clicked: 5, confirmed: 3 } }), /verified/);
  assert.deepEqual(mergeJourney(
    { services: { float: { views: 12 } } },
    { services: { float: { views: 11, clicks: 4 }, sauna: { views: 7 } } }, true,
  ), { services: { float: { views: 12, clicks: 4 }, sauna: { views: 7 } } });
});

test("the service ranking combines verified page aliases and survives unavailable or sampled funnel reports", async () => {
  const report = await collectJourney({
    run: async (metrics) => {
      if (metrics[0] === "eventCount") return { rows: [] };
      return { rows: [ ["/float.html", "8"], ["/float", "2"], ["/Massage.html", "3"] ].map(([path, value]) =>
        ({ dimensionValues: [{ value: path }], metricValues: [{ value }] })) };
    },
    metricRows: (response) => response.rows,
    runFunnel: async ({ funnelBreakdown }) => {
      if (funnelBreakdown) throw new Error("Unavailable");
      return { funnelTable: {
        metadata: { samplingMetadatas: [{ samplesReadCount: "4", samplingSpaceSize: "10" }] },
        rows: [{ dimensionValues: [{ value: "1. clicked" }], metricValues: [{ value: "5" }] }],
      } };
    },
    hostFilter: { filter: { fieldName: "hostName" } },
  });
  assert.deepEqual(report, { services: { float: { views: 10 }, massage: { views: 3 } } });
});

test("the browser ranks service pages, keeps missing figures distinct and explains measured drop-off", () => {
  const window = {};
  vm.runInNewContext(readFileSync(new URL("../owners-journey.js", import.meta.url), "utf8"), { window });
  const week = "2027-01-04";
  const html = window.renderOwnersJourney({
    data: { thisWeek: "2027-01-11", servicePages: SERVICES, reporting: {
      [week]: { ga: { report: { values: { sessions: 123 }, journey: {
        services: { massage: { views: 7, clicks: 0 }, float: { views: 16, clicks: 4 } },
        booking: { clicked: 10, continued: 5 },
        retail: { bag: 8, clicked: 6, payment: 6 },
      } } } },
      "2026-12-28": { ga: { report: { values: { sessions: 100 }, journey: { services: { float: { views: 20 } } } } } },
    } },
    week, day: (date) => date,
    addDays: (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10),
    esc: (text) => text,
  });
  assert.ok(html.indexOf("Float therapy") < html.indexOf("Massage"));
  assert.match(html, /−20%/);
  assert.match(html, /<td>0<\/td><td><span class="journey-missing">—/);
  assert.match(html, /5 stopped/);
  assert.match(html, /Waiting for a completed booking matched by Analytics/);
  assert.match(html, /Checkout drop-off over time/);
  assert.match(html, /<strong>2<\/strong> <span class="cap">\(25%\)/);
  assert.match(html, /<strong>0<\/strong> <span class="cap">\(0%\)/);
  assert.match(html, /class="journey-history-empty">Before tracking started/);
});
