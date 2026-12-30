// Owners page: the report reader, the sums, the tools and the two doors.
// All amounts here are made up.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cents, readReport } from "../netlify/lib/boulevard-report.mjs";
import { leftOver, localDate, neededPerWeek, openingWeek, periods, toKeep, weekOf } from "../netlify/lib/owners-summary.mjs";
import { ownersTools } from "../netlify/lib/owners-tools.mjs";
import { handleOwnersPage, handleOwnersMcp } from "../netlify/lib/owners-doors.mjs";
import { handleAdminRequest } from "../netlify/lib/shop-admin-http.mjs";
import { sampleRecord } from "../scripts/preview-owners.mjs";
import { memoryStore } from "../scripts/memory-store.mjs";

const WEEK = "2027-01-04";
const CSV = `Sales Category,Quantity,Net Sales
Gift Cards,2,"$1,200.00"
Account Credit,1,$50.00
Services,20,"$2,000.00"
Membership Plans,3,$300.00
Packages,1,$400.00
Services Redeemed with Vouchers,4,$0.00
Products,5,$150.00
Tax,,$12.50
Tips,,$310.00

Payment Method,Count,Amount
Card,25,"$3,900.50"
Cash,3,$120.00
Voucher,4,$240.00
Account Credit,1,$30.00
Gift Card,2,$200.00
Other,1,$10.00

Payment Processing,Count,Amount
Card,25,"$3,900.50"
Card Fees,25,-$110.00
`;
const EXPECTED = { soldAhead: 165000, taxTips: 32250, newMoney: 403050, redeemed: 47000 };

test("a Sales Summary CSV gives the four money numbers and keeps the two kinds of gift card apart", () => {
  const { numbers, warnings } = readReport(CSV, WEEK);
  assert.deepEqual(numbers, EXPECTED);
  assert.deepEqual(warnings, []);
});
test("the same report copied from the screen gives the same numbers", () => {
  const tabs = CSV.split("\n").map((l) => l.replace(/"([^"]*)"/g, (_, x) => x.replace(",", "§")).replaceAll(",", "\t").replaceAll("§", ",")).join("\n");
  assert.deepEqual(readReport(tabs).numbers, EXPECTED);
  const spaced = tabs.split("\n").map((l) => l.split("\t").filter((_, i) => i !== 1).join(" ")).join("\n");
  assert.deepEqual(readReport(spaced).numbers, EXPECTED);
  const twoLines = tabs.split("\n").map((l) => l.split("\t").filter((_, i) => i !== 1).join("\n")).join("\n");
  assert.deepEqual(readReport(twoLines).numbers, EXPECTED);
});
test("the processing rows are not counted twice when the headings are missing", () => {
  const bare = CSV.split("\n").filter((l) => !/^(Sales Category|Payment)/.test(l)).join("\n");
  assert.equal(readReport(bare).numbers.newMoney, EXPECTED.newMoney);
});
test("the report reader warns instead of guessing", () => {
  const payments = readReport("Payment Method,Amount\nCard,$10.00\n");
  assert.equal(payments.numbers.newMoney, 1000);
  assert.equal("soldAhead" in payments.numbers, false);
  assert.match(payments.warnings.join(" "), /Sales Category part is missing/);
  assert.match(readReport("Account Credit,$5.00\nCash,$1.00\n").warnings.join(" "), /account credit.*not counted/);
  assert.match(readReport(`From 01/11/2027 to 01/17/2027\n${CSV}`, WEEK).warnings.join(" "), /not all inside this week/);
  assert.deepEqual(readReport(`From 01/04/2027 to 01/10/2027\n${CSV}`, WEEK).warnings, []);
  assert.throws(() => readReport("Client,Email\nSomeone,a@example.com"), /No Boulevard Sales Summary lines/);
  assert.throws(() => readReport(""), /Paste the report/);
});
test("amounts are read with signs, brackets and commas", () => {
  assert.deepEqual(["$1,234.50", "-$5.00", "($5.00)", "$-5", "0", "abc", ""].map(cents), [123450, -500, -500, -500, 0, null, null]);
});

