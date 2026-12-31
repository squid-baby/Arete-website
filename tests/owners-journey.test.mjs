import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { BOOKING_BUTTONS, cleanJourney, collectBookingButtons, collectJourney, mergeJourney, SERVICES } from "../netlify/lib/owners-journey.mjs";

test("service journeys preserve verified zeros and reject untrusted data and impossible paths", () => {
  assert.deepEqual(cleanJourney({ services: { float: { views: 0 } } }), { services: { float: { views: 0 } } });
  assert.throws(() => cleanJourney({ services: { "/private": { views: 1 } } }), /verified/);
  assert.throws(() => cleanJourney({ services: { float: { person: "guest@example.com" } } }), /verified/);
  assert.throws(() => cleanJourney({ booking: { clicked: 5, continued: 6 } }), /verified/);
  assert.throws(() => cleanJourney({ booking: { clicked: 5, confirmed: 3 } }), /verified/);
  assert.throws(() => cleanJourney({ bookingButtons: { sauna: { clicks: 3 } } }), /verified/);
  assert.throws(() => cleanJourney({ bookingButtons: { contrast: { path: { clicked: 7, continued: 3, checkout: 4 } } } }), /verified/);
  const received = { float_60: { clicks: 8, path: { clicked: 7, continued: 6, checkout: 5, confirmed: 2 } } };
  assert.deepEqual(mergeJourney({ bookingButtons: received }, {
    bookingButtons: { float_60: { clicks: 9, path: { clicked: 5, continued: 4 } }, contrast: { clicks: 0 } },
  }, false).bookingButtons, { float_60: { ...received.float_60, clicks: 9 }, contrast: { clicks: 0 } });
  assert.deepEqual(mergeJourney(
    { services: { float: { views: 12 } } },
    { services: { float: { views: 11, clicks: 4 }, sauna: { views: 7 } } }, true,
  ), { services: { float: { views: 12, clicks: 4 }, sauna: { views: 7 } } });
});

test("booking buttons request exact Boulevard items and keep unverified provider zeros missing", async () => {
  const table = (steps, counts) => ({ funnelTable: {
    dimensionHeaders: [{ name: "funnelStepName" }], metricHeaders: [{ name: "activeUsers" }],
    rows: counts.map((x, i) => ({ dimensionValues: [{ value: `${i + 1}. ${steps[i].name}` }], metricValues: [{ value: String(x) }] })),
  } });
  let hasComboSignal = false;
  const read = () => collectBookingButtons({
    hostFilter: { filter: { fieldName: "hostName" } },
    metricRows: (report) => report.rows,
    run: async ([metric], { dimensionFilter, dimensions }) => {
      assert.equal(metric, "eventCount");
      assert.deepEqual(dimensions, ["eventName"]);
      assert.deepEqual(dimensionFilter.andGroup.expressions[1].filter.inListFilter.values,
        ["arete_booking_click_float_60", "arete_booking_click_contrast", "arete_booking_click_sauna_red_light"]);
      return { rows: [
        { dimensionValues: [{ value: "arete_booking_click_float_60" }], metricValues: [{ value: "14" }] },
        { dimensionValues: [{ value: "arete_booking_click_sauna_red_light" }], metricValues: [{ value: "7" }] },
      ] };
    },
    runFunnel: async ({ funnel: { steps } }) => {
      const filters = JSON.stringify(steps);
      if (steps.length === 1) {
        assert.equal(steps[0].name, "confirmed");
        return table(steps, [hasComboSignal ? 1 : 0]);
      }
      if (filters.includes("_float_60")) {
        assert.match(filters, /"value":"60 Minute Float"/);
        return table(steps, [12, 10, 6, 2]);
      }
      if (filters.includes("_contrast")) {
        if (steps.length === 4) throw new Error("Provider item details unavailable");
        return table(steps, [4, 0]);
      }
      for (const { filterExpression } of steps.slice(2)) {
        assert.deepEqual(filterExpression.andGroup.expressions.slice(1).map(({ funnelEventFilter }) =>
          funnelEventFilter.funnelParameterFilterExpression.funnelParameterFilter.stringFilter.value),
        ["30 Minute Sauna", "Red Light Therapy"]);
      }
      return table(steps, [6, 3, 2, 0]);
    },
  });
  const first = await read();
  assert.deepEqual(first, {
    float_60: { clicks: 14, path: { clicked: 12, continued: 10, checkout: 6, confirmed: 2 } },
    contrast: { path: { clicked: 4, continued: 0 } },
    sauna_red_light: { clicks: 7, path: { clicked: 6, continued: 3, checkout: 2 } },
  });
  hasComboSignal = true;
  assert.equal((await read()).sauna_red_light.path.confirmed, 0);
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
    data: { thisWeek: "2027-01-11", servicePages: SERVICES, bookingButtons: BOOKING_BUTTONS, reporting: {
      [week]: { ga: { report: { values: { sessions: 123 }, journey: {
        services: { massage: { views: 7, clicks: 0 }, float: { views: 16, clicks: 4 } },
        booking: { clicked: 10, continued: 5 },
        bookingButtons: { float_60: { clicks: 9, path: { clicked: 6, continued: 3, checkout: 1, confirmed: 0 } } },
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
  assert.match(html, /Booking buttons by service/);
  assert.match(html, /3 stopped before this step \(50%\)/);
  assert.match(html, /Matched Boulevard confirmations<\/span><strong>0<\/strong>/);
  assert.match(html, /Checkout drop-off over time/);
  assert.match(html, /<strong>2<\/strong> <span class="cap">\(25%\)/);
  assert.match(html, /<strong>0<\/strong> <span class="cap">\(0%\)/);
  assert.match(html, /class="journey-history-empty">Before tracking started/);
});
