import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { ownersTools } from "../netlify/lib/owners-tools.mjs";
import { collectAnalytics, collectNewsletter, collectOwnersWeek } from "../netlify/lib/owners-collect.mjs";
import { handleOwnersPage } from "../netlify/lib/owners-doors.mjs";
import { memoryStore } from "../scripts/memory-store.mjs";

const week = "2027-01-04";
const now = Date.parse("2027-01-13T14:00:00Z");
const who = { name: "owner" };
const dashboard = (owners) => owners.run("get_dashboard", {}, who);
const importReport = (owners, source, values, rest) => owners.run("import_weekly_report", { week, source, values, ...rest }, who);

test("weekly imports preserve plan, notes, todos and existing scorecard values, including zero", async () => {
  const plan = { goal: "Example goal", start: week, target: 10000 };
  const notes = { worked: "Example note" };
  const todos = [{ id: "test", text: "Example task" }];
  const older = { numbers: { bills: 1244 }, notes };
  const owners = ownersTools({
    now: () => now,
    store: memoryStore({ "round-up": { plan, todos, weeks: {
      "2026-12-28": older,
      [week]: { numbers: { bills: 0, newMoney: 7712 }, notes, finishedAt: "2027-01-11" },
    } } }),
  });
  const previous = await dashboard(owners);
  await importReport(owners, "sales", { retailSales: 1842 }, { evaluation: { newMoney: 1612, taxTips: 0 } });
  await importReport(owners, "finance", {}, { evaluation: { bills: 2700 } });
  await importReport(owners, "members", { started: 0 });
  const updated = await dashboard(owners);
  assert.deepEqual(updated.plan, plan);
  assert.deepEqual(updated.todos, todos);
  assert.deepEqual(updated.periods, previous.periods);
  assert.deepEqual(updated.weeks[0], previous.weeks[0]);
  assert.deepEqual(updated.weeks[1].numbers, { bills: 0, newMoney: 7712, taxTips: 0 });
  assert.deepEqual(updated.weeks[1].notes, notes);
  assert.equal(updated.weeks[1].finishedAt, "2027-01-11");
  assert.deepEqual(updated.reporting[week].members.report.values, { started: 0 });
});

test("the import accepts dated weekly aggregates only and rejects individual records", async () => {
  const owners = ownersTools({ now: () => now, store: memoryStore() });
  await assert.rejects(importReport(owners, "email", { campaigns: 0 }, { week: "2027-01-11" }), /completed/);
  await assert.rejects(importReport(owners, "email", { campaigns: 0 }, { week: "2027-01-05" }), /Monday/);
  await assert.rejects(importReport(owners, "email", { campaigns: null }), /whole number/);
  await assert.rejects(importReport(owners, "email", { contacts: ["Example person"] }), /fields listed/);
  await assert.rejects(importReport(owners, "email", { openRate: 10001 }), /whole number/);
  await assert.rejects(importReport(owners, "ga", { sessions: 1 }, { channels: [{ channel: "person@example.com", sessions: 1 }] }), /channel totals/);
  await assert.rejects(importReport(owners, "ga", { sessions: 1 }, { channels: [{ channel: "Email", sessions: 1, client: "Example" }] }), /channel totals/);
  const response = await handleOwnersPage(new Request("https://floatarete.com/.netlify/functions/owners", {
    method: "POST", body: JSON.stringify({ tool: "get_dashboard" }),
  }), { owners, env: { OWNERS_PASSWORD: "example-password" } });
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual((await dashboard(owners)).reporting, {});
});

test("a failed collection preserves verified data and production write settings are required", async () => {
  const owners = ownersTools({ now: () => now, store: memoryStore() });
  const input = { week, source: "email", values: { campaigns: 1, sent: 600 } };
  await owners.importReport(input, false);
  const unavailable = () => { throw new Error("Unavailable"); };
  await collectOwnersWeek({ owners, env: { CONTEXT: "deploy-preview", OWNERS_WEEKLY_COLLECTION: "1" }, now, fetcher: unavailable });
  assert.equal((await owners.reportStatus(week)).ga, undefined);
  await collectOwnersWeek({
    owners, now, fetcher: unavailable,
    env: { CONTEXT: "production", OWNERS_WEEKLY_COLLECTION: "1", OWNERS_EMAILOCTOPUS_KEY: "test", OWNERS_EMAILOCTOPUS_LISTS: "f771d725-ec93-49f9-9f26-9bfbacb11251" },
  });
  const sources = await owners.reportStatus(week);
  assert.equal(sources.ga.attempt.state, "missing");
  assert.equal(sources.email.attempt.state, "failed");
  assert.deepEqual(sources.email.report.values, input.values);
  await owners.importReport({ week, source: "email", values: { sent: 620, unsubscribed: 0 } }, true);
  const { report, attempt } = (await owners.reportStatus(week)).email;
  assert.deepEqual(report.values, { campaigns: 1, sent: 600, unsubscribed: 0 });
  assert.equal(attempt.state, "received");
});

