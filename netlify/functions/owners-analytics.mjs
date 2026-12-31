import { createRemoteJWKSet, jwtVerify } from "jose";
import { collectAnalytics } from "../lib/owners-collect.mjs";
import { BOOKING_BUTTONS } from "../lib/owners-journey.mjs";
import { ownersRuntime } from "../lib/owners-runtime.mjs";
import { addDays, localDate, weekOf } from "../lib/owners-summary.mjs";

const googleKeys = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));
const tokenOptions = {
  algorithms: ["RS256"],
  issuer: ["https://accounts.google.com", "accounts.google.com"],
  audience: "https://floatarete.com/.netlify/functions/owners-analytics",
  subject: "115636529463614045026", // Owners Dashboard GA4 Reader
  requiredClaims: ["exp", "iat"],
  maxTokenAge: "10m",
  clockTolerance: 10,
};
const analyticsEnv = { OWNERS_GA_PROPERTY_ID: "542930883" };

export async function handleAnalyticsImport(request, context, {
  runtime = ownersRuntime, keys = googleKeys, now = Date.now(), fetcher = fetch,
} = {}) {
  const respond = (status) => new Response(null, { status, headers: { "Cache-Control": "no-store" } });
  if (request.method !== "POST") return respond(405);
  const token = request.headers.get("authorization")?.match(/^Bearer ([\w.-]+)$/i)?.[1];
  if (!token) return respond(401);
  try {
    await jwtVerify(token, keys, { ...tokenOptions, currentDate: new Date(now) });
  } catch {
    return respond(401);
  }

  const { env, owners } = await runtime(context);
  if (env.CONTEXT !== "production") return respond(404);

  const accessToken = await request.text();
  if (accessToken.length > 4096 || !/^[\w.~+/-]+=*$/.test(accessToken)) return respond(400);
  const today = localDate(now);
  const week = addDays(weekOf(today), -7);
  const [previous, tags] = await Promise.all([owners.reportStatus(week), owners.marketingTags(week)]);
  const ga = previous.ga;
  const traffic = ga?.report?.traffic;
  const journey = ga?.report?.journey;
  const hasCampaigns = tags.every((tag) => traffic?.queriedTags?.includes(tag));
  const hasBooking = journey?.booking?.confirmed !== undefined;
  const hasBookingButtons = Object.keys(BOOKING_BUTTONS).every((id) => {
    const row = journey?.bookingButtons?.[id];
    return row?.clicks !== undefined && (row.clicks === 0 || row.path?.confirmed !== undefined);
  });
  if (ga?.attempt?.state === "received" && traffic?.daily?.length && hasCampaigns &&
      traffic.sources?.referral && traffic.sources?.ai &&
      journey?.services && hasBooking && hasBookingButtons && journey?.retail) return respond(204);

  try {
    const report = await collectAnalytics({
      week, env: analyticsEnv, accessToken, fetcher, tags, includeJourney: true,
    });
    if (!report) throw new Error("Analytics has no verified rows for the week");
    await owners.importReport({ ...report, source: "ga", week, asOf: today }, true);
    return respond(204);
  } catch (error) {
    // Report failures without recording request headers, Google responses or business totals.
    console.warn("Weekly Analytics import failed", { week, status: Number.isInteger(error.status) ? error.status : undefined });
    await owners.recordAttempt(week, "ga", "failed");
    return respond(502);
  }
}

export default (request, context) => handleAnalyticsImport(request, context);