const full = { newMoney: 100000, taxTips: 10000, soldAhead: 20000, bills: 50000 };
test("left over leaves out tax, tips and visits still owed, and never guesses", () => {
  assert.equal(toKeep(full), 70000);
  assert.equal(leftOver(full), 20000);
  assert.equal(leftOver({ ...full, bills: undefined }), null);
  assert.equal(toKeep({ newMoney: 100000 }), null);
  assert.equal(neededPerWeek({ monthlyCosts: 290000, target: 10000 }), 70000);
  assert.equal(neededPerWeek({}), null);
});
test("weeks are shared between the 30-day periods by their days", () => {
  const weeks = Object.fromEntries(["2027-01-04", "2027-01-11", "2027-01-18", "2027-01-25", "2027-02-01", "2027-02-08", "2027-02-15", "2027-02-22", "2027-03-01"].map((w) => [w, { numbers: { ...full, ownerMoney: 7000 } }]));
  const plan = { start: "2027-01-04", target: 80000 };
  const [first, second] = periods(plan, weeks, "2027-03-10");
  assert.deepEqual([first.start, first.end, second.start, second.end], ["2027-01-04", "2027-02-02", "2027-02-03", "2027-03-04"]);
  assert.equal(first.daysCounted, 30);
  assert.equal(first.left, Math.round(20000 * 30 / 7));
  assert.equal(second.reached, true);
  assert.equal(first.reached, null); // the target is for the second period
  assert.equal(periods(plan, weeks, "2027-01-08")[0].daysCounted, 0); // the week is not over
  assert.equal(second.ownerMoney, 30000);
  delete weeks["2027-02-15"].numbers.bills;
  const gap = periods(plan, weeks, "2027-03-10")[1];
  assert.deepEqual([gap.state, gap.reached, gap.daysCounted], ["missing", null, 23]);
  assert.equal(periods(plan, {}, "2027-01-05")[1].state, "ahead");
  assert.deepEqual(periods({}, weeks, "2027-03-10"), []);
});
test("weeks start on Monday and days follow Eastern time", () => {
  assert.equal(weekOf("2027-01-10"), "2027-01-04");
  assert.equal(weekOf("2027-01-04"), "2027-01-04");
  assert.equal(localDate(Date.parse("2027-01-04T03:00:00Z")), "2027-01-03");
  assert.equal(openingWeek({}, "2027-01-13"), "2027-01-04");
  assert.equal(openingWeek({ "2026-12-28": { numbers: { bills: 1 } }, "2027-01-04": { numbers: { bills: 1 }, finishedAt: "x" } }, "2027-01-13"), "2026-12-28");
});

const owner = { role: "owner", name: "owner" };
const NOW = Date.parse("2027-01-13T17:00:00Z");
const tools = (store = memoryStore()) => ({ store, ...ownersTools({ store, now: () => NOW, guide: "Guide" }) });

test("saving some numbers leaves the others, and null clears one", async () => {
  const t = tools();
  await t.run("save_week_numbers", { week: "2027-01-06", numbers: full }, owner);
  const saved = await t.run("save_week_numbers", { week: WEEK, numbers: { bills: null, paidVisits: 9 } }, owner);
  assert.deepEqual(saved.numbers, { newMoney: 100000, taxTips: 10000, soldAhead: 20000, paidVisits: 9 });
  assert.equal(saved.leftOver, null);
  const dashboard = await t.run("get_dashboard", {}, owner);
  assert.equal(dashboard.weeks[0].week, WEEK);
  assert.equal(dashboard.weeks[0].saved.by, "owner");
});
test("wrong input is refused in plain words and saves nothing", async () => {
  const t = tools(), bad = (name, input, pattern) => assert.rejects(t.run(name, input, owner), pattern);
  await bad("save_week_numbers", { week: "2027-02-30", numbers: {} }, /must be a date/);
  await bad("save_week_numbers", { week: WEEK, numbers: { profit: 1 } }, /Unknown number "profit"/);
  await bad("save_week_numbers", { week: WEEK, numbers: { bills: 1.5 } }, /whole number of cents/);
  await bad("save_week_numbers", { week: WEEK, numbers: { paidVisits: -1 } }, /from 0/);
  await bad("add_todos", { items: [{ text: " " }] }, /Write the to-do/);
  await bad("add_todos", { items: [{ text: "x", who: "Bob" }] }, /who must be/);
  await bad("update_todo", { id: "nope", done: true }, /no longer there/);
  await bad("save_plan", { secret: 1 }, /Unknown plan setting/);
  await bad("nothing", {}, /Unknown tool/);
  assert.equal(t.store.read("round-up"), null);
});
test("to-dos can be added, ticked, opened again and removed", async () => {
  const t = tools();
  const { added } = await t.run("add_todos", { items: [{ text: "One", who: "Jenn", due: "2027-01-20" }, { text: "Two" }] }, owner);
  assert.equal(added[1].who, "Both");
  assert.equal((await t.run("update_todo", { id: added[0].id, done: true }, owner)).todo.doneOn, "2027-01-13");
  assert.equal("doneOn" in (await t.run("update_todo", { id: added[0].id, done: false }, owner)).todo, false);
  await t.run("remove_todo", { id: added[0].id }, owner);
  assert.deepEqual((await t.run("get_dashboard", {}, owner)).todos.map((x) => x.text), ["Two"]);
});
test("two saves at the same moment are both kept", async () => {
  const t = tools();
  await Promise.all([t.run("save_week_numbers", { week: WEEK, numbers: { bills: 1 } }, owner), t.run("add_todos", { items: [{ text: "Mine" }] }, owner), t.run("save_round_up", { week: WEEK, notes: { decided: "Yes" }, finished: true }, owner)]);
  const { weeks, todos } = await t.run("get_dashboard", {}, owner);
  assert.deepEqual([weeks[0].numbers.bills, weeks[0].notes.decided, todos.length], [1, "Yes", 1]);
  assert.ok(weeks[0].finishedAt);
});

