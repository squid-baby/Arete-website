// Owners reporting accepts weekly aggregates only. Amounts are cents and rates
// are basis points. A missing field means the source did not verify a number.
import { ShopError } from "./shop-core.mjs";
import { addDays, weekOf } from "./owners-summary.mjs";

const metric = (key, label, format = "count") => ({ key, label, format });
export const REPORTS = {
  sales: {
    title: "Studio sales", source: "Boulevard · Sales summary",
    metrics: [
      metric("serviceSales", "Service sales", "money"), metric("retailSales", "Retail sales", "money"),
      metric("processingFees", "Card processing fees", "money"),
    ],
  },
  studio: {
    title: "Studio performance", source: "Boulevard · Business summary",
    metrics: [
      metric("appointments", "Appointments"), metric("canceled", "Canceled appointments"),
      metric("prebooked", "Pre-booked appointments"), metric("newClients", "New clients"),
      metric("returningClients", "Returning clients"), metric("returningRate", "Returning client rate", "rate"),
      metric("utilization", "Staff utilization", "rate"), metric("serviceAverage", "Service sales per appointment", "money"),
    ],
  },
  members: {
    title: "Memberships", source: "Boulevard · Sales summary and membership reports",
    metrics: [
      metric("active", "Active at week end"), metric("started", "Memberships activated"),
      metric("canceled", "Memberships canceled"), metric("paused", "Memberships paused"),
      metric("pastDue", "Memberships past due"), metric("newSales", "New membership sales", "money"),
      metric("recurringSales", "Recurring membership sales", "money"),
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
      metric("sessions", "Sessions"), metric("users", "Active users"), metric("views", "Page views"),
      metric("engagement", "Engagement rate", "rate"), metric("keyEvents", "Tracked key events"),
    ],
  },
  email: {
    title: "Newsletter performance", source: "EmailOctopus · Campaign reports",
    metrics: [
      metric("campaigns", "Campaigns sent"), metric("sent", "Emails sent"),
      metric("openRate", "Unique open rate", "rate"), metric("clickRate", "Unique click rate", "rate"),
      metric("unsubscribed", "Unsubscribes"), metric("bounced", "Bounces"),
    ],
  },
};

const fail = (message) => { throw new ShopError(message); };
const isObject = (value) => value && typeof value === "object" && !Array.isArray(value);
const integer = (value, min = 0, max = 100_000_000) => Number.isSafeInteger(value) && value >= min && value <= max;
const only = (value, keys) => isObject(value) && Object.keys(value).every((key) => keys.includes(key));
const isoDate = (value) => {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
};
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

export function normalizeReport(input, today) {
  if (!only(input, ["week", "source", "values", "channels", "evaluation", "asOf"])) fail("Use the weekly aggregate report fields.");
  const { source, week, values, channels, evaluation, asOf } = input;
  if (!Object.hasOwn(REPORTS, source)) fail("Choose a supported reporting source.");
  if (!isoDate(week) || weekOf(week) !== week || addDays(week, 6) >= today) fail("Use the Monday of a completed reporting week.");
  if (asOf !== undefined && (!isoDate(asOf) || asOf < addDays(week, 6) || asOf > today)) fail("Use a valid report date for this completed week.");
  const numbers = validateValues(values, REPORTS[source].metrics);
  const rowNames = new Set();
  if (channels !== undefined && (source !== "ga" || !Array.isArray(channels) || channels.length > 30 || !channels.every((row) => {
    if (!only(row, ["channel", "sessions", "keyEvents"]) || !channelsAllowed.has(row.channel) ||
        !integer(row.sessions) || (row.keyEvents !== undefined && !integer(row.keyEvents)) || rowNames.has(row.channel)) return false;
    rowNames.add(row.channel);
    return true;
  }))) fail("Use GA4 channel totals only. Remove links and individual records.");
  const scores = evaluation === undefined ? {} : validateValues(evaluation, (legacy[source] || []).map((key) => metric(key, key, "money")));
  if (!Object.keys(numbers).length && !channels?.length && !Object.keys(scores).length) fail("Add at least one verified aggregate.");
  return { week, source, values: numbers, ...(channels !== undefined ? { channels } : {}), ...(asOf ? { asOf } : {}), evaluation: scores };
}

// Updates one source and one week, under the owners record's existing
// concurrent-write protection. A failed run never clears a received value.
export function storeReport(data, input, { at, automatic }) {
  const { week, source, values, channels, evaluation, asOf } = input;
  const reports = (data.reporting ||= {});
  const entry = ((reports[week] ||= {})[source] ||= {});
  const previous = entry.report;
  const covered = Object.keys(values).every((key) => Object.hasOwn(previous?.values || {}, key)) &&
    (channels === undefined || previous?.channels !== undefined);
  if (!automatic || !previous || previous.automatic || !covered) {
    const ownerUpload = automatic && previous && !previous.automatic;
    entry.report = {
      values: ownerUpload ? { ...values, ...previous.values } : { ...previous?.values, ...values },
      ...(channels !== undefined || previous?.channels !== undefined ? { channels: ownerUpload ? previous.channels ?? channels : channels ?? previous?.channels } : {}),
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
