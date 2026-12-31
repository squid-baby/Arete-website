import { cleanJourney, mergeJourney } from "./owners-journey.mjs";
// Owners reporting accepts weekly aggregates only. Amounts are cents and rates
// are basis points. A missing field means the source did not verify a number.
import { ShopError } from "./shop-core.mjs";
import { addDays, weekOf } from "./owners-summary.mjs";
import { cleanTraffic, validReportDate } from "./owners-marketing.mjs";

const metric = (key, label, format = "count", direction) => ({ key, label, format, direction });
export const REPORTS = {
  sales: {
    title: "Studio sales", source: "Boulevard · Sales summary",
    metrics: [
      metric("serviceSales", "Service sales", "money", "up"), metric("retailSales", "Retail sales", "money", "up"),
      metric("processingFees", "Card processing fees", "money"),
    ],
  },
  studio: {
    title: "Studio performance", source: "Boulevard · Business summary",
    metrics: [
      metric("appointments", "Appointments", "count", "up"), metric("canceled", "Canceled appointments", "count", "down"),
      metric("prebooked", "Pre-booked appointments", "count", "up"), metric("newClients", "New clients", "count", "up"),
      metric("returningClients", "Returning clients", "count", "up"), metric("returningRate", "Returning client rate", "rate"),
      metric("utilization", "Staff utilization", "rate"), metric("serviceAverage", "Service sales per appointment", "money", "up"),
    ],
  },
  members: {
    title: "Memberships", source: "Boulevard · Sales summary and membership reports",
    metrics: [
      metric("active", "Active at week end", "count", "up"), metric("started", "Memberships activated", "count", "up"),
      metric("canceled", "Memberships canceled", "count", "down"), metric("paused", "Memberships paused"),
      metric("pastDue", "Memberships past due", "count", "down"), metric("newSales", "New membership sales", "money", "up"),
      metric("recurringSales", "Recurring membership sales", "money", "up"),
    ],
  },
  finance: {
    title: "Financial health", source: "Reconciled bank or bookkeeping records",
    metrics: [
      metric("payroll", "Payroll paid", "money"), metric("debtPayments", "Debt payments", "money"),
      metric("taxReserve", "Tax reserve at week end", "money"),
    ],
  },
  ga: {
    title: "Website traffic", source: "Google Analytics (GA4)",
    metrics: [
      metric("sessions", "Sessions", "count", "up"), metric("users", "Active users", "count", "up"),
      metric("views", "Page views", "count", "up"), metric("engagement", "Engagement rate", "rate", "up"),
      metric("keyEvents", "Tracked key events", "count", "up"),
    ],
  },
  email: {
    title: "Newsletter performance", source: "EmailOctopus · Campaign reports",
    metrics: [
      metric("campaigns", "Campaigns sent"), metric("sent", "Emails sent"),
      metric("openRate", "Unique open rate", "rate", "up"), metric("clickRate", "Unique click rate", "rate", "up"),
      metric("unsubscribed", "Unsubscribes"), metric("bounced", "Bounces"),
    ],
  },
  instagram: {
    title: "Instagram performance", source: "Meta · Instagram Insights",
    metrics: [
      metric("views", "Views", "count", "up"), metric("reach", "Accounts reached", "count", "up"),
      metric("interactions", "Content interactions", "count", "up"),
      metric("follows", "New follows", "count", "up"),
      metric("profileVisits", "Profile visits", "count", "up"), metric("linkClicks", "Link clicks", "count", "up"),
      metric("linkTaps", "Profile link taps", "count", "up"),
    ],
  },
};

const fail = (message) => { throw new ShopError(message); };
const isObject = (value) => value && typeof value === "object" && !Array.isArray(value);
const integer = (value, min = 0, max = 100_000_000) => Number.isSafeInteger(value) && value >= min && value <= max;
const only = (value, keys) => isObject(value) && Object.keys(value).every((key) => keys.includes(key));
const channelsAllowed = new Set([
  "Affiliates", "AI Assistants", "Audio", "Cross-network", "Direct", "Display", "Email", "Mobile Push Notifications",
  "Organic Search", "Organic Shopping", "Organic Social", "Organic Video", "Paid Other", "Paid Search", "Paid Shopping",
  "Paid Social", "Paid Video", "Referral", "SMS", "Unassigned", "(not set)", "(other)",
]);
const legacy = { sales: ["newMoney", "soldAhead", "taxTips", "redeemed"], finance: ["bills", "ownerMoney", "bank"] };

function validateValues(values, metrics) {
  if (!only(values, metrics.map((m) => m.key))) fail("Choose only fields listed for this report.");
  for (const { key, format, label } of metrics) {
    if (Object.hasOwn(values, key) && !integer(values[key], format === "money" ? -100_000_000 : 0, format === "rate" ? 10_000 : 100_000_000)) {
      fail(`${label} must be a whole number in the report's units.`);
    }
  }
  return { ...values };
}

