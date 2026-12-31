// Owners page (owners.html): the weekly round-up.
//
// One page, in the order of the meeting: where we stand, what we did and what
// came of it, to-dos, and what we decided. It talks only to
// /.netlify/functions/owners, and every change is one of the tools in
// netlify/lib/owners-tools.mjs (Codex and Claude use the same tools).
// Nothing private is kept in the browser. Sums come from the server.
//
// To-dos save at once. Notes save when you leave the field. Numbers and the
// plan save with their Save button, after you check them.
(() => {
  const API = "/.netlify/functions/owners";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const whole = (d) => (d < 0 ? "−$" : "$") + Math.abs(Math.round(d)).toLocaleString("en-US");
  const money = (c) => whole(c / 100);
  const day = (date, options = { month: "short", day: "numeric" }) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...options });
  const addDays = (date, n) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
  const S = { data: null, week: null, sheet: null, found: null, showDone: false, unsaved: false };

  // ---------- Server ----------
  async function call(tool, input = {}) {
    const response = await fetch(API, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool, input }) }).catch(() => { throw new Error("No connection. Nothing was saved. Please try again."); });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) { signInPage(); throw new Error("Please sign in again."); }
    if (!response.ok) throw new Error(body.error || "Something went wrong. Please try again.");
    return body.result;
  }
  async function load() { S.data = await call("get_dashboard"); S.week ||= S.data.openingWeek; }
  // Runs one change, reloads, and says what happened.
  async function save(tool, input, done, action) {
    try { const result = await call(tool, input); await load(); render(); if (done) toast(done, action?.(result)); return result; }
    catch (error) { toast(error.message); return null; }
  }
  function toast(text, action) {
    const el = $("#toast");
    el.innerHTML = `<span>${esc(text)}</span>${action ? '<button class="lnk" id="toastact">Undo</button>' : ""}`;
    el.hidden = false; toast.action = action;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { el.hidden = true; }, action ? 7000 : 4000);
  }

  // ---------- Page ----------
  const blank = (week) => ({ week, ends: addDays(week, 6), numbers: {}, notes: {}, toKeep: null, leftOver: null });
  const weekData = (week) => S.data.weeks.find((w) => w.week === week) || blank(week);
  const show = (metric, value) => value === undefined || value === null ? "–" : metric.kind === "money" ? money(value) : value.toLocaleString("en-US");
  const doneIn = (week) => S.data.todos.filter((t) => t.doneOn >= week && t.doneOn <= addDays(week, 6));

  function signInPage() {
    S.data = null; S.sheet = null;
    $("#app").innerHTML = `<form class="login" id="login"><h1>Weekly round-up</h1><p class="note">For Areté’s owners only. You stay signed in for 12 hours on this device.</p><div class="f"><label for="pw">Owners password</label><input class="in" id="pw" type="password" autocomplete="current-password" required></div><p class="err" id="loginerr" role="alert"></p><button class="btn">Sign in</button></form>`;
  }
  function render() {
    const w = weekData(S.week), later = S.week < S.data.thisWeek;
    const has = Object.keys(w.numbers).length > 0;
    $("#app").innerHTML = `<header class="top"><div class="bar"><span class="brand">Areté owners</span><button class="lnk" id="openplan" style="margin-left:auto">The plan</button><button class="lnk signout" id="signout">Sign out</button></div></header>
    <main class="round">
      ${S.data.previewNotice ? `<p class="flag">${esc(S.data.previewNotice)}</p>` : ""}
      <div class="weekbar"><div><span class="week-kicker">Owners dashboard</span><h1>${day(w.week)} – ${day(w.ends)}</h1><p>${w.finishedAt ? `Round-up finished ${new Date(w.finishedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : S.week === S.data.thisWeek ? "This week is not over yet" : has ? "Ready for the round-up" : "No numbers yet"}</p></div>
      <div class="arrows"><button class="pill" id="prev" aria-label="Week before">←</button><button class="pill" id="next" aria-label="Week after" ${later ? "" : "disabled"}>→</button><button class="btn ${has ? "ghost" : ""}" id="opennumbers">${has ? "Change the numbers" : "Add the numbers"}</button></div></div>
      <nav class="report-nav" aria-label="Dashboard sections"><a href="#website-journey">Website &amp; bookings</a><a href="#booking-buttons">Booking buttons</a><a href="#checkout-history">Checkout history</a><a href="#weekly-reports">Business reports</a><a href="#traffic-sources">Traffic sources</a><a href="#marketing-activity">Marketing</a><a href="#evaluation">60-day plan</a><a href="#weekly-actions">To-dos</a></nav>
      ${window.renderOwnersJourney({ data: S.data, week: S.week, day, addDays, esc })}
      ${window.renderOwnersReports({ data: S.data, week: S.week, day, addDays, esc })}
      <div id="evaluation" class="dashboard-evaluation">${stand()}${moneyChart()}${inputsOutputs(w)}</div>
      ${todoList()}${roundUp(w)}
    </main>${sheet(w)}`;
    placeChart();
  }

  // Where we stand: the 30-day period that decides, then the other one.
  function verdict(p) {
    const target = S.data.plan.target;
    if (p.state === "ahead") return ["", `Starts ${day(p.start)}`];
    if (p.state === "done") return p.reached === null ? ["", "All 30 days counted"] : p.reached ? ["good", `Reached the ${money(target)} target`] : ["low", `${money(target - p.left)} below the ${money(target)} target`];
    return ["", `${Math.round(p.daysCounted)} of 30 days have complete numbers`];
  }
  function stand() {
    const { plan, periods } = S.data;
    if (!periods.length) return `<section class="panel lead"><div><h2>Start with the plan</h2><p class="cap">Enter the first day, the target and the monthly costs. Then this page can show how the 60 days are going.</p></div><button class="btn" id="openplan2">Enter the plan</button></section>`;
    const [first, second] = periods;
    const dayNow = Math.floor((Date.parse(S.data.today) - Date.parse(plan.start)) / 86400000) + 1;
    const when = dayNow < 1 ? `Starts ${day(plan.start)}` : dayNow > 60 ? "The 60 days are over" : `Day ${dayNow} of 60`;
    const card = (p, name, cls) => { const [tone, words] = verdict(p); return `<div class="panel"><p class="cap">${name}, ${day(p.start)} – ${day(p.end)}</p><div class="${cls}">${p.left === null ? "–" : money(p.left)}</div><div class="meter" role="img" aria-label="${Math.round(p.daysCounted)} of 30 days counted"><i style="width:${p.daysCounted / p.days * 100}%"></i></div><p class="verdict ${tone}">${words}</p></div>`; };
    const helped = first.ownerMoney + second.ownerMoney;
    return `<section aria-label="Where we stand"><div class="lead"><h2>${esc(plan.goal || "Where we stand")}</h2><p class="cap">${when}${plan.target === undefined ? "" : ` · Target: ${money(plan.target)} left over in the second 30 days`}</p></div>
    <div class="stand">${card(second, "Left over, second 30 days", "big")}${card(first, "Left over, first 30 days", "mid")}</div>
    ${helped ? `<p class="flag">The owners added ${money(helped)} during these 60 days. It is not counted as money the studio made.</p>` : ""}</section>`;
  }

  function moneyChart() {
    if (!S.data.weeks.some((w) => w.toKeep !== null)) return "";
    const rows = S.data.weeks.slice(-12).reverse();
    return `<section aria-label="Money to keep each week"><div><h2>Money to keep each week</h2><p class="cap">New money in, without sales tax, tips, gift cards and packages. Choose a bar to open its week.</p></div>
    <div class="panel"><div class="chart" id="chart"></div></div>
    <details><summary>Show as a table</summary><div class="scroll"><table class="weeks"><thead><tr><th>Week of</th><th>New money</th><th>To keep</th><th>Bills</th><th>Left over</th></tr></thead><tbody>${rows.map((w) => `<tr><th scope="row">${day(w.week)}</th>${[w.numbers.newMoney, w.toKeep, w.numbers.bills, w.leftOver].map((v) => `<td>${v === undefined || v === null ? "–" : money(v)}</td>`).join("")}</tr>`).join("")}</tbody></table></div></details></section>`;
  }
  function placeChart() {
    const el = $("#chart"); if (!el) return;
    // The last 12 weeks up to the newest one, with gaps shown as gaps.
    const known = S.data.weeks.filter((w) => w.toKeep !== null).map((w) => w.week);
    let last = known.at(-1); if (S.week > last) last = S.week;
    let first = addDays(last, -77); if (S.week < first) { first = S.week; last = addDays(first, 77); }
    if (known[0] > first && S.week >= known[0]) first = known[0];
    if ((Date.parse(last) - Date.parse(first)) / 604800000 < 5) first = addDays(last, -35);
    const weeks = [];
    for (let w = first; w <= last; w = addDays(w, 7)) { const v = weekData(w).toKeep; weeks.push({ week: w, label: day(w), toKeep: v === null ? null : v / 100 }); }
    const need = S.data.neededPerWeek;
    el.innerHTML = window.ownersChart.draw({ weeks, needed: need === null ? null : need / 100, selected: S.week, width: Math.max(300, el.clientWidth), dollars: whole });
  }
  function tip(g) {
    $(".tip")?.remove(); if (!g) return;
    const w = weekData(g.dataset.week), el = document.createElement("div");
    el.className = "tip";
    el.innerHTML = `Week of ${day(w.week)}<br>${w.toKeep === null ? "Not entered" : `${money(w.toKeep)} to keep`}${w.leftOver === null ? "" : `<br>${money(w.leftOver)} left over after bills`}`;
    const box = $("#chart"); box.append(el);
    const half = el.offsetWidth / 2, x = Number(g.dataset.x) * box.clientWidth;
    el.style.left = Math.min(Math.max(x, half), box.clientWidth - half) + "px"; el.style.top = "14px";
  }

  // What we did (inputs) beside what came of it (outputs), each against the
  // week before. No good or bad colors: some changes are neither.
  function line(name, now, before, format, cls = "") {
    const known = now !== undefined && now !== null, was = before !== undefined && before !== null;
    return `<li class="${cls}"><span>${name}</span><b>${known ? format(now) : "–"}</b><span class="was">${was ? `was ${format(before)}` : ""}</span></li>`;
  }
  function inputsOutputs(w) {
    const old = weekData(addDays(S.week, -7));
    const rows = (group) => S.data.metrics.filter((m) => m.group === group).map((m) => line(esc(m.label), w.numbers[m.key], old.numbers[m.key], (v) => show(m, v))).join("");
    const done = doneIn(S.week), count = (n) => String(n);
    return `<section aria-label="Inputs and outputs"><div><h2>Inputs and outputs</h2><p class="cap">Each number is next to the week before.</p></div>
    <div class="io"><div class="stack"><div class="panel"><h3>Inputs: what we did</h3><ul class="list">${line("To-dos finished", done.length, doneIn(old.week).length, count)}${rows("actions")}</ul>${done.length ? `<details><summary>See the finished to-dos</summary>${done.map((t) => `<p>${esc(t.text)} · ${esc(t.who)}</p>`).join("")}</details>` : ""}</div>
    <div class="panel"><h3>Outputs: guests</h3><ul class="list">${rows("guests")}</ul></div></div>
    <div class="panel"><h3>Outputs: money</h3><ul class="list">${rows("money")}${line("Money to keep", w.toKeep, old.toKeep, money, "sum")}${line("Left over after bills", w.leftOver, old.leftOver, money)}</ul></div></div></section>`;
  }

  function todoList() {
    const today = S.data.today;
    const open = S.data.todos.filter((t) => !t.doneOn).sort((a, b) => (a.due || "9").localeCompare(b.due || "9"));
    const done = S.data.todos.filter((t) => t.doneOn).sort((a, b) => b.doneOn.localeCompare(a.doneOn));
    const row = (t) => `<div class="todo ${t.doneOn ? "done" : ""}"><input type="checkbox" id="t-${t.id}" data-tick="${t.id}" ${t.doneOn ? "checked" : ""}><label for="t-${t.id}">${esc(t.text)}${t.doneOn ? `<span class="due">Done ${day(t.doneOn)}</span>` : t.due ? `<span class="due ${t.due < today ? "late" : ""}">${t.due < today ? "Late, was due" : "Due"} ${day(t.due)}</span>` : ""}</label><span class="whose">${esc(t.who)}</span><button class="x" data-remove="${t.id}" aria-label="Remove: ${esc(t.text)}">×</button></div>`;
    return `<section id="weekly-actions" aria-label="To-dos"><div class="lead"><h2>To-dos</h2>${done.length ? `<button class="lnk" id="showdone">${S.showDone ? "Hide finished" : `Show finished (${done.length})`}</button>` : ""}</div>
    <form class="addtodo" id="addtodo"><textarea id="todotext" rows="1" aria-label="New to-do" placeholder="Add a to-do. Paste a list to add one per line."></textarea><select id="todowho" aria-label="Who">${S.data.people.map((p) => `<option ${p === (S.who || "Both") ? "selected" : ""}>${p}</option>`).join("")}</select><input class="in" type="date" id="tododue" aria-label="Due date (optional)"><button class="btn">Add</button></form>
    <div class="panel todos">${open.map(row).join("") || '<p class="empty">Nothing open. Add the next step.</p>'}${S.showDone ? done.slice(0, 50).map(row).join("") : ""}</div></section>`;
  }

  function roundUp(w) {
    const field = (key, name) => `<div class="f"><label for="n-${key}">${name}</label><textarea id="n-${key}" data-note="${key}" maxlength="4000">${esc(w.notes[key])}</textarea></div>`;
    return `<section aria-label="Round-up"><div><h2>The round-up</h2><p class="cap">Notes save by themselves when you leave the box.</p></div>
    <div class="notes">${field("worked", "What worked")}${field("didNot", "What did not")}${field("decided", "What we decided")}</div>
    <div class="finish">${w.finishedAt ? '<button class="btn ghost" data-finish="0">Open this round-up again</button>' : '<button class="btn" data-finish="1">Finish this round-up</button>'}</div></section>`;
  }

  // ---------- Side sheets: the week's numbers, and the plan ----------
  const frame = (title, body, button) => `<div class="scrim" id="scrim"></div><aside class="edit" role="dialog" aria-modal="true" aria-label="${title}"><div class="ehead"><div class="et"><h2>${title}</h2></div><button class="close" id="close" aria-label="Close">×</button></div>${body}<div class="sheetfoot"><button class="btn" id="savesheet">${button}</button><span class="note">Nothing is saved until you press Save.</span></div></aside>`;
  function numberField(m, value) {
    const text = value === undefined || value === null ? "" : m.kind === "money" ? (value / 100).toFixed(2).replace(/\.00$/, "") : String(value);
    return `<div class="nf"><label for="m-${m.key}">${esc(m.label)}${m.hint ? `<small>${esc(m.hint)}</small>` : ""}</label><input class="in" id="m-${m.key}" data-key="${m.key}" inputmode="${m.kind === "money" ? "decimal" : "numeric"}" placeholder="${m.kind === "money" ? "$" : ""}" autocomplete="off" value="${text}"><span class="err" role="alert"></span></div>`;
  }
  function sheet(w) {
    if (S.sheet === "plan") {
      const p = S.data.plan;
      return frame("The plan", `<div class="form"><div class="f"><label for="p-goal">Name of the goal</label><input class="in" id="p-goal" maxlength="60" value="${esc(p.goal)}"></div>
      <div class="f"><label for="p-start">First day of the 60 days</label><input class="in" type="date" id="p-start" value="${esc(p.start)}"></div>
      ${numberField({ key: "target", kind: "money", label: "Target", hint: "Money left over in the second 30 days." }, p.target)}
      ${numberField({ key: "monthlyCosts", kind: "money", label: "Monthly costs", hint: "A usual month, with debt payments. This sets the line on the chart." }, p.monthlyCosts)}</div>`, "Save the plan");
    }
    if (S.sheet !== "numbers") return "";
    const group = (key, name) => `<fieldset class="fieldset"><legend>${name}</legend>${S.data.metrics.filter((m) => m.group === key).map((m) => numberField(m, w.numbers[m.key])).join("")}</fieldset>`;
    return frame(`Numbers for ${day(w.week)} – ${day(w.ends)}`, `<div class="form"><div class="drop" id="drop"><div><b style="font-weight:400">Import from Boulevard</b><p class="note">Open Sales Summary for ${day(w.week)} to ${day(w.ends)}. Choose the exported CSV file, or copy the page and paste it here.</p></div>
    <textarea id="report" aria-label="Boulevard Sales Summary" placeholder="Paste the Sales Summary here"></textarea><div class="tools"><button class="btn ghost" id="readreport">Find the numbers</button><label class="up">Choose a CSV file<input type="file" id="reportfile" accept=".csv,.tsv,.txt,text/csv,text/plain"></label></div><div id="found" role="status"></div></div>
    ${group("money", "Money")}${group("guests", "Guests")}${group("actions", "What we did")}</div>`, "Save the numbers");
  }
  function openSheet(name) { S.sheet = name; S.unsaved = false; S.opener = document.activeElement?.id; render(); $("#close").focus(); }
  function closeSheet(force) {
    if (S.unsaved && !force) { S.unsaved = false; toast("You have numbers that are not saved. Press × again to leave them."); return; }
    S.sheet = null; S.unsaved = false; render(); if (S.opener) document.getElementById(S.opener)?.focus();
  }

  async function readReport(text) {
    const found = $("#found");
    try {
      const report = await call("read_boulevard_report", { text, week: S.week });
      for (const [key, value] of Object.entries(report.numbers)) {
        const input = $(`#m-${key}`); if (!input) continue;
        input.value = (value / 100).toFixed(2); input.closest(".nf").classList.add("filled"); fieldError(input, "");
      }
      S.unsaved = true;
      const label = Object.fromEntries(S.data.metrics.map((m) => [m.key, m.label]));
      found.innerHTML = `<p class="note">Found ${report.lines.length} lines. Check the shaded numbers below, then save.</p>${report.warnings.map((x) => `<p class="flag">${esc(x)}</p>`).join("")}<details><summary>See what was counted</summary><ul class="found">${report.lines.map((l) => `<li>${esc(l.label)} ${esc(money(l.cents))} → ${esc(label[l.key])}</li>`).join("")}</ul></details>`;
    } catch (error) { if (S.data) found.innerHTML = `<p class="flag">${esc(error.message)}</p>`; }
  }
  async function readFile(file) {
    if (!file) return;
    if (/\.(xlsx?|pdf|numbers)$/i.test(file.name)) { $("#found").innerHTML = '<p class="flag">This page reads CSV files. Export the report as CSV, or copy the page and paste it.</p>'; return; }
    const text = await file.text(); $("#report").value = text; await readReport(text);
  }

  function fieldError(input, text) { const err = input.closest(".nf")?.querySelector(".err"); if (err) err.textContent = text; }
  // "" clears a number; undefined means the text is not a number.
  function parse(input, kind) {
    const text = input.value.trim().replace(/[$,\s]/g, "").replace("−", "-");
    if (!text) return null;
    if (!(kind === "money" ? /^-?\d*\.?\d{1,2}$|^-?\d+\.$/ : /^\d+$/).test(text)) return undefined;
    return kind === "money" ? Math.round(Number(text) * 100) : Number(text);
  }
  function readFields(kinds) {
    const values = {}; let wrong = null;
    for (const input of document.querySelectorAll(".edit [data-key]")) {
      const kind = kinds[input.dataset.key], value = parse(input, kind);
      fieldError(input, value === undefined ? (kind === "money" ? "Enter an amount such as 1250.50." : "Enter a whole number.") : "");
      if (value === undefined) wrong ||= input; else values[input.dataset.key] = value;
    }
    if (wrong) { wrong.focus(); return null; }
    return values;
  }
  async function saveSheet(button) {
    const plan = S.sheet === "plan";
    const values = readFields(plan ? { target: "money", monthlyCosts: "money" } : Object.fromEntries(S.data.metrics.map((m) => [m.key, m.kind])));
    if (!values) return;
    button.disabled = true;
    // Send only what changed, so a number the other owner just saved stays.
    if (!plan) { const old = weekData(S.week).numbers; for (const key of Object.keys(values)) if (values[key] === (old[key] ?? null)) delete values[key]; }
    try {
      if (plan) await call("save_plan", { goal: $("#p-goal").value, start: $("#p-start").value || null, ...values });
      else if (Object.keys(values).length) await call("save_week_numbers", { week: S.week, numbers: values });
      await load(); closeSheet(true); toast(plan ? "Plan saved" : "Numbers saved");
    } catch (error) { button.disabled = false; toast(error.message); }
  }
  // A note is saved without a redraw, so the next box keeps its cursor.
  async function saveNote(area) {
    const key = area.dataset.note, value = area.value.trim(), week = S.week, w = weekData(week);
    if (value === (w.notes[key] || "")) return;
    try {
      await call("save_round_up", { week, notes: { [key]: value } });
      const fresh = await call("get_dashboard"); S.data = fresh; toast("Note saved");
    } catch (error) { toast(error.message); }
  }
  // Leaving the week or the page's section saves a half-typed note first.
  async function settleNote() { const a = document.activeElement; if (a?.dataset?.note) { const area = a; settleNote.busy = true; await saveNote(area); settleNote.busy = false; } }
  async function goTo(week) { await settleNote(); if (week > S.data.thisWeek) return; S.week = week; render(); }

  // ---------- Events ----------
  document.addEventListener("click", async (e) => {
    if (e.target.id === "scrim") return closeSheet();
    const reportWeek = e.target.closest("[data-report-week]"); if (reportWeek) return goTo(reportWeek.dataset.reportWeek);
    const bar = e.target.closest("[data-week]"); if (bar) return goTo(bar.dataset.week);
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "toastact") { $("#toast").hidden = true; toast.action?.(); }
    else if (b.id === "prev") goTo(addDays(S.week, -7));
    else if (b.id === "next") goTo(addDays(S.week, 7));
    else if (b.id === "opennumbers") openSheet("numbers");
    else if (b.id === "openplan" || b.id === "openplan2") openSheet("plan");
    else if (b.id === "close") closeSheet();
    else if (b.id === "savesheet") saveSheet(b);
    else if (b.id === "readreport") readReport($("#report").value);
    else if (b.id === "showdone") { S.showDone = !S.showDone; render(); }
    else if (b.dataset.removeActivity) save("remove_marketing_activity", { id: b.dataset.removeActivity }, "Activity removed", ({ removed: { id, ...activity } }) => () => save("record_marketing_activity", activity, "Activity restored"));
    else if (b.dataset.finish) { const on = b.dataset.finish === "1"; await settleNote(); save("save_round_up", { week: S.week, finished: on }, on ? "Round-up finished. See you next week." : "Round-up is open again"); }
    else if (b.dataset.remove) save("remove_todo", { id: b.dataset.remove }, "To-do removed", ({ removed }) => () => save("add_todos", { items: [{ text: removed.text, who: removed.who, ...(removed.due ? { due: removed.due } : {}) }] }, "To-do is back"));
    else if (b.id === "signout") { await settleNote(); await fetch(API + "?action=logout", { method: "POST", credentials: "same-origin" }); signInPage(); }
  });
  document.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.tick) { const done = t.checked, id = t.dataset.tick; save("update_todo", { id, done }, done ? "Done. Nice work." : "Open again", () => () => save("update_todo", { id, done: !done }, "Undone")); }
    else if (t.id === "reportfile") readFile(t.files[0]);
    else if (t.id === "todowho") S.who = t.value;
  });
  document.addEventListener("input", (e) => { if (e.target.closest(".edit")) S.unsaved = true; });
  document.addEventListener("focusout", (e) => { if (e.target.dataset?.note && !settleNote.busy && S.data) saveNote(e.target); tip(null); });
  document.addEventListener("focusin", (e) => { const g = e.target.closest?.("[data-week]"); if (g) tip(g); });
  document.addEventListener("mouseover", (e) => { if ($("#chart")?.contains(e.target)) tip(e.target.closest("[data-week]")); else if ($(".tip")) tip(null); });
  document.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (e.target.id === "add-activity") {
      const button = $("button", e.target);
      button.disabled = true;
      const { date, type, label, tag } = Object.fromEntries(new FormData(e.target));
      await save("record_marketing_activity", { date, type, label, ...(tag.trim() ? { tag: tag.trim() } : {}) }, "Activity saved");
      button.disabled = false;
      return;
    }
    if (e.target.id === "addtodo") {
      const items = $("#todotext").value.split("\n").map((x) => x.replace(/^\s*(?:[-*•☐]|\d+[.)])\s+/, "").trim()).filter(Boolean).map((text) => ({ text, who: $("#todowho").value, ...($("#tododue").value ? { due: $("#tododue").value } : {}) }));
      if (!items.length) return $("#todotext").focus();
      if (await save("add_todos", { items }, items.length > 1 ? `${items.length} to-dos added` : "To-do added")) $("#todotext").focus();
      return;
    }
    if (e.target.id !== "login") return;
    const button = $("button", e.target); button.disabled = true;
    const response = await fetch(API + "?action=login", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: $("#pw").value }) }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    button.disabled = false;
    if (!response?.ok) { $("#loginerr").textContent = body?.error || "Could not sign in. Check the connection and try again."; $("#pw").select(); return; }
    start();
  });
  document.addEventListener("keydown", (e) => {
    if (e.target.id === "todotext" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.target.form.requestSubmit(); return; }
    const g = e.target.closest?.("[data-week]");
    if (g && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); goTo(g.dataset.week); return; }
    if (!S.sheet) return;
    if (e.key === "Escape") { e.preventDefault(); closeSheet(); }
    if (e.key === "Tab") { // Keep the keyboard inside the open sheet.
      const items = [...document.querySelectorAll(".edit button, .edit input, .edit textarea, .edit summary")].filter((x) => x.offsetParent !== null);
      const edge = e.shiftKey ? items[0] : items.at(-1);
      if (document.activeElement === edge) { e.preventDefault(); (e.shiftKey ? items.at(-1) : items[0]).focus(); }
    }
  });
  for (const type of ["dragover", "dragleave", "drop"]) document.addEventListener(type, (e) => {
    const box = e.target.closest?.("#drop"); if (!box) return;
    e.preventDefault(); box.classList.toggle("over", type === "dragover");
    if (type === "drop") readFile(e.dataTransfer.files[0]);
  });
  let sized; addEventListener("resize", () => { clearTimeout(sized); sized = setTimeout(() => { if (S.data) placeChart(); }, 150); });
  addEventListener("beforeunload", (e) => { if (S.unsaved) e.preventDefault(); });

  // ---------- Start ----------
  async function start() {
    try {
      await load();
      render();
      if (location.hash) document.getElementById(location.hash.slice(1))?.scrollIntoView();
    } catch (error) {
      if (S.data || !$("#login")) $("#app").innerHTML = `<p class="empty">${esc(error.message)}</p>`;
    }
  }
  fetch(API + "?action=me", { credentials: "same-origin" }).then((r) => r.json()).then((me) => { if (me.signedIn) start(); else signInPage(); })
    .catch(() => { $("#app").innerHTML = '<p class="empty">The page could not load. Check the connection and reload it.</p>'; });
})();
