import { collectSources } from "./owners-acquisition.mjs";
import { collectBookingButtons, collectJourney } from "./owners-journey.mjs";
// The weekly collectors use official reporting APIs and keep aggregate rows only.
import { sign } from "node:crypto";
import { addDays, localDate, weekOf } from "./owners-summary.mjs";
import { activityTag } from "./owners-marketing.mjs";

const GOOGLE_TOKEN = "https://oauth2.googleapis.com/token";
const EMAIL_API = "https://emailoctopus.com/api/1.6/";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const googleFields = ["sessions", "activeUsers", "screenPageViews", "engagementRate", "keyEvents"];
const bounds = (week) => ({ startDate: week, endDate: addDays(week, 6) });

async function readJson(fetcher, url, options) {
  const response = await fetcher(url, { ...options, redirect: "error", signal: AbortSignal.timeout(6500) });
  if (!response.ok) {
    const error = new Error("Reporting request failed");
    error.status = response.status;
    throw error;
  }
  return response.json();
}

function count(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error("Unexpected count in report");
  return value;
}
function rate(value) {
  if (!Number.isFinite(value) || value < 0 || value > 1) throw new Error("Unexpected rate in report");
  return Math.round(value * 10000);
}
function number(value) {
  if (typeof value !== "string" || !/^\d+(?:\.\d+)?$/.test(value)) throw new Error("Unexpected Analytics metric");
  return Number(value);
}
function asCounts(values) {
  return values.map((value) => count(number(value.value)));
}
function metricRows(report, names) {
  const rows = report.rows || [];
  if (report.metadata?.subjectToThresholding || report.metadata?.dataLossFromOtherRow ||
      report.metadata?.timeZone !== "America/New_York" ||
      report.metricHeaders?.map(({ name }) => name).join() !== names.join() ||
      rows.length !== (report.rowCount ?? 0)) {
    throw new Error("The Analytics report could not be verified");
  }
  return rows;
}

async function googleToken(fetcher, env, now) {
  const { client_email: iss, private_key: key } = JSON.parse(env.OWNERS_GA_SERVICE_ACCOUNT);
  if (typeof iss !== "string" || typeof key !== "string") throw new Error("Invalid Analytics account");
  const encoded = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const iat = Math.floor(now / 1000);
  const unsigned = `${encoded({ alg: "RS256", typ: "JWT" })}.${encoded({
    iss, scope: "https://www.googleapis.com/auth/analytics.readonly", aud: GOOGLE_TOKEN, iat, exp: iat + 300,
  })}`;
  const assertion = `${unsigned}.${sign("RSA-SHA256", Buffer.from(unsigned), key).toString("base64url")}`;
  const result = await readJson(fetcher, GOOGLE_TOKEN, {
    method: "POST", body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion }),
  });
  if (typeof result.access_token !== "string" || !result.access_token) throw new Error("No Analytics access token");
  return result.access_token;
}

