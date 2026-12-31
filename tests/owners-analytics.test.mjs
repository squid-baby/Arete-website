import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPair, SignJWT } from "jose";
import { handleAnalyticsImport } from "../netlify/functions/owners-analytics.mjs";
import { ownersTools } from "../netlify/lib/owners-tools.mjs";
import { memoryStore } from "../scripts/memory-store.mjs";

const week = "2027-01-04";
const now = Date.parse("2027-01-13T14:00:00Z");
const audience = "https://floatarete.com/.netlify/functions/owners-analytics";
const reader = "115636529463614045026";
const { publicKey, privateKey } = await generateKeyPair("RS256");
const epoch = now / 1000;

function token({ subject = reader, target = audience, issued = epoch, expires = epoch + 3600 } = {}) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer("https://accounts.google.com")
    .setSubject(subject)
    .setAudience(target)
    .setIssuedAt(issued)
    .setExpirationTime(expires)
    .sign(privateKey);
}

function request(id, access = "read-token") {
  return new Request(audience, {
    method: "POST",
    headers: id ? { Authorization: `Bearer ${id}` } : {},
    body: access,
  });
}

function fixture({ deploy = "production", fetcher } = {}) {
  const owners = ownersTools({ store: memoryStore(), now: () => now });
  const run = (input) => handleAnalyticsImport(input, {}, {
    now,
    keys: publicKey,
    runtime: async () => ({ owners, env: { CONTEXT: deploy } }),
    fetcher,
  });
  return { owners, run };
}

test("only a fresh token for this audience and this reader can reach the production importer", async () => {
  const { owners, run } = fixture({ fetcher: () => assert.fail("Unauthorized request reached Google Analytics") });
  assert.equal((await run(new Request(audience))).status, 405);
  const invalid = [undefined, await token({ subject: "another-reader" }), await token({ target: "https://another.example" }),
    await token({ issued: epoch - 700 }), await token({ issued: epoch - 300, expires: epoch - 60 })];
  for (const id of invalid) assert.equal((await run(request(id))).status, 401);
  assert.equal((await run(request(await token(), "invalid credential"))).status, 400);
  const preview = fixture({ deploy: "deploy-preview", fetcher: () => assert.fail("Preview reached Google Analytics") });
  assert.equal((await preview.run(request(await token()))).status, 404);
  assert.deepEqual(await owners.reportStatus(week), {});
  assert.deepEqual(await preview.owners.reportStatus(week), {});
});

test("the production importer records a successful week once and preserves verified manual values", async () => {
  let requests = 0;
  const { owners, run } = fixture({ fetcher: async (url, options) => {
    requests++;
    assert.match(url, /^https:\/\/analyticsdata\.googleapis\.com\/v1(?:beta|alpha)\/properties\/542930883:run(?:Funnel)?Report$/);
    assert.equal(options.headers.Authorization, "Bearer read-token");
    const query = JSON.parse(options.body);
    assert.deepEqual(query.dateRanges, [{ startDate: week, endDate: "2027-01-10" }]);
    if (query.funnel) {
      const names = query.funnel.steps.map(({ name }) => name);
      const breakdown = query.funnelBreakdown?.breakdownDimension.name;
      const groups = breakdown === "pagePath" ? ["RESERVED_TOTAL", "/float.html"] : breakdown ? ["RESERVED_TOTAL", "mobile"] : [undefined];
      return Response.json({ funnelTable: {
        dimensionHeaders: [{ name: "funnelStepName" }, ...(breakdown ? [{ name: breakdown }] : [])],
        metricHeaders: [{ name: "activeUsers" }],
        rows: groups.flatMap((group) => names.map((name, i) => ({
          dimensionValues: [{ value: `${i + 1}. ${name}` }, ...(group ? [{ value: group }] : [])],
          metricValues: [{ value: String((group === "mobile" ? 6 : 12) - i) }],
        }))),
      } });
    }
    if (query.dimensions?.[1]?.name === "sessionSource") return Response.json({
      metadata: { timeZone: "America/New_York" },
      rowCount: 1, metricHeaders: query.metrics,
      rows: [{ dimensionValues: [{ value: "AI Assistant" }, { value: "chatgpt.com" }],
        metricValues: [{ value: "3" }, { value: "2" }] }],
    });
    const dim = query.dimensions?.[0]?.name;
    if (dim === "eventName") return Response.json({
      metadata: { timeZone: "America/New_York" }, rowCount: 3, metricHeaders: query.metrics,
      rows: ["float_60", "contrast", "sauna_red_light"].map(id => ({
        dimensionValues: [{ value: `arete_booking_click_${id}` }], metricValues: [{ value: "13" }],
      })),
    });
    const dimension = { date: "20270104", pagePath: "/float.html", sessionDefaultChannelGroup: "AI Assistant" }[dim];
    const values = dim === "sessionDefaultChannelGroup" ? ["5", "0"] : dim ? ["5"] : ["60", "40", "91", "0.45", "0"];
    return Response.json({
      metadata: { timeZone: "America/New_York" },
      rowCount: 1,
      metricHeaders: query.metrics,
      rows: [{ dimensionValues: [{ value: dimension }], metricValues: values.map((value) => ({ value })) }],
    });
  } });
  await owners.importReport({ week, source: "ga", values: { sessions: 61 } }, false);
  const id = await token();
  const response = await run(request(id));
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const { report, attempt } = (await owners.reportStatus(week)).ga;
  assert.deepEqual(report.values, { sessions: 61, users: 40, views: 91, engagement: 4500, keyEvents: 0 });
  assert.deepEqual(report.channels, [{ channel: "AI Assistants", sessions: 5, keyEvents: 0 }]);
  assert.equal(report.automatic, false);
  assert.deepEqual(report.journey, {
    services: { float: { views: 5, clicks: 5, confirmed: 9 } },
    booking: { clicked: 12, continued: 11, checkout: 10, confirmed: 9 },
    retail: { bag: 12, clicked: 11, payment: 10 },
    retailMobile: { bag: 6, clicked: 5, payment: 4 },
    bookingButtons: Object.fromEntries(["float_60", "contrast", "sauna_red_light"].map(id => [id, {
      clicks: 13, path: { clicked: 12, continued: 11, checkout: 10, confirmed: 9 },
    }])),
  });
  assert.equal(attempt.state, "received");
  assert.equal((await run(request(id))).status, 204);
  assert.equal(requests, 13);
  assert.deepEqual(report.traffic.sources, { referral: [], ai: [{ source: "chatgpt.com", sessions: 3, engagedSessions: 2 }] });
});

test("a failed Analytics connection is recorded without replacing the last verified numbers", async () => {
  const { owners, run } = fixture({ fetcher: async () => new Response(null, { status: 403 }) });
  await owners.importReport({ week, source: "ga", values: { sessions: 61 } }, false);
  assert.equal((await run(request(await token()))).status, 502);
  const { report, attempt } = (await owners.reportStatus(week)).ga;
  assert.deepEqual(report.values, { sessions: 61 });
  assert.equal(attempt.state, "failed");
});
