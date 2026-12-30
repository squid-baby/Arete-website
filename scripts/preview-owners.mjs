// The owners page for the local preview, with made-up numbers in memory. This
// repository is public: these are not Areté's numbers.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { ownersTools } from "../netlify/lib/owners-tools.mjs";
import { addDays, localDate, weekOf } from "../netlify/lib/owners-summary.mjs";
import { memoryStore } from "./memory-store.mjs";

export const PREVIEW_OWNERS_PASSWORD = "preview-only";

export function sampleRecord(now = Date.now()) {
  const today = localDate(now), last = addDays(weekOf(today), -7);
  const sample = [[210000, 40000, 26000], [236000, 22000, 29000], [198000, 15000, 24000], [251000, 31000, 30000], [264000, 18000, 33000], [289000, 26000, 35000]];
  const weeks = {};
  sample.forEach(([newMoney, soldAhead, taxTips], i) => {
    const week = addDays(last, (i - sample.length + 1) * 7);
    weeks[week] = {
      numbers: { newMoney, soldAhead, taxTips, redeemed: 30000 + i * 4000, bills: [170000, 182000, 176000, 181000, 169000, 188000][i], ownerMoney: 0, bank: 500000 + i * 12000, paidVisits: 31 + i * 3, firstTimers: 6 + i, offerVisits: i * 2, fullPriceReturns: Math.floor(i / 2), newMembers: i % 2, offerSlots: 4 + i * 2, outreach: 2 + (i % 3) },
      notes: i < 5 ? { worked: "Sample note." } : {}, ...(i < 5 ? { finishedAt: `${addDays(week, 8)}T15:00:00.000Z` } : {}),
    };
  });
  const todo = (id, text, who, extra) => ({ id, text, who, added: { at: new Date(now).toISOString(), by: "owner" }, ...extra });
  return {
    plan: { goal: "Sample goal", start: addDays(last, -33), target: 50000, monthlyCosts: 800000 }, weeks,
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
  return { env, owners: ownersTools({ store: memoryStore({ "round-up": sampleRecord() }), guide }) };
}
