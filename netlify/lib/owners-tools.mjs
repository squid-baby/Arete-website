import { BOOKING_BUTTONS, SERVICES } from "./owners-journey.mjs";
// Every job on the owners page, in one place. Two doors call these tools:
//   functions/owners.mjs      the private page at /owners (owners password)
//   functions/owners-mcp.mjs  the MCP server for Codex and Claude (owners key)
//
// Everything is one small record in private storage: the plan, the weeks and
// the to-dos. It holds totals only, never guest names.
import { randomUUID } from "node:crypto";
import { ShopError } from "./shop-core.mjs";
import { METRICS, METRIC } from "./owners-metrics.mjs";
import { readReport } from "./boulevard-report.mjs";
import { normalizeReport, REPORTS, storeReport } from "./owners-reporting.mjs";
import { activityTags, ACTIVITY_TYPES, cleanActivity } from "./owners-marketing.mjs";
import { addDays, leftOver, localDate, neededPerWeek, openingWeek, periods, toKeep, weekOf } from "./owners-summary.mjs";

const RECORD = "round-up";
export const PEOPLE = ["Jenn", "Nathan", "Both"];
export const NOTES = ["worked", "didNot", "decided"];
const MAX_MONEY = 100_000_000, MAX_COUNT = 100_000;

const empty = () => ({ plan: {}, weeks: {}, todos: [] });
const blankWeek = () => ({ numbers: {}, notes: {} });