export async function collectAnalytics({ week, env, accessToken, fetcher = fetch, now = Date.now(), tags = [], includeJourney = false }) {
  if (!env.OWNERS_GA_PROPERTY_ID || !(accessToken || env.OWNERS_GA_SERVICE_ACCOUNT)) return null;
  if (!/^\d+$/.test(env.OWNERS_GA_PROPERTY_ID)) throw new Error("Invalid Analytics property");
  const token = accessToken || await googleToken(fetcher, env, now);
  const hostFilter = {
    filter: { fieldName: "hostName", inListFilter: { values: ["floatarete.com", "www.floatarete.com"], caseSensitive: false } },
  };
  const request = (method, body, action) => readJson(fetcher, `https://analyticsdata.googleapis.com/${method}/properties/${env.OWNERS_GA_PROPERTY_ID}:${action}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const run = (metrics, { dimensions = [], dimensionFilter = hostFilter, limit = 30 } = {}) => request("v1beta", {
    dateRanges: [bounds(week)], dimensionFilter,
    metrics: metrics.map((name) => ({ name })), limit,
    ...(dimensions.length ? { dimensions: dimensions.map((name) => ({ name })), orderBys: [{ metric: { metricName: metrics[0] }, desc: true }] } : {}),
  }, "runReport");
  const runFunnel = (body) => request("v1alpha", { dateRanges: [bounds(week)], ...body }, "runFunnelReport");
  const sessionRows = async (dimensions, options) => {
    const rows = metricRows(await run(["sessions"], { dimensions, ...options }), ["sessions"]);
    return rows.map((row) => {
      const [raw, campaign] = row.dimensionValues.map(({ value }) => value);
      const date = raw?.replace(/^(\d{4})(\d{2})(\d{2})$/, "$1-$2-$3");
      if (!date || date < week || date > addDays(week, 6) || !/^20\d{2}-\d{2}-\d{2}$/.test(date)) {
        throw new Error("Analytics returned a date outside this report");
      }
      const sessions = count(number(row.metricValues[0].value));
      if (campaign === undefined && dimensions.length === 1) return { date, sessions };
      if (!tags.includes(campaign)) throw new Error("Analytics returned an unrequested campaign");
      return { date, sessions, tag: campaign };
    });
  };
  const manualCampaign = "sessionManualCampaignName";
  const safeTags = tags.length <= 20 && tags.every(activityTag);
  const details = [
    sessionRows(["date"], { limit: 7 }),
    safeTags && tags.length ? sessionRows(["date", manualCampaign], {
      limit: 140,
      dimensionFilter: { andGroup: { expressions: [
        hostFilter, { filter: { fieldName: manualCampaign, inListFilter: { values: tags, caseSensitive: true } } },
      ] } },
    }) : Promise.resolve(undefined),
  ];
  const channelFields = ["sessions", "keyEvents"];
  const [summary, attribution, [daily, campaigns, journey, sources]] = await Promise.all([
    run(googleFields), run(channelFields, { dimensions: ["sessionDefaultChannelGroup"] }), Promise.allSettled([
      ...details,
      includeJourney ? collectJourney({ run, runFunnel, metricRows, hostFilter }) : undefined,
      includeJourney ? collectSources({ run, hostFilter, metricRows }) : undefined,
    ]),
  ]);
  const [row] = metricRows(summary, googleFields);
  // A report without rows can also mean the wrong property or no tracking.
  if (!row) return null;
  const channelRows = metricRows(attribution, channelFields);
  if (!channelRows.length || (summary.rows?.length !== 1)) throw new Error("Analytics returned incomplete totals");
  const [sessions, users, views, engagement, keyEvents] = row.metricValues.map((v) => number(v.value));
  const baseJourney = journey.status === "fulfilled" ? journey.value : undefined;
  // Start the per-button queries after the existing reports so they don't
  // compete with the core traffic reports for Analytics' concurrency quota.
  const bookingButtons = includeJourney ? await collectBookingButtons({ run, runFunnel, metricRows, hostFilter }).catch(() => ({})) : {};
  const websiteJourney = { ...baseJourney, ...(Object.keys(bookingButtons).length ? { bookingButtons } : {}) };
  return {
    values: { sessions: count(sessions), users: count(users), views: count(views), ...(sessions > 0 ? { engagement: rate(engagement) } : {}), keyEvents: count(keyEvents) },
    channels: channelRows.map((row) => {
      const [sessions, keyEvents] = asCounts(row.metricValues);
      const label = row.dimensionValues[0].value;
      const channel = label === "AI Assistant" ? "AI Assistants" : label;
      return { channel, sessions, keyEvents };
    }),
    ...(Object.keys(websiteJourney).length ? { journey: websiteJourney } : {}),
    traffic: {
      ...(sources.status === "fulfilled" && sources.value ? { sources: sources.value } : {}),
      ...(daily.status === "fulfilled" && daily.value.length ? { daily: daily.value } : {}),
      ...(campaigns.status === "fulfilled" && campaigns.value ? { campaigns: campaigns.value, queriedTags: tags } : {}),
    },
  };
}

export async function collectNewsletter({ week, env, fetcher = fetch }) {
  if (!env.OWNERS_EMAILOCTOPUS_KEY || !env.OWNERS_EMAILOCTOPUS_LISTS) return null;
  const lists = new Set(env.OWNERS_EMAILOCTOPUS_LISTS.split(",").map((id) => id.trim()));
  if ([...lists].some((id) => !uuid.test(id))) throw new Error("Invalid newsletter lists");
  const get = (path, parameters) => {
    const url = new URL(path, EMAIL_API);
    url.search = new URLSearchParams({ ...parameters, api_key: env.OWNERS_EMAILOCTOPUS_KEY });
    return readJson(fetcher, url);
  };
  const campaigns = new Set();
  for (let page = 1; ; page++) {
    if (page > 25) throw new Error("Newsletter pagination exceeded collection limit");
    const batch = await get("campaigns", { page, limit: 100 });
    if (!Array.isArray(batch.data) || !batch.paging || !Object.hasOwn(batch.paging, "next")) throw new Error("Unexpected campaign listing");
    for (const campaign of batch.data) {
      if (campaign.status !== "SENT") continue;
      const time = Date.parse(campaign.sent_at);
      if (!Number.isFinite(time) || !Array.isArray(campaign.to) || !uuid.test(campaign.id)) throw new Error("Incomplete sent campaign");
      const sent = localDate(time);
      if (sent >= week && sent <= addDays(week, 6) && campaign.to.some((id) => lists.has(id))) campaigns.add(campaign.id);
    }
    if (!batch.paging.next) break;
  }
  const totals = { sent: 0, opened: 0, clicked: 0, bounced: 0, unsubscribed: 0 };
  for (const id of campaigns) {
    const result = await get(`campaigns/${id}/reports/summary`);
    if (result.id !== id) throw new Error("Unexpected campaign report");
    totals.sent += count(result.sent);
    totals.opened += count(result.opened?.unique);
    totals.clicked += count(result.clicked?.unique);
    totals.bounced += count(result.bounced?.hard) + count(result.bounced?.soft);
    totals.unsubscribed += count(result.unsubscribed);
  }
  const { sent, opened, clicked, bounced, unsubscribed } = totals;
  return { values: { campaigns: campaigns.size, sent, bounced, unsubscribed, ...(sent ? { openRate: rate(opened / sent), clickRate: rate(clicked / sent) } : {}) } };
}

export async function collectOwnersWeek({ owners, env, now = Date.now(), fetcher = fetch }) {
  if (env.CONTEXT !== "production" || env.OWNERS_WEEKLY_COLLECTION !== "1") return;
  const today = localDate(now);
  const week = addDays(weekOf(today), -7);
  const previous = await owners.reportStatus(week);
  await Promise.all(Object.entries({ ga: collectAnalytics, email: collectNewsletter }).map(async ([source, collect]) => {
    const tags = source === "ga" ? await owners.marketingTags(week) : [];
    const traffic = previous.ga?.report?.traffic;
    const missingTraffic = source === "ga" && (!traffic?.daily || tags.some((tag) => !traffic.queriedTags?.includes(tag)));
    if (previous[source]?.attempt?.state === "received" && !missingTraffic) return;
    try {
      const hasConnection = source === "ga"
        ? env.OWNERS_GA_PROPERTY_ID && env.OWNERS_GA_SERVICE_ACCOUNT
        : env.OWNERS_EMAILOCTOPUS_KEY && env.OWNERS_EMAILOCTOPUS_LISTS;
      if (!hasConnection && previous[source]?.attempt) return;
      const report = await collect({ week, env, fetcher, now, tags });
      if (report) await owners.importReport({ week, source, asOf: today, ...report }, true);
      else await owners.recordAttempt(week, source, hasConnection ? "failed" : "missing");
    } catch {
      await owners.recordAttempt(week, source, "failed");
    }
  }));
}