function reportTraffic(previous, incoming, keepPrevious) {
  if (!incoming) return previous;
  const merged = { ...previous, ...incoming };
  if (incoming.sources && previous?.sources) {
    merged.sources = keepPrevious ? { ...incoming.sources, ...previous.sources } : { ...previous.sources, ...incoming.sources };
  }
  if (keepPrevious && previous) {
    for (const field of ["daily", "campaigns"]) {
      if (!previous[field] || !incoming[field]) continue;
      const rows = new Map([...incoming[field], ...previous[field]].map((row) => [row.date + ":" + (row.tag || ""), row]));
      merged[field] = [...rows.values()];
    }
  }
  return merged;
}

export function normalizeReport(input, today) {
  if (!only(input, ["week", "source", "values", "channels", "traffic", "journey", "evaluation", "asOf"])) fail("Use the weekly aggregate report fields.");
  const { source, week, values, channels, traffic, journey, evaluation, asOf } = input;
  if (!Object.hasOwn(REPORTS, source)) fail("Choose a supported reporting source.");
  if (!validReportDate(week) || weekOf(week) !== week || addDays(week, 6) >= today) fail("Use the Monday of a completed reporting week.");
  if (asOf !== undefined && (!validReportDate(asOf) || asOf < addDays(week, 6) || asOf > today)) fail("Use a valid report date for this completed week.");
  const numbers = validateValues(values, REPORTS[source].metrics);
  const rowNames = new Set();
  if (channels !== undefined && (source !== "ga" || !Array.isArray(channels) || channels.length > 30 || !channels.every((row) => {
    if (!only(row, ["channel", "sessions", "keyEvents"]) || !channelsAllowed.has(row.channel) ||
        !integer(row.sessions) || (row.keyEvents !== undefined && !integer(row.keyEvents)) || rowNames.has(row.channel)) return false;
    rowNames.add(row.channel);
    return true;
  }))) fail("Use GA4 channel totals only. Remove links and individual records.");
  const scores = evaluation === undefined ? {} : validateValues(evaluation, (legacy[source] || []).map((key) => metric(key, key, "money")));
  if (traffic !== undefined && source !== "ga") fail("Daily website traffic belongs to GA4.");
  if (journey !== undefined && source !== "ga") fail("Website journeys belong to GA4.");
  const path = journey === undefined ? undefined : cleanJourney(journey);
  const website = traffic === undefined ? undefined : cleanTraffic(traffic, week);
  if (!Object.keys(numbers).length && !channels?.length && !Object.keys(scores).length && !website?.daily?.length && !website?.campaigns?.length && !Object.keys(website?.sources || {}).length && !Object.keys(path || {}).length) fail("Add at least one verified aggregate.");
  return { week, source, values: numbers, ...(channels !== undefined ? { channels } : {}), ...(website ? { traffic: website } : {}), ...(path ? { journey: path } : {}), ...(asOf ? { asOf } : {}), evaluation: scores };
}

// Updates one source and one week, under the owners record's existing
// concurrent-write protection. A failed run never clears a received value.
export function storeReport(data, input, { at, automatic }) {
  const { week, source, values, channels, traffic, journey, evaluation, asOf } = input;
  const reports = (data.reporting ||= {});
  const entry = ((reports[week] ||= {})[source] ||= {});
  const previous = entry.report;
  const covered = Object.keys(values).every((key) => Object.hasOwn(previous?.values || {}, key)) &&
    (channels === undefined || previous?.channels !== undefined) && traffic === undefined && journey === undefined;
  if (!automatic || !previous || previous.automatic || !covered) {
    const ownerUpload = automatic && previous && !previous.automatic;
    entry.report = {
      values: ownerUpload ? { ...values, ...previous.values } : { ...previous?.values, ...values },
      ...(channels !== undefined || previous?.channels !== undefined ? { channels: ownerUpload ? previous.channels ?? channels : channels ?? previous?.channels } : {}),
      ...(traffic || previous?.traffic ? { traffic: reportTraffic(previous?.traffic, traffic, ownerUpload) } : {}),
      ...(journey || previous?.journey ? { journey: mergeJourney(previous?.journey, journey, ownerUpload) } : {}),
      ...(asOf || previous?.asOf ? { asOf: ownerUpload ? previous.asOf ?? asOf : asOf ?? previous?.asOf } : {}),
      at: ownerUpload ? previous.at : at,
      automatic: ownerUpload ? false : automatic,
    };
  }
  if (automatic) entry.attempt = { state: "received", at };
  if (Object.keys(evaluation).length) {
    const numbers = (data.weeks[week] ||= { numbers: {}, notes: {} }).numbers;
    for (const [key, value] of Object.entries(evaluation)) {
      if (!Object.hasOwn(numbers, key) || numbers[key] === null) numbers[key] = value;
    }
  }
  return { week, source, report: entry.report };
}