test("newsletter collection uses the sent date in Eastern time and only the configured lists", async () => {
  const list = "12b5af81-0556-4a64-9939-339c0bc3a337";
  const id = "e2138b03-4f64-4b61-9ca1-667348df54fe";
  const env = { OWNERS_EMAILOCTOPUS_KEY: "sample", OWNERS_EMAILOCTOPUS_LISTS: list };
  const calls = [];
  const fetcher = async (url, options) => {
    calls.push(url.pathname);
    assert.equal(options.redirect, "error");
    if (url.pathname.endsWith("/summary")) return Response.json({
      id, sent: 100, opened: { unique: 42 }, clicked: { unique: 5 }, bounced: { hard: 0, soft: 2 }, unsubscribed: 1,
    });
    return Response.json({ data: [
      { id, to: [list], status: "SENT", sent_at: "2027-01-11T01:00:00Z" },
      { id, to: [list], status: "SENT", sent_at: "2027-01-04T01:00:00Z" },
      { id, to: [list], status: "DRAFT" },
    ], paging: { next: null } });
  };
  const result = await collectNewsletter({ week, env, fetcher });
  assert.deepEqual(result.values, { campaigns: 1, sent: 100, openRate: 4200, clickRate: 500, bounced: 2, unsubscribed: 1 });
  assert.equal(calls.length, 2);
  const empty = await collectNewsletter({ week, env, fetcher: async () => Response.json({ data: [], paging: { next: null } }) });
  assert.deepEqual(empty.values, { campaigns: 0, sent: 0, bounced: 0, unsubscribed: 0 });
});

test("analytics collection verifies week, timezone, site and report coverage", async () => {
  const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
  const env = { OWNERS_GA_PROPERTY_ID: "1234", OWNERS_GA_SERVICE_ACCOUNT: JSON.stringify({ client_email: "sample@example.com", private_key: privateKey }) };
  let truncated = false;
  const fetcher = async (url, request) => {
    if (url === "https://oauth2.googleapis.com/token") return Response.json({ access_token: "sample" });
    assert.equal(request.headers.Authorization, "Bearer sample");
    const body = JSON.parse(request.body);
    assert.deepEqual(body.dateRanges, [{ startDate: week, endDate: "2027-01-10" }]);
    assert.ok(body.dimensionFilter.filter.inListFilter.values.includes("floatarete.com"));
    const vals = body.dimensions ? ["45", "0"] : ["61", "47", "89", "0.42", "0"];
    return Response.json({
      metadata: { timeZone: "America/New_York", dataLossFromOtherRow: false },
      rowCount: truncated ? 31 : 1, metricHeaders: body.metrics,
      rows: [{ dimensionValues: [{ value: "Email" }], metricValues: vals.map((value) => ({ value })) }],
    });
  };
  const report = await collectAnalytics({ week, env, fetcher, now });
  assert.deepEqual(report.values, { sessions: 61, users: 47, views: 89, engagement: 4200, keyEvents: 0 });
  assert.deepEqual(report.channels, [{ channel: "Email", sessions: 45, keyEvents: 0 }]);
  truncated = true;
  await assert.rejects(collectAnalytics({ week, env, fetcher, now }), /could not be verified/);
});

test("the browser shows verified zero, missing data and incomplete rolling coverage distinctly", async () => {
  const owners = ownersTools({ now: () => now, store: memoryStore() });
  await importReport(owners, "members", { started: 0 });
  const data = await dashboard(owners);
  const window = {};
  vm.runInNewContext(readFileSync("owners-reporting.js", "utf8"), { window });
  const html = window.renderOwnersReports({
    data, week,
    day: (date) => date,
    addDays: (date, n) => new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10),
    esc: (value) => value,
  });
  assert.match(html, /Memberships activated<\/dt><dd>0<\/dd>/);
  assert.match(html, /Active at week end<\/dt><dd><span class="report-missing">Missing/);
  assert.match(html, /0 of 4 weeks/);
  assert.match(html, /Awaiting verified channel data/);
});
