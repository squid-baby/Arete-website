import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { cleanSources, collectSources } from "../netlify/lib/owners-acquisition.mjs";
import { REPORTS } from "../netlify/lib/owners-reporting.mjs";

const hostFilter = { filter: { fieldName: "hostName" } };
const row = (channel, source, sessions, engaged) => ({
  dimensionValues: [{ value: channel }, { value: source }],
  metricValues: [{ value: String(sessions) }, { value: String(engaged) }],
});

test("referral and AI reports keep domain summaries, not URLs or individual records", async () => {
  const data = await collectSources({
    hostFilter, metricRows: (r) => r.rows,
    run: async (metrics, options) => {
      assert.deepEqual(metrics, ["sessions", "engagedSessions"]);
      assert.deepEqual(options.dimensions, ["sessionDefaultChannelGroup", "sessionSource"]);
      assert.deepEqual(options.dimensionFilter.andGroup.expressions[0], hostFilter);
      return { rows: [
        row("Referral", "Partner.Example", 5, 3), row("Referral", "person@example.test", 2, 1),
        row("Referral", "https://example.org/?private=123", 1, 1), row("AI Assistant", "chatgpt.com", 3, 1),
        row("AI Assistants", "chatgpt.com", 2, 1),
      ] };
    },
  });
  assert.deepEqual(data, {
    referral: [{ source: "partner.example", sessions: 5, engagedSessions: 3 }, { source: "Source unavailable", sessions: 3, engagedSessions: 2 }],
    ai: [{ source: "chatgpt.com", sessions: 5, engagedSessions: 2 }],
  });
  assert.throws(() => cleanSources({ referral: [{ source: "person@example.test", sessions: 1, engagedSessions: 1 }] }), /public referring domains/);
  assert.throws(() => cleanSources({ ai: [{ source: "chatgpt.com", sessions: 0, engagedSessions: 1 }] }), /visit counts/);
});

test("the traffic report exposes keyboard-operable source details for the supported channels", () => {
  const window = {};
  vm.runInNewContext(readFileSync(new URL("../owners-reporting.js", import.meta.url), "utf8"), { window });
  const addDays = (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
  const html = window.renderOwnersReports({
    week: "2027-01-04", day: (date) => date, addDays, esc: (text) => text,
    data: { thisWeek: "2027-01-11", weeks: [], reportSources: REPORTS, reporting: {
      "2027-01-04": { ga: { report: { values: {}, channels: [
        { channel: "Referral", sessions: 4 }, { channel: "AI Assistants", sessions: 1 },
      ], traffic: { sources: { referral: [{ source: "partner.example", sessions: 4, engagedSessions: 3 }] } } } } },
    } },
  });
  assert.match(html, /<details class="channel-sources"><summary>Referral<\/summary>[\s\S]*partner\.example[\s\S]*4 visits · 3 engaged/);
  assert.match(html, /<summary>AI Assistants<\/summary><p>Source details are awaiting verification/);
});
