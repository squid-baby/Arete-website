// The local owners preview stores its figures in memory. Example figures are
// the default. Verified figures can be reviewed from a file outside the site.
import { readFile, realpath } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { ownersTools } from "../netlify/lib/owners-tools.mjs";
import { addDays, localDate, weekOf } from "../netlify/lib/owners-summary.mjs";
import { memoryStore } from "./memory-store.mjs";

export const PREVIEW_OWNERS_PASSWORD = "preview-only";

export function sampleRecord(now = Date.now()) {
  const today = localDate(now), last = addDays(weekOf(today), -7);
  const sample = [[210000, 40000, 26000], [236000, 22000, 29000], [198000, 15000, 24000], [251000, 31000, 30000], [264000, 18000, 33000], [289000, 26000, 35000]];
  const weeks = {};
  const reporting = {};
  sample.forEach(([newMoney, soldAhead, taxTips], i) => {
    const week = addDays(last, (i - sample.length + 1) * 7);
    weeks[week] = {
      numbers: { newMoney, soldAhead, taxTips, redeemed: 30000 + i * 4000, bills: [170000, 182000, 176000, 181000, 169000, 188000][i], ownerMoney: 0, bank: 500000 + i * 12000, paidVisits: 31 + i * 3, firstTimers: 6 + i, offerVisits: i * 2, fullPriceReturns: Math.floor(i / 2), newMembers: i % 2, offerSlots: 4 + i * 2, outreach: 2 + (i % 3) },
      notes: i < 5 ? { worked: "Sample note." } : {}, ...(i < 5 ? { finishedAt: `${addDays(week, 8)}T15:00:00.000Z` } : {}),
    };
    const asOf = addDays(week, 9) < today ? addDays(week, 9) : today;
    const report = (values, extra) => ({ report: { values, asOf, ...extra } });
    const sessions = 600 + i * 20;
    const daily = [0.12, 0.13, 0.19, 0.15, 0.19, 0.12].map((part, index) => ({
      date: addDays(week, index), sessions: Math.floor(sessions * part),
    }));
    daily.push({ date: addDays(week, 6), sessions: sessions - daily.reduce((total, day) => total + day.sessions, 0) });
    reporting[week] = {
      sales: report({ serviceSales: 135000 + i * 7000, retailSales: 23000 + i * 1300, processingFees: 7100 + i * 100 }),
      studio: report({ appointments: 37 + i * 3, canceled: i % 2, prebooked: 11 + i, newClients: 8 + i, returningClients: 18 + i, returningRate: 6490 + i * 110, utilization: 6120 + i * 180, serviceAverage: 4600 }),
      members: report({ active: 15 + i, started: i % 2, canceled: 0, newSales: 7900 * (i % 2), recurringSales: 15000 + i * 500 }),
      ga: report({ users: 420 + i * 15, sessions, views: 1160 + i * 47, engagement: 5600 + i * 170, keyEvents: 5 + i }, {
        automatic: true,
        journey: {
          services: {
            float: { views: 72 + i * 8, clicks: 27 + i, confirmed: 9 + i },
            massage: { views: 44 + i * 3, clicks: 13 + i, confirmed: 7 },
            contrast: { views: 23 + i * 2, clicks: 8 + i, confirmed: 3 },
            sauna: { views: 18 + i * 2, clicks: 5 + i, confirmed: 2 },
            redLight: { views: 16 + i, clicks: 4, confirmed: 1 },
            salt: { views: 20 - i, clicks: 3, confirmed: 1 },
          },
          booking: { clicked: 66 + i * 3, continued: 53 + i * 2, checkout: 36 + i * 2, confirmed: 27 + i },
          bookingButtons: {
            float_60: { clicks: 17 + i, path: { clicked: 14 + i, continued: 11 + i, checkout: 7 + i, confirmed: 4 + i } },
            contrast: { clicks: 11 + i, path: { clicked: 9 + i, continued: 8 + i, checkout: 5 + i, confirmed: 2 + i } },
            sauna_red_light: { clicks: 8 + i, path: { clicked: 7 + i, continued: 5 + i } },
          },
          retail: { bag: 43 + i * 3, clicked: 23 + i, payment: 18 + i },
          retailMobile: { bag: 27 + i * 2, clicked: 13 + i, payment: 11 + i },
        },
        channels: [{ channel: "Organic Search", sessions: 410 + i * 15, keyEvents: 4 + i }, { channel: "Direct", sessions: 190 + i * 5, keyEvents: 1 },
          { channel: "Referral", sessions: 3 + i, keyEvents: 0 }, { channel: "AI Assistants", sessions: 3 + i, keyEvents: 0 }],
        traffic: { daily, sources: {
          ai: [{ source: "chatgpt.com", sessions: 3 + i, engagedSessions: 2 + i }],
          referral: [{ source: "example.org", sessions: 3 + i, engagedSessions: 2 + i }],
        }, ...(week === last ? { campaigns: [
          { date: addDays(week, 2), tag: "winter-email", sessions: 28 },
          { date: addDays(week, 3), tag: "winter-email", sessions: 22 },
          { date: addDays(week, 4), tag: "studio-reel", sessions: 19 },
        ] } : {}) },
      }),
      email: report(i % 2 ? { campaigns: 1, sent: 990, openRate: 3980, clickRate: 285, bounced: 5, unsubscribed: 1 } : { campaigns: 0, sent: 0 }, { automatic: true }),
      instagram: report({ views: 1250 + i * 310, reach: 620 + i * 100, interactions: 118 + i * 8, follows: i * 3, linkTaps: 11 + i * 2 }),
    };
  });
  const todo = (id, text, who, extra) => ({ id, text, who, added: { at: new Date(now).toISOString(), by: "owner" }, ...extra });
  return {
    plan: { goal: "Sample goal", start: addDays(last, -33), target: 50000, monthlyCosts: 800000 }, weeks, reporting,
    activities: [
      { id: "example-email", date: addDays(last, 2), type: "email", label: "Winter newsletter", tag: "winter-email" },
      { id: "example-instagram", date: addDays(last, 4), type: "instagram", label: "A look inside the studio", tag: "studio-reel" },
    ],
    todos: [
      todo("a", "Open six quiet times for the test offer", "Jenn", { due: addDays(today, 2) }),
      todo("b", "Check the insurance bill", "Nathan", { due: addDays(today, -1) }),
      todo("c", "Put the offer card next to the register", "Both", {}),
      todo("d", "Post the test offer", "Jenn", { doneOn: addDays(last, 2) }),
      todo("e", "List the bills due next month", "Nathan", { doneOn: addDays(last, 4) }),
    ],
  };
}