function date(value, name) {
  if (typeof value !== "string" || !/^20\d\d-\d\d-\d\d$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`)) || new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value) throw new ShopError(`${name} must be a date such as 2027-01-04.`);
  return value;
}
const monday = (value) => weekOf(date(value, "week"));
function text(value, name, max) {
  if (typeof value !== "string") throw new ShopError(`${name} must be text.`);
  const clean = value.trim();
  if (clean.length > max) throw new ShopError(`${name} is too long. Use ${max} characters or fewer.`);
  return clean;
}
function amount(value, name, { max = MAX_MONEY, min = -max } = {}) {
  if (!Number.isInteger(value) || value < min || value > max) throw new ShopError(`${name} must be a whole number${max === MAX_MONEY ? " of cents" : ""} from ${min} to ${max}.`);
  return value;
}
// undefined: leave as it is. null: clear. Anything else: check, then save.
function put(target, key, value, check) {
  if (value === undefined) return;
  if (value === null) delete target[key]; else target[key] = check(value);
}
function rejectUnknown(input, allowed, what) {
  const extra = Object.keys(input).find((key) => !allowed.includes(key));
  if (extra) throw new ShopError(`Unknown ${what} "${extra}". Use: ${allowed.join(", ")}.`);
}
function object(value, name) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ShopError(`${name} must be an object.`);
  return value;
}

export function ownersTools({ store, now = Date.now, guide = "", previewNotice }) {
  async function read() {
    const entry = await store.getWithMetadata(RECORD, { type: "json", consistency: "strong" });
    return { data: entry?.data || empty(), etag: entry?.etag };
  }
  // Two people can save at the same moment: each save starts again from the
  // newest record, so neither one is lost.
  async function change(update) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const { data, etag } = await read();
      const result = update(data);
      const written = await store.setJSON(RECORD, data, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
      if (written.modified) return result;
    }
    throw new ShopError("Someone else is saving. Please try again in a moment.", 409);
  }
  const stamp = (who) => ({ at: new Date(now()).toISOString(), by: who.name });
  const findTodo = (data, id) => data.todos.find((t) => t.id === id) || (() => { throw new ShopError("That to-do is no longer there.", 404); })();

  function view(data) {
    const today = localDate(now());
    const reporting = data.reporting || {};
    return {
      today, thisWeek: weekOf(today), openingWeek: openingWeek(data.weeks, today), previewNotice,
      plan: data.plan, neededPerWeek: neededPerWeek(data.plan), periods: periods(data.plan, data.weeks, today),
      weeks: Object.entries(data.weeks).sort(([a], [b]) => a.localeCompare(b)).map(([week, w]) => ({ week, ends: addDays(week, 6), ...w, toKeep: toKeep(w.numbers), leftOver: leftOver(w.numbers) })),
      todos: data.todos, metrics: METRICS, people: PEOPLE, reporting, reportSources: REPORTS, servicePages: SERVICES,
      bookingButtons: BOOKING_BUTTONS,
      activities: data.activities || [], activityTypes: ACTIVITY_TYPES,
    };
  }

  const WEEK = { type: "string", description: "Any date in the week, YYYY-MM-DD. Weeks run Monday to Sunday." };
  const tools = [
    { name: "read_me_first", title: "How to use the owners page", readOnly: true, description: "Read this before anything else: what each number means, and the steps for the weekly round-up.",
      inputSchema: { type: "object", properties: {} }, run: async () => ({ guide }) },
    { name: "get_dashboard", title: "Everything on the owners page", readOnly: true, description: "The plan, both 30-day periods, every week's numbers and notes, and all to-dos. Money is in cents. A missing number is not zero: it was not entered.",
      inputSchema: { type: "object", properties: {} }, run: async () => view((await read()).data) },
    { name: "read_boulevard_report", title: "Read a Boulevard Sales Summary", readOnly: true, description: "Finds the week's money in the text of a Boulevard Sales Summary (CSV or copied page). Saves nothing. Show the owner the numbers and warnings, then use save_week_numbers.",
      inputSchema: { type: "object", properties: { text: { type: "string" }, week: WEEK }, required: ["text"] },
      run: async ({ text: report, week }) => readReport(report, week === undefined ? undefined : monday(week)) },
    { name: "import_weekly_report", title: "Import verified weekly totals", description: "Owners only. Saves aggregate totals for one completed week. Omit unknown values. An optional evaluation block fills blank scorecard fields only. Get supported fields and units from get_dashboard.",
      inputSchema: { type: "object", additionalProperties: false, required: ["week", "source", "values"], properties: {
        week: { type: "string", description: "Monday of the completed week, YYYY-MM-DD." },
        source: { type: "string", enum: Object.keys(REPORTS) },
        values: { type: "object", description: "Keys for this source from get_dashboard. Cents for money, basis points for rates." },
        channels: { type: "array", items: { type: "object" }, description: "GA4 channel totals only: channel, sessions, optional keyEvents." },
        journey: { type: "object", description: "Verified service totals and closed website journey counts." },
        traffic: { type: "object", description: "GA4 session aggregates by date and by date plus registered campaign tag." },
        evaluation: { type: "object", description: "Optional verified legacy finance values for sales or finance. Existing values are kept." },
        asOf: { type: "string", description: "Date the source was checked, YYYY-MM-DD." },
      } },
      run: (input) => importReport(input, false) },
    { name: "record_marketing_activity", title: "Record a marketing activity", description: "Log a sent email, Instagram post, promotion or other public activity. Add the campaign tag only if the shared link used it. Never enter guest details.",
      inputSchema: { type: "object", additionalProperties: false, required: ["date", "type", "label"], properties: {
        date: { type: "string", description: "Activity date in Eastern time, YYYY-MM-DD." },
        type: { type: "string", enum: Object.keys(ACTIVITY_TYPES) },
        label: { type: "string", maxLength: 80 },
        tag: { type: "string", maxLength: 60, description: "The actual utm_campaign value from the link that was shared." },
      } },
      run: (input) => {
        const activity = cleanActivity(input, localDate(now()));
        return change((data) => {
          const activities = (data.activities ||= []);
          const duplicate = activities.find((item) => item.date === activity.date && item.type === activity.type &&
            item.label === activity.label && item.tag === activity.tag);
          if (duplicate) return { activity: duplicate };
          if (activities.length >= 1500) throw new ShopError("The marketing activity log is full.");
          if (activity.tag && activities.some((item) => item.tag === activity.tag)) {
            throw new ShopError("This campaign tag is already assigned. Use a distinct tag to measure a separate activity.");
          }
          const saved = { ...activity, id: randomUUID() };
          for (const week of new Set([weekOf(activity.date), weekOf(addDays(activity.date, 2))])) {
            if (activityTags([...activities, saved], week).length > 20) throw new ShopError("This reporting week already has 20 campaign tags.");
          }
          activities.push(saved);
          return { activity: saved };
        });
      } },
    { name: "remove_marketing_activity", title: "Remove a marketing activity", description: "Remove a mistaken entry from the private activity log. The verified GA4 traffic remains.",
      inputSchema: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string" } } },
      run: ({ id }) => change((data) => {
        const activities = data.activities || [];
        const index = activities.findIndex((activity) => activity.id === id);
        if (index < 0) throw new ShopError("That activity is no longer in the log.", 404);
        const [removed] = activities.splice(index, 1);
        return { removed };
      }) },
    { name: "save_week_numbers", title: "Save a week's numbers", description: "Saves the numbers you give for one week and leaves the others as they are. null clears a number. Money is in cents.",
      inputSchema: { type: "object", properties: { week: WEEK, numbers: { type: "object", additionalProperties: false, properties: Object.fromEntries(METRICS.map((m) => [m.key, { type: ["integer", "null"], description: `${m.label}${m.kind === "money" ? ", in cents" : ""}. ${m.hint}`.trim() }])) } }, required: ["week", "numbers"] },
      run: async (input, who) => {
        const week = monday(input.week), numbers = object(input.numbers, "numbers");
        rejectUnknown(numbers, METRICS.map((m) => m.key), "number");
        return change((data) => {
          const w = data.weeks[week] ||= blankWeek();
          for (const [key, value] of Object.entries(numbers)) put(w.numbers, key, value, (v) => amount(v, METRIC[key].label, METRIC[key].kind === "money" ? {} : { min: 0, max: MAX_COUNT }));
          w.saved = stamp(who);
          return { week, numbers: w.numbers, toKeep: toKeep(w.numbers), leftOver: leftOver(w.numbers) };
        });
      } },
    { name: "save_round_up", title: "Save the round-up notes", description: "Saves the meeting notes for one week: worked, didNot, decided. finished: true marks the meeting as held; false opens it again. Only an owner decides that a round-up is finished.",
      inputSchema: { type: "object", properties: { week: WEEK, notes: { type: "object", additionalProperties: false, properties: Object.fromEntries(NOTES.map((n) => [n, { type: "string" }])) }, finished: { type: "boolean" } }, required: ["week"] },
      run: async (input, who) => {
        const week = monday(input.week), notes = object(input.notes || {}, "notes");
        rejectUnknown(notes, NOTES, "note");
        return change((data) => {
          const w = data.weeks[week] ||= blankWeek();
          for (const [key, value] of Object.entries(notes)) w.notes[key] = text(value, "The note", 4000);
          if (input.finished === true) w.finishedAt = stamp(who).at;
          if (input.finished === false) delete w.finishedAt;
          return { week, notes: w.notes, finishedAt: w.finishedAt || null };
        });
      } },
    { name: "add_todos", title: "Add to-dos", description: "Adds one or more to-dos. who: Jenn, Nathan or Both. due is optional.",
      inputSchema: { type: "object", properties: { items: { type: "array", minItems: 1, maxItems: 50, items: { type: "object", properties: { text: { type: "string" }, who: { type: "string", enum: PEOPLE }, due: { type: "string", description: "YYYY-MM-DD" } }, required: ["text"] } } }, required: ["items"] },
      run: async (input, who) => {
        if (!Array.isArray(input.items) || !input.items.length || input.items.length > 50) throw new ShopError("Give from 1 to 50 to-dos.");
        const added = input.items.map((raw) => {
          const item = object(raw, "Each to-do"), words = text(item.text, "The to-do", 300);
          if (!words) throw new ShopError("Write the to-do first.");
          if (item.who !== undefined && !PEOPLE.includes(item.who)) throw new ShopError(`who must be one of: ${PEOPLE.join(", ")}.`);
          return { id: randomUUID(), text: words, who: item.who || "Both", ...(item.due ? { due: date(item.due, "due") } : {}), added: stamp(who) };
        });
        return change((data) => {
          if (data.todos.length + added.length > 1000) throw new ShopError("The list is full. Remove old to-dos first.");
          data.todos.push(...added); return { added };
        });
      } },
    { name: "update_todo", title: "Change or tick a to-do", description: "Changes a to-do's text, person, due date or done tick.",
      inputSchema: { type: "object", properties: { id: { type: "string" }, text: { type: "string" }, who: { type: "string", enum: PEOPLE }, due: { type: ["string", "null"] }, done: { type: "boolean" } }, required: ["id"] },
      run: async (input) => change((data) => {
        const todo = findTodo(data, input.id);
        if (input.text !== undefined) { const words = text(input.text, "The to-do", 300); if (!words) throw new ShopError("Write the to-do first."); todo.text = words; }
        if (input.who !== undefined) { if (!PEOPLE.includes(input.who)) throw new ShopError(`who must be one of: ${PEOPLE.join(", ")}.`); todo.who = input.who; }
        put(todo, "due", input.due, (v) => date(v, "due"));
        if (input.done === true && !todo.doneOn) todo.doneOn = localDate(now());
        if (input.done === false) delete todo.doneOn;
        return { todo };
      }) },
    { name: "remove_todo", title: "Remove a to-do", destructive: true, description: "Removes a to-do that was a mistake. Tick finished to-dos instead, so the round-up counts them.",
      inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
      run: async (input) => change((data) => { const todo = findTodo(data, input.id); data.todos.splice(data.todos.indexOf(todo), 1); return { removed: todo }; }) },
    { name: "save_plan", title: "Save the 60-day plan", description: "Saves the plan: goal (its name), start (first day), target (money left over in the second 30 days, cents), monthlyCosts (cents). Change it only when an owner asks.",
      inputSchema: { type: "object", properties: { goal: { type: "string" }, start: { type: ["string", "null"] }, target: { type: ["integer", "null"] }, monthlyCosts: { type: ["integer", "null"] } } },
      run: async (input) => {
        rejectUnknown(input, ["goal", "start", "target", "monthlyCosts"], "plan setting");
        return change((data) => {
          put(data.plan, "goal", input.goal, (v) => text(v, "The goal name", 60));
          put(data.plan, "start", input.start, (v) => date(v, "start"));
          put(data.plan, "target", input.target, (v) => amount(v, "The target", { min: 0 }));
          put(data.plan, "monthlyCosts", input.monthlyCosts, (v) => amount(v, "Monthly costs", { min: 0 }));
          return { plan: data.plan };
        });
      } },
  ];
  const byName = new Map(tools.map((t) => [t.name, t]));
  async function run(name, input, who) {
    const tool = byName.get(name);
    if (!tool) throw new ShopError(`Unknown tool "${name}". Call read_me_first for the list of tools.`, 404);
    return tool.run(input === undefined ? {} : object(input, "Tool input"), who);
  }
  function importReport(input, automatic) {
    const report = normalizeReport(input, localDate(now()));
    const at = new Date(now()).toISOString();
    return change((data) => storeReport(data, report, { at, automatic }));
  }
  async function recordAttempt(week, source, state) {
    const at = new Date(now()).toISOString();
    await change((data) => {
      const reporting = (data.reporting ||= {});
      const entry = ((reporting[week] ||= {})[source] ||= {});
      if (entry.attempt?.state !== "received") entry.attempt = { state, at };
    });
  }
  return {
    tools, run, importReport, recordAttempt,
    reportStatus: async (week) => (await read()).data.reporting?.[week] || {},
    marketingTags: async (week) => activityTags((await read()).data.activities || [], week),
  };
}
