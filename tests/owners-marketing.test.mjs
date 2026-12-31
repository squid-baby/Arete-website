import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { ownersTools } from "../netlify/lib/owners-tools.mjs";
import { addDays } from "../netlify/lib/owners-summary.mjs";
import { memoryStore } from "../scripts/memory-store.mjs";

const now = () => Date.parse("2027-01-14T17:00:00Z");
const owner = { name: "owner" };
const week = "2027-01-04";
const mailing = { date: "2027-01-09", type: "email", label: "Winter newsletter", tag: "example-newsletter" };

test("marketing notes are private, validated and safe to retry", async () => {
  const owners = ownersTools({ store: memoryStore(), now });
  const add = (input) => owners.run("record_marketing_activity", input, owner);
  const { activity } = await add(mailing);
  assert.deepEqual(await add(mailing), { activity });
  assert.deepEqual(await owners.marketingTags(week), ["example-newsletter"]);
  assert.deepEqual(await owners.marketingTags("2027-01-11"), ["example-newsletter"]);
  assert.deepEqual(await owners.marketingTags("2027-01-18"), []);
  await assert.rejects(add({ ...mailing, label: "Another event" }), /already assigned/);
  await assert.rejects(add({ ...mailing, tag: "someone@example.com" }), /campaign tag/);
  await assert.rejects(add({ ...mailing, label: "someone@example.com" }), /email addresses/);
  await assert.rejects(add({ ...mailing, date: "2027-02-27" }), /went out/);
  assert.throws(() => owners.importReport({
    week, source: "ga", values: { sessions: 10 },
    traffic: { daily: [{ date: "2027-01-03", sessions: 1 }] },
  }, false), /GA4 dates/);
  assert.throws(() => owners.importReport({
    week, source: "ga", values: { sessions: 10 },
    traffic: { campaigns: [{ date: week, tag: "winter", sessions: 10, contact: "name" }] },
  }, false), /GA4 dates/);
  await owners.run("remove_marketing_activity", { id: activity.id }, owner);
  assert.deepEqual((await owners.run("get_dashboard", {}, owner)).activities, []);
});

test("timeline matches three calendar days across weeks and distinguishes overlap, tags and missing values", () => {
  const window = {};
  vm.runInNewContext(readFileSync("owners-marketing.js", "utf8"), { window });
  const source = (daily, campaigns = []) => ({ ga: { report: { traffic: { daily, campaigns } } } });
  const rows = (items) => items.map(([date, sessions]) => ({ date, sessions }));
  const data = {
    today: "2027-01-14",
    reporting: {
      "2026-12-28": source(rows([["2027-01-02", 10], ["2027-01-03", 20]])),
      [week]: source(rows([["2027-01-04", 10], ["2027-01-09", 15], ["2027-01-10", 0]]), [
        { date: "2027-01-09", tag: "example-newsletter", sessions: 4 },
        { date: "2027-01-09", tag: "other-campaign", sessions: 70 },
      ]),
      "2027-01-11": source(rows([["2027-01-11", 35]]), [{ date: "2027-01-11", tag: "example-newsletter", sessions: 5 }]),
    },
    activities: [
      { id: "mailing", ...mailing },
      { id: "promotion", date: "2027-01-08", type: "promotion", label: "Winter promotion" },
    ],
    activityTypes: { email: "Email", promotion: "Promotion" },
  };
  const render = () => window.renderOwnersMarketing({ data, week, day: (date) => date, addDays, esc: (value) => value });
  const html = render();
  assert.match(html, /50 sitewide sessions compared with 40 .+\(\+25%\)/);
  assert.match(html, /9 tagged sessions reported/);
  assert.match(html, /1 other activity overlaps this window/);
  assert.match(html, /Three-day site traffic is missing/);
  assert.doesNotMatch(html, /79 tagged/);
  delete data.reporting["2027-01-11"];
  const partial = render();
  assert.doesNotMatch(partial, /50 sitewide/);
  assert.match(partial, /4 tagged sessions reported/);
});
