// Only aggregate counts and public hostnames belong in the owners report.
import { ShopError } from "./shop-core.mjs";

const domains = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
const unknown = "Source unavailable";
const remainder = "Other sources";
const groups = { Referral: "referral", "AI Assistant": "ai", "AI Assistants": "ai" };
const counts = ["sessions", "engagedSessions"];
const maxSources = 20;
const count = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000;
const hostname = (value) => typeof value === "string" && value.length <= 120 && domains.test(value);
const safeSource = (value) => hostname(value) || value === unknown || value === remainder;
const invalid = () => { throw new ShopError("Use verified visit counts and public referring domains only."); };

export function cleanSources(value) {
  if (!value || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).some((key) => !["referral", "ai"].includes(key))) invalid();
  return Object.fromEntries(Object.entries(value).map(([group, rows]) => {
    const seen = new Set();
    if (!Array.isArray(rows) || rows.length > maxSources) invalid();
    for (const row of rows) {
      if (!row || Object.keys(row).some((key) => !["source", ...counts].includes(key)) ||
          !safeSource(row.source) || seen.has(row.source) || !count(row.sessions) ||
          !count(row.engagedSessions) || row.engagedSessions > row.sessions) invalid();
      seen.add(row.source);
    }
    return [group, rows.map((row) => ({ ...row }))];
  }));
}

export async function collectSources({ run, hostFilter, metricRows }) {
  const channel = "sessionDefaultChannelGroup";
  const response = await run(counts, {
    dimensions: [channel, "sessionSource"], limit: 120,
    dimensionFilter: { andGroup: { expressions: [
      hostFilter, { filter: { fieldName: channel, inListFilter: { values: Object.keys(groups), caseSensitive: true } } },
    ] } },
  });
  const grouped = { referral: new Map(), ai: new Map() };
  for (const row of metricRows(response, counts)) {
    const [label, original] = row.dimensionValues.map(({ value }) => value);
    const group = Object.hasOwn(groups, label) ? grouped[groups[label]] : undefined;
    const [sessions, engagedSessions] = row.metricValues.map(({ value }) => /^\d+$/.test(value) ? Number(value) : NaN);
    if (!group || !count(sessions) || !count(engagedSessions) || engagedSessions > sessions) invalid();
    const name = original?.trim().toLowerCase();
    const source = hostname(name) ? name : unknown;
    const total = group.get(source) || { source, sessions: 0, engagedSessions: 0 };
    total.sessions += sessions;
    total.engagedSessions += engagedSessions;
    group.set(source, total);
  }
  return cleanSources(Object.fromEntries(Object.entries(grouped).map(([channel, entries]) => {
    const rows = [...entries.values()].sort((a, b) => b.sessions - a.sessions || a.source.localeCompare(b.source));
    if (rows.length <= maxSources) return [channel, rows];
    const tail = { source: remainder, sessions: 0, engagedSessions: 0 };
    for (const row of rows.splice(maxSources - 1)) {
      tail.sessions += row.sessions;
      tail.engagedSessions += row.engagedSessions;
    }
    return [channel, [...rows, tail]];
  })));
}