export async function previewOwners({ root, origin }) {
  const env = { SHOP_ORIGIN: origin, OWNERS_PASSWORD: PREVIEW_OWNERS_PASSWORD, SHOP_ADMIN_KEY: "preview-admin-key-".padEnd(40, "x"), OWNERS_AGENT_KEY: "preview-owners-key-".padEnd(40, "x") };
  const guide = await readFile(resolve(root, "docs/OWNERS-GUIDE.md"), "utf8");
  const privatePath = process.env.OWNERS_PREVIEW_REPORT_FILE;
  if (!privatePath) {
    const owners = ownersTools({ store: memoryStore({ "round-up": sampleRecord() }), guide, previewNotice: "Private preview with example data." });
    return { env, owners };
  }
  const path = await realpath(privatePath);
  if (path.startsWith(await realpath(root) + sep)) throw new Error("Keep verified weekly reports outside the website folder.");
  const fixture = JSON.parse(await readFile(path, "utf8"));
  const { reports, activities = [], record } = Array.isArray(fixture) ? { reports: fixture } : fixture;
  const owners = ownersTools({
    store: memoryStore(record ? { "round-up": record } : {}), guide,
    previewNotice: "Private preview with verified December figures.",
  });
  for (const report of reports) await owners.importReport(report, false);
  for (const activity of activities) await owners.run("record_marketing_activity", activity, { name: "owner" });
  return { env, owners };
}
