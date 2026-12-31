// Marketing notes and GA4 totals are private aggregates in the owners record.
import { ShopError } from "./shop-core.mjs";
import { cleanSources } from "./owners-acquisition.mjs";
import { addDays } from "./owners-summary.mjs";

export const ACTIVITY_TYPES = { email: "Email", instagram: "Instagram", promotion: "Promotion", other: "Other" };
export const activityTag = (value) => typeof value === "string" && /^[a-z0-9][a-z0-9_-]{0,59}$/.test(value);
export const validReportDate = (value) => {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
};

export function cleanActivity(input, today) {
  if (!input || typeof input !== "object" || Object.keys(input).some((key) => !["date", "type", "label", "tag"].includes(key))) {
    throw new ShopError("Give the date, type and name of the marketing activity.");
  }
  const { date, type, tag } = input;
  const label = typeof input.label === "string" ? input.label.trim() : "";
  if (!validReportDate(date) || date > today) throw new ShopError("Choose the day the activity went out.");
  if (!Object.hasOwn(ACTIVITY_TYPES, type)) throw new ShopError("Choose an activity type.");
  if (!label || label.length > 80 || /[@\r\n]|https?:|www\./i.test(label)) throw new ShopError("Use a short campaign name without email addresses or links.");
  if (tag !== undefined && !activityTag(tag)) throw new ShopError("Use lowercase letters, numbers, dashes and underscores in the campaign tag.");
  return { date, type, label, ...(tag ? { tag } : {}) };
}

export function activityTags(activities, week) {
  const first = addDays(week, -2), last = addDays(week, 6);
  return [...new Set(activities.filter((item) => item.tag && item.date >= first && item.date <= last).map((item) => item.tag))].sort();
}

function cleanRows(rows, week, campaigns) {
  const unique = new Set();
  const last = addDays(week, 6);
  const keys = campaigns ? ["date", "tag", "sessions"] : ["date", "sessions"];
  if (!Array.isArray(rows) || rows.length > (campaigns ? 140 : 7)) throw new ShopError("Use aggregate GA4 rows for the selected week.");
  return rows.map((row) => {
    if (!row || typeof row !== "object" || Object.keys(row).some((key) => !keys.includes(key)) ||
        !validReportDate(row.date) || row.date < week || row.date > last ||
        (campaigns && !activityTag(row.tag)) || !Number.isSafeInteger(row.sessions) || row.sessions < 0 || row.sessions > 100_000_000) {
      throw new ShopError("Use GA4 dates, campaign tags and verified session counts.");
    }
    const key = campaigns ? row.date + ":" + row.tag : row.date;
    if (unique.has(key)) throw new ShopError("Use only one total for each date and campaign tag.");
    unique.add(key);
    return { date: row.date, sessions: row.sessions, ...(campaigns ? { tag: row.tag } : {}) };
  });
}

export function cleanTraffic(traffic, week) {
  if (!traffic || typeof traffic !== "object" || Array.isArray(traffic) ||
      Object.keys(traffic).some((key) => !["daily", "campaigns", "queriedTags", "sources"].includes(key))) {
    throw new ShopError("Use the daily and campaign totals from GA4.");
  }
  const { daily, campaigns, queriedTags, sources } = traffic;
  if (queriedTags !== undefined && (!Array.isArray(queriedTags) || queriedTags.length > 20 || !queriedTags.every(activityTag))) {
    throw new ShopError("Use the campaign tags checked by GA4.");
  }
  return {
    ...(sources !== undefined ? { sources: cleanSources(sources) } : {}),
    ...(daily !== undefined ? { daily: cleanRows(daily, week, false) } : {}),
    ...(campaigns !== undefined ? { campaigns: cleanRows(campaigns, week, true) } : {}),
    ...(queriedTags !== undefined ? { queriedTags: [...new Set(queriedTags)] } : {}),
  };
}