const env = { SHOP_ORIGIN: "https://floatarete.com", SHOP_STAFF_PASSWORD: "staff-password", OWNERS_PASSWORD: "owners-password", SHOP_ADMIN_KEY: "k".repeat(40), SHOP_AGENT_KEY: "a".repeat(40), OWNERS_AGENT_KEY: "o".repeat(40) };
const post = (door, { url = "", body, cookie, origin = env.SHOP_ORIGIN, use = env } = {}) => {
  const page = door === "owners";
  const request = new Request(`https://floatarete.com/.netlify/functions/${door}${url}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: origin, ...(cookie ? { Cookie: cookie } : {}) }, body: JSON.stringify(body) });
  return page ? handleOwnersPage(request, { owners: tools(), env: use }) : handleAdminRequest(request, { admin: { run: async () => ({}) }, env: use });
};
test("only the owners password opens the page, and staff sessions do not", async () => {
  assert.equal((await post("owners", { url: "?action=login", body: { password: "staff-password" } })).status, 401);
  assert.equal((await post("owners", { url: "?action=login", body: { password: "owners-password" }, use: { ...env, OWNERS_PASSWORD: "" } })).status, 503);
  assert.equal((await post("owners", { body: { tool: "get_dashboard" } })).status, 401);
  const session = (await post("owners", { url: "?action=login", body: { password: "owners-password" } })).headers.get("set-cookie");
  assert.match(session, /^arete_owners=.*Path=\/\.netlify\/functions\/owners; HttpOnly; SameSite=Strict/);
  const cookie = session.split(";")[0];
  assert.equal((await post("owners", { body: { tool: "get_dashboard" }, cookie })).status, 200);
  assert.equal((await post("owners", { body: { tool: "get_dashboard" }, cookie, origin: "https://evil.example" })).status, 403);
  // A session for one page, renamed, is not a session for the other.
  const staff = (await post("shop-admin", { url: "?action=login", body: { password: "staff-password" } })).headers.get("set-cookie").split(";")[0];
  assert.equal((await post("owners", { body: { tool: "get_dashboard" }, cookie: staff.replace("arete_staff", "arete_owners") })).status, 401);
  assert.equal((await post("shop-admin", { body: { tool: "dashboard" }, cookie: cookie.replace("arete_owners", "arete_staff") })).status, 401);
});
test("the agent door needs the owners key, not the shop key", async () => {
  const ask = (key, method, params) => handleOwnersMcp(new Request("https://floatarete.com/.netlify/functions/owners-mcp", { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), { owners: tools(), env });
  assert.equal((await ask(env.SHOP_AGENT_KEY, "tools/list")).status, 401);
  const list = await (await ask(env.OWNERS_AGENT_KEY, "tools/list")).json();
  assert.ok(list.result.tools.some((t) => t.name === "read_boulevard_report"));
  const start = await (await ask(env.OWNERS_AGENT_KEY, "initialize", {})).json();
  assert.equal(start.result.serverInfo.name, "arete-owners");
  const guide = await (await ask(env.OWNERS_AGENT_KEY, "tools/call", { name: "read_me_first" })).json();
  assert.equal(guide.result.structuredContent.guide, "Guide");
});
test("the page is hidden from search engines and keeps nothing in the browser", () => {
  assert.match(readFileSync("owners.html", "utf8"), /noindex,nofollow/);
  assert.match(readFileSync("netlify.toml", "utf8"), /for = "\/owners\*"\s+\[headers\.values\]\s+X-Robots-Tag = "noindex, nofollow"/);
  assert.match(readFileSync("netlify.toml", "utf8"), /included_files = .*docs\/OWNERS-GUIDE\.md/);
  assert.match(readFileSync("_redirects", "utf8"), /^\/owners\s+\/owners\.html\s+200$/m);
  assert.doesNotMatch(readFileSync("owners.js", "utf8"), /localStorage|sessionStorage|document\.cookie/);
  assert.doesNotMatch(readFileSync("sitemap.xml", "utf8"), /owners/);
});
test("the preview's sample record has the shape the tools save", async () => {
  const t = tools(memoryStore({ "round-up": sampleRecord(NOW) }));
  const view = await t.run("get_dashboard", {}, owner);
  assert.equal(view.weeks.length, 6);
  assert.ok(view.weeks.every((w) => w.leftOver !== null));
});
