// Staff page (admin.html): orders, products and stock.
//
// The page talks only to /.netlify/functions/shop-admin, and every change is
// one of the shop tools in netlify/lib/shop-admin.mjs (the same tools Codex
// and Claude use). Nothing private is kept in the browser: the sign-in is an
// HttpOnly cookie.
//
// Saving: there is no Save button.
//   - Stock counts and order steps are live at once.
//   - Product edits save when you leave a field (or stop typing for 3 seconds)
//     and go live 2 quiet minutes later. The status strip shows
//     "Saved · goes live in 1:40", then "Going live", then "live".
//   - A value that is not valid is not saved: the field shows a red message.
(() => {
  const API = "/.netlify/functions/shop-admin";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const money = (c) => "$" + (c / 100).toFixed(2);
  const touch = matchMedia("(pointer: coarse)").matches;
  const S = { signedIn: null, data: null, syncedAt: 0, tab: "orders", ofilter: "todo", doneShown: 20, pf: "all", pq: "", shown: 25, editing: null, draft: null, addOption: null, foodWait: null, history: [], saving: 0, drawing: false, sent: {}, sending: null, opener: null };
  let typing;

  // ---------- Server ----------
  async function call(tool, input = {}) {
    S.saving++; bar();
    try {
      const response = await fetch(API, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool, input }) });
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) { S.signedIn = false; render(); throw new Error("Please sign in again."); }
      if (!response.ok) { const error = new Error(body.error || "Something went wrong. Please try again."); error.status = response.status; throw error; }
      return body.result;
    } finally { S.saving--; bar(); }
  }
  async function load() {
    S.data = await call("dashboard");
    S.syncedAt = Date.now();
    const waiting = new Set(S.data.publish.waitingChanges.map((c) => c.id));
    S.history = S.history.filter((h) => !h.changeId || waiting.has(h.changeId));
  }
  // Refreshes the page, but never while someone is typing in a text field.
  async function refresh() {
    try { await load(); } catch (error) { return toast(error.message); }
    const a = document.activeElement;
    if (a && a.id !== "pq" && a.matches("textarea, select, input:not([type=checkbox]):not([type=file])")) {
      // A count field is redrawn only when nothing is half-typed in it.
      const saved = a.dataset.count ? option(a.dataset.count).o?.boulevardCount : undefined;
      if (!a.dataset.count || a.value !== String(saved ?? "")) return bar();
    }
    render();
  }
  const products = () => S.data?.products || [];
  const product = (id) => products().find((p) => p.productId === id);

  // ---------- Feedback ----------
  function toast(text, action) {
    const el = $("#toast");
    el.innerHTML = `<span>${esc(text)}</span>${action ? `<button class="lnk" id="toastact">${esc(action.label)}</button>` : ""}`;
    el.hidden = false; toast.action = action;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { el.hidden = true; toast.action = null; }, action?.ms || 3500);
  }
  function remember(label, undo, changeId) { S.history.push({ label, undo, changeId }); bar(); }
  async function undoLast() {
    const last = S.history.pop(); if (!last) return;
    try { await last.undo(); toast("Undone: " + last.label); } catch (error) { toast(error.message); }
    await refresh();
  }
  function barState() {
    const p = S.data?.publish;
    if (S.saving) return { cls: "go", text: "Saving…" };
    if (!p) return { cls: "", text: "" };
    if (p.retrying && p.status !== "live") return { cls: "bad", text: "Saved, not live yet. Trying again." };
    if (p.problem && p.status === "live") return { cls: "bad", text: "A change did not go live. See Products." };
    if (p.status === "waiting") {
      const left = Math.max(0, Math.ceil(p.secondsUntilLive - (Date.now() - S.syncedAt) / 1000));
      return left ? { cls: "wait", text: `Saved · goes live in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` } : { cls: "go", text: "Going live · about 2 minutes" };
    }
    if (p.status === "publishing") return { cls: "go", text: "Going live · about 1 minute" };
    return { cls: "", text: "Everything is saved and live", quiet: true };
  }
  function bar() {
    const state = barState();
    const last = S.history[S.history.length - 1];
    for (const el of document.querySelectorAll(".save")) {
      // On Orders the strip shows only when product edits are waiting or failed.
      el.hidden = el.dataset.where === "top" && S.tab === "orders" && state.quiet && !S.saving;
      el.className = "save " + state.cls;
      el.innerHTML = `<span class="dot" aria-hidden="true"></span><b>${esc(state.text)}</b>` + (last ? `<button class="lnk undo" data-undo="1" title="Undo ${esc(last.label)}">Undo: ${esc(last.label)}</button>` : "");
    }
  }

  // ---------- Pages ----------
  const toEnter = () => (S.data?.orders || []).filter((o) => o.canMarkEnteredInBoulevard && !o.enteredInBoulevard);
  const todo = () => (S.data?.orders || []).filter((o) => ["new", "ready"].includes(o.status));
  const badge = () => new Set([...todo().filter((o) => o.status === "new"), ...toEnter()].map((o) => o.orderId)).size;
  function render() { S.drawing = true; try { draw(); } finally { S.drawing = false; } }
  function draw() {
    const app = $("#app");
    if (S.signedIn === false) {
      app.innerHTML = `<form class="login" id="login"><h1>Staff sign-in</h1><p class="note">For Areté staff only. You stay signed in for 12 hours on this device.</p><div class="f"><label for="pw">Staff password</label><input class="in" id="pw" type="password" autocomplete="current-password" required></div><p class="err" id="loginerr" role="alert"></p><button class="btn">Sign in</button></form>`;
      return;
    }
    if (!S.data) { app.innerHTML = '<p class="empty">Loading the staff page…</p>'; return; }
    const t = S.tab, n = badge();
    app.innerHTML = `<header class="top"><div class="bar"><span class="brand">Areté staff</span>
    <nav class="tabs" role="tablist">${[["orders", "Orders"], ["products", "Products"]].map(([k, l]) => `<button class="tab" role="tab" data-tab="${k}" aria-selected="${t === k}">${l}${k === "orders" && n ? `<span class="badge" aria-label="${n} to do">${n}</span>` : ""}</button>`).join("")}</nav>
    <div class="save" data-where="top" role="status"></div><button class="lnk signout" id="signout">Sign out</button></div></header>
    <main>${t === "orders" ? ordersPage() : productsPage()}</main>${editor()}`;
    bar();
  }

  // ---------- Orders ----------
  const itemLine = (x) => `${x.quantity} × ${x.name}${x.option ? ` · ${x.option}` : ""}${x.sku ? ` (SKU ${x.sku})` : ""}`;
  function boulevardStrip() {
    const sales = toEnter();
    if (!sales.length) return "";
    return `<section class="enter" aria-label="Sales to enter in Boulevard"><div class="enterhead"><h2>Enter in Boulevard (${sales.length})</h2><p class="note">Online sales that are not in Boulevard yet. Enter each one in Boulevard, then tick it. Do not change its count as well: the tick does that.</p></div>
    ${sales.map((o) => `<label class="check enterrow"><input type="checkbox" data-bv="${esc(o.orderId)}"><span><b>#${esc(o.reference)}</b> · ${esc(o.customerName)}<small>${o.items.map((x) => esc(itemLine(x))).join("<br>")}</small></span></label>`).join("")}</section>`;
  }
  function ordersPage() {
    const all = S.data.orders;
    const open = todo().sort((a, b) => (a.status === "new" ? 0 : 1) - (b.status === "new" ? 0 : 1) || a.placedAt.localeCompare(b.placedAt));
    const done = all.filter((o) => !["new", "ready"].includes(o.status));
    const list = S.ofilter === "todo" ? open : done.slice(0, S.doneShown);
    const newCount = open.filter((o) => o.status === "new").length;
    const line = S.ofilter === "done" ? "Finished orders, newest first." : newCount ? `${newCount} to pack or ship. Then the ones waiting for pickup.` : open.length ? "Everything is packed. These wait for pickup." : "";
    return `<div class="head"><div><h1>Orders</h1>${line ? `<p>${line}</p>` : ""}</div>
    <div class="seg" role="group" aria-label="Show"><button data-of="todo" aria-pressed="${S.ofilter === "todo"}">To do</button><button data-of="done" aria-pressed="${S.ofilter === "done"}">Done</button></div></div>
    ${S.data.ordersProblem ? `<p class="problem">${esc(S.data.ordersProblem)}</p>` : ""}
    ${boulevardStrip()}
    ${S.data.testEmailsAvailable ? '<p class="sample">Test shop. <button class="lnk" id="testmail">Send the sample emails to the team inbox</button></p>' : ""}
    <div class="cards">${list.length ? list.map(card).join("") : `<p class="empty">${S.ofilter === "todo" ? "Nothing to pack or hand over. Nice work." : "No finished orders yet."}</p>`}</div>
    ${S.ofilter === "done" && done.length > S.doneShown ? `<button class="pill more" id="moredone">Show ${Math.min(20, done.length - S.doneShown)} more of ${done.length - S.doneShown}</button>` : ""}`;
  }
  function address(a) { return a ? [a.line1, a.line2, a.city && `${a.city}, ${a.state || ""} ${a.postal_code || ""}`.trim()].filter(Boolean).join(", ") : ""; }
  function card(o) {
    const pickup = o.fulfillment === "pickup";
    const st = { new: "New", ready: "Ready for pickup", shipped: "Shipped", collected: "Collected" }[o.status] || o.status;
    const id = esc(o.orderId);
    const sending = S.sending?.orderId === o.orderId;
    let act = "";
    if (sending) act = `<p class="note">Sending the email in a few seconds… <button class="lnk" id="cancelsend">Cancel</button></p>`;
    else if (o.status === "new" && pickup) act = `<button class="btn" data-order="${id}" data-a="ready">Email: ready for pickup</button>`;
    else if (o.status === "ready") act = `<button class="btn" data-order="${id}" data-a="collected">Mark as collected</button>`;
    else if (o.status === "new" && !pickup) act = `<div class="row"><input class="in" data-car="${id}" placeholder="Carrier" value="USPS" aria-label="Carrier"><input class="in" data-trk="${id}" placeholder="Tracking number" aria-label="Tracking number"></div><span class="err" role="alert"></span><button class="btn" data-order="${id}" data-a="shipped">Email shipping confirmation</button>`;
    const sent = Object.entries(o.emails || {}).map(([k, v]) => `${{ owner: "Your notice", receipt: "Receipt", ready: "Pickup email", shipped: "Shipping email" }[k] || k}: ${v.status === "sent" ? "sent" : "not sent yet"}`).join(" · ");
    const placed = new Date(o.placedAt);
    return `<article class="card"><div class="kind"><strong>${pickup ? "Pickup" : "Ship"}</strong><span class="st ${o.status === "new" ? "new" : ""}">${esc(st)}</span></div>
    <ul class="items">${o.items.map((x) => `<li>${x.imageUrl ? `<img src="${esc(x.imageUrl)}" alt="">` : '<span class="thumb"></span>'}<span><span class="q">${x.quantity} ×</span> ${esc(x.name)}${x.option ? ` · ${esc(x.option)}` : ""}${x.sku ? `<small class="sku">SKU ${esc(x.sku)}</small>` : ""}</span></li>`).join("")}</ul>
    ${act ? `<div class="act">${act}</div>` : ""}
    ${o.canMarkEnteredInBoulevard ? `<label class="check"><input type="checkbox" data-bv="${id}" ${o.enteredInBoulevard ? "checked" : ""}> Entered in Boulevard</label>` : ""}
    ${o.tracking ? `<p class="note">${esc(o.carrier)} · ${esc(o.tracking)}</p>` : ""}
    <div class="meta"><span>${esc(o.customerName)}</span><span>${esc(placed.toLocaleDateString("en-US", { month: "short", day: "numeric" }))}, ${esc(placed.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }))} · #${esc(o.reference)}</span></div>
    <details><summary>Details</summary><p>${esc(o.email)}</p>${o.address ? `<p>${esc(address(o.address))}</p>` : ""}${sent ? `<p>${esc(sent)}</p>` : ""}<p>Total ${money(o.totalCents)}</p></details></article>`;
  }

  // ---------- Products ----------
  const studio = (p) => (p.shopRule || "").startsWith("Studio");
  const uncounted = (p) => p.options.every((o) => o.boulevardCount === null);
  const soldOut = (p) => !studio(p) && p.liveOnSite && !uncounted(p) && p.options.every((o) => o.online === 0);
  const who = (name) => !name ? "" : name === "staff" ? " on this page" : " by the assistant";
  function productsPage() {
    const q = S.pq.toLowerCase().trim();
    const all = products();
    const list = all.filter((p) => (!q || [p.name, p.brand, p.category, ...p.options.map((o) => o.name + " " + o.sku)].join(" ").toLowerCase().includes(q)) && (S.pf !== "sold" || soldOut(p)));
    const problem = S.data.publish.problem;
    return `<div class="head"><div><h1>Products</h1><p>Online shows the Boulevard count minus 1. Everything saves by itself.</p></div>
    <div class="tools"><input type="search" id="pq" placeholder="Search ${all.length} products" aria-label="Search products" value="${esc(S.pq)}"><button class="btn" id="add">${S.draft ? "Continue the new product" : "Add a product"}</button></div></div>
    ${problem ? `<p class="problem">${esc(problem)} <button class="lnk" id="hideproblem">Hide this message</button></p>` : ""}
    <div class="tools" style="margin-bottom:14px"><div class="seg" role="group" aria-label="Show"><button data-pf="all" aria-pressed="${S.pf !== "sold"}">All</button><button data-pf="sold" aria-pressed="${S.pf === "sold"}">Sold out online (${all.filter(soldOut).length})</button></div></div>
    <div class="plist">${list.slice(0, S.shown).map(row).join("") || `<p class="empty">${S.pf === "sold" ? "Nothing is sold out online." : "No product matches that search."}</p>`}</div>
    ${list.length > S.shown ? `<button class="pill more" id="more">Show ${Math.min(25, list.length - S.shown)} more of ${list.length - S.shown}</button>` : ""}`;
  }
  function row(p) {
    const prices = [...new Set(p.options.map((o) => o.priceCents))];
    const range = prices.length > 1 ? money(Math.min(...prices)) + "–" + money(Math.max(...prices)) : money(prices[0]);
    const rule = p.shopRule ? " · " + p.shopRule.split(":")[0] : "";
    const inStudio = p.options.reduce((a, o) => a + (o.boulevardCount || 0), 0), online = p.options.reduce((a, o) => a + o.online, 0);
    const state = !p.liveOnSite ? "Going live soon" : uncounted(p) ? "Not counted yet" : studio(p) ? `${inStudio} in studio` : soldOut(p) ? `Sold out online · ${inStudio} in studio` : `${inStudio} in studio · ${online} online`;
    return `<button class="prow" data-edit="${esc(p.productId)}"><img class="thumb" src="${esc(p.options[0].imageUrl)}" alt=""><span>${esc(p.name)}<small>${esc(p.brand)} · ${esc(p.category)}${p.options.length > 1 ? ` · ${p.options.length} options` : ""}${esc(rule)}</small></span><span class="price">${range}<small class="${soldOut(p) || uncounted(p) ? "out" : ""}">${state}</small></span></button>`;
  }
  function stockRow(p, o) {
    const id = esc(o.optionId), extra = [];
    if (o.inCheckoutNow) extra.push(`<span class="tag">−${o.inCheckoutNow} in a checkout now</span>`);
    if (o.paidNotInBoulevard) extra.push(`<span class="tag">−${o.paidNotInBoulevard} paid online, not yet in Boulevard</span>`);
    if (!studio(p)) extra.push(`<label class="sw"><input type="checkbox" data-keep="${id}" ${o.sellLastUnit ? "checked" : ""}> Sell the last one online too (Jen’s choice)</label>`);
    extra.push(`<span>${o.countedAt ? `Count updated ${esc(new Date(o.countedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }))}${who(o.countedBy)}` : "No Boulevard count yet"}</span>`);
    return `<div class="srow"><img class="thumb" src="${esc(o.imageUrl)}" alt=""><div class="nm">${p.options.length > 1 ? esc(o.name) : "Boulevard count"}${p.options.length > 1 ? "<small>Boulevard count</small>" : ""}</div>
    <div class="step"><button data-step="${id}" data-d="-1" aria-label="One less">−</button><input inputmode="numeric" data-count="${id}" value="${o.boulevardCount ?? ""}" placeholder="–" aria-label="Boulevard count for ${esc(p.name)} ${esc(o.name)}"><button data-step="${id}" data-d="1" aria-label="One more">+</button></div>
    <div class="on ${o.online ? "" : "zero"}">${studio(p) ? "<span>Studio only</span>" : `<b>${o.online}</b><span>online</span>`}</div>
    <div class="extra">${extra.join("")}</div></div>`;
  }
  // A new product is a draft in this page until it has a name, price, photo
  // and brand. Closing the editor keeps the draft until the page reloads.
  const blankDraft = () => ({ productId: null, name: "", brand: "", description: "", category: "Self-care", foodTaxType: null, shopRule: null, liveOnSite: false, options: [{ optionId: "draft", name: "", sku: "", priceCents: 0, image: "", imageUrl: "" }] });
  function draftMissing(d) { return [!d.name.trim() && "a name", !d.options[0].priceCents && "a price", !d.options[0].image && "a photo", !d.brand.trim() && "a brand", d.category === "Pantry" && !d.foodTaxType && "a food type"].filter(Boolean); }
  function draftText(d) { const m = draftMissing(d); return m.length ? `Draft, not saved yet. It is saved when it has ${m.join(", ").replace(/, ([^,]*)$/, " and $1")}.` : "Saving…"; }
  const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-");
  const unnamed = (o) => !o.name.trim() || o.name === "Standard";

  function editor() {
    const isNew = S.editing === "new";
    const p = isNew ? S.draft : product(S.editing);
    if (!p) return "";
    const same = new Set(p.options.map((o) => o.priceCents)).size <= 1;
    const cat = S.foodWait?.productId === p.productId && !isNew ? "Pantry" : p.category;
    const adding = !isNew && S.addOption?.productId === p.productId;
    return `<div class="scrim" id="scrim"></div><aside class="edit" role="dialog" aria-modal="true" aria-label="${isNew ? "New product" : "Edit " + esc(p.name)}"><div class="ehead"><div class="et"><h2>${isNew ? "New product" : esc(p.name)}</h2>${isNew ? "" : '<div class="save" aria-hidden="true"></div>'}</div><button class="close" id="close" aria-label="Close">×</button></div><div class="form">
    ${isNew ? `<p class="draft" id="drafttext">${draftText(p)}</p>` : !p.liveOnSite ? '<p class="draft">Saved. It shows on the website in a few minutes.</p>' : ""}
    ${same ? `<div class="f" id="fprice"><label for="price">Price</label><div class="money"><span>$</span><input class="in" id="price" inputmode="decimal" value="${p.options[0].priceCents ? (p.options[0].priceCents / 100).toFixed(2) : ""}"></div><span class="err" role="alert"></span></div>` : ""}
    <div class="f"><label for="name">Name</label><input class="in" id="name" maxlength="120" value="${esc(p.name)}"><span class="err" role="alert"></span></div>
    ${isNew ? "" : `<section class="stockbox" id="stockbox" aria-label="Stock"><div class="sh"><span>Stock</span><small>Live at once · online = Boulevard count minus 1</small></div>${p.options.map((o) => stockRow(p, o)).join("")}</section>`}
    <div class="f"><span class="lab">${p.options.length > 1 ? "Options and photos" : "Photo"}</span><div class="opts">${p.options.map((o, i) => `<div class="opt">${o.imageUrl ? `<img src="${esc(o.imageUrl)}" alt="">` : '<span class="thumb big" aria-hidden="true"></span>'}${optionFields(p, o, i, same, isNew, adding)}<label class="up">${o.image ? "Replace photo" : "Add photo"}<input type="file" accept="image/jpeg,image/png,image/webp" data-photo="${i}"></label></div>`).join("")}</div>
    ${isNew ? "" : adding ? `<div class="addopt"><input class="in" id="newoptname" placeholder="New option name, for example Blue" aria-label="New option name" value="${esc(S.addOption.name)}"><label class="up">${S.addOption.image ? "Photo added" : "Add its photo"}<input type="file" accept="image/jpeg,image/png,image/webp" id="newoptphoto"></label><span class="note">${p.options.length === 1 && unnamed(p.options[0]) ? "Also name the first option above (for example Pink). " : ""}The new option is saved when it has a name and a photo.</span></div>` : '<button class="pill" id="addopt">Add an option (color or size)</button>'}</div>
    <div class="f"><label for="brandin">Brand</label><input class="in" id="brandin" maxlength="80" value="${esc(p.brand)}"><span class="err" role="alert"></span></div>
    <div class="f"><label for="cat">Category</label><select id="cat">${S.data.categories.map((c) => `<option ${c === cat ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div>
    ${cat === "Pantry" ? `<div class="f"><label for="food">Food type (for sales tax)</label><select id="food"><option value="">Choose…</option>${Object.entries(S.data.foodTaxTypes).map(([k, v]) => `<option value="${k}" ${k === p.foodTaxType ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>${S.foodWait && !isNew ? '<span class="err">Not saved yet. Choose the food type to move it to Pantry.</span>' : ""}</div>` : ""}
    <div class="f"><label for="desc">Description</label><textarea id="desc" rows="5" maxlength="3000">${esc(p.description)}</textarea><span class="err" role="alert"></span></div>
    <div class="locked"><span>Web address</span><b>floatarete.com/shop/${esc(isNew ? slugify(p.name || "new-product") : p.webAddress.split("/shop/")[1])}</b><span>${isNew ? "Made from the name. It cannot change after the product is live." : "Locked. Links and order records use it."}</span></div>
    ${p.shopRule ? `<div class="locked"><span>Shop rule</span><b>${esc(p.shopRule)}</b><span>Locked by the shop rules.</span></div>` : ""}
    </div></aside>`;
  }
  function optionFields(p, o, i, same, isNew, adding) {
    const showName = p.options.length > 1 || isNew || adding;
    const name = showName ? `<input class="in" data-oname="${i}" maxlength="60" value="${esc(o.name === "Standard" ? "" : o.name)}" aria-label="Option name" placeholder="Option name, for example Blue${p.options.length > 1 || adding ? "" : " (optional)"}">` : "";
    const price = same ? "" : `<div class="money" style="margin-top:6px"><span>$</span><input class="in" data-oprice="${i}" inputmode="decimal" value="${(o.priceCents / 100).toFixed(2)}" aria-label="Price for ${esc(o.name)}"></div>`;
    const sku = o.sku ? `<small>SKU ${esc(o.sku)}</small>` : isNew ? `<input class="in" data-osku="${i}" maxlength="60" value="${esc(o.sku)}" aria-label="SKU" placeholder="SKU from Boulevard (optional)" style="margin-top:6px">` : "";
    return `<div>${name}${price}${sku}<span class="err" role="alert"></span></div>`;
  }

  // ---------- Saving ----------
  function parsePrice(s) { const n = Math.round(parseFloat(String(s).replace(/[$,\s]/g, "")) * 100); return Number.isFinite(n) && n >= 50 && n <= 100000 ? n : null; }
  function fieldError(input, text) {
    const box = input.closest(".f") || input.closest(".opt") || input.closest(".act");
    box?.classList.toggle("bad", Boolean(text));
    const err = box?.querySelector(".err"); if (err) err.textContent = text || "";
  }
  // One save per field value: a value already sent is not sent again.
  async function saveProduct(changes, label, input) {
    const productId = S.editing, key = `${productId}:${JSON.stringify(changes)}`;
    if (S.sent[key]) return;
    S.sent[key] = true;
    try {
      const result = await call("update_product", { productId, changes });
      if (input) fieldError(input, "");
      remember(label, () => call("undo_change", { changeId: result.changeId }), result.changeId);
      await refresh();
    } catch (error) { if (input) fieldError(input, "Not saved. " + error.message); else toast(error.message); }
    finally { delete S.sent[key]; }
  }
  // Reads one field of the editor and saves it if it changed.
  function commit(t) {
    if (!t?.closest?.(".edit")) return;
    if (S.editing === "new") return commitDraft(t);
    const p = product(S.editing); if (!p) return;
    const value = t.value;
    if (t.id === "price" || t.dataset.oprice !== undefined) {
      const cents = parsePrice(value);
      if (cents === null) return fieldError(t, "Not saved. Enter a price from $0.50 to $1,000.");
      fieldError(t, "");
      if (t.id === "price") { if (p.options.every((o) => o.priceCents === cents)) return; return saveProduct({ priceCents: cents }, `price ${money(cents)}`, t); }
      const o = p.options[+t.dataset.oprice]; if (o.priceCents === cents) return;
      return saveProduct({ options: [{ optionId: o.optionId, priceCents: cents }] }, `price of ${o.name}`, t);
    }
    const text = { name: ["name", "Name"], desc: ["description", "Description"], brandin: ["brand", "Brand"] }[t.id];
    if (text) {
      const [field, label] = text;
      if (value.trim() === (p[field] || "").trim()) return fieldError(t, "");
      if (field !== "description" && !value.trim()) return fieldError(t, `Not saved. ${label} cannot be empty.`);
      return saveProduct({ [field]: value }, label.toLowerCase(), t);
    }
    if (t.dataset.oname !== undefined) {
      const o = p.options[+t.dataset.oname];
      if (value.trim() === (o.name === "Standard" ? "" : o.name)) return fieldError(t, "");
      if (!value.trim()) return fieldError(t, "Not saved. An option needs a name.");
      return saveProduct({ options: [{ optionId: o.optionId, name: value }] }, "option name", t);
    }
  }
  // create=false only updates the draft (while typing); leaving a field saves.
  async function commitDraft(t, create = true) {
    const d = S.draft; if (!d) return;
    if (t.id === "price") { const cents = parsePrice(t.value); if (cents === null && t.value.trim()) return fieldError(t, "Not saved. Enter a price from $0.50 to $1,000."); fieldError(t, ""); for (const o of d.options) o.priceCents = cents || 0; }
    if (t.id === "name") d.name = t.value;
    if (t.id === "brandin") d.brand = t.value;
    if (t.id === "desc") d.description = t.value;
    if (t.dataset.oname !== undefined) d.options[+t.dataset.oname].name = t.value;
    if (t.dataset.osku !== undefined) d.options[+t.dataset.osku].sku = t.value;
    const note = $("#drafttext"); if (note) note.textContent = draftText(d);
    const web = $(".locked b"); if (web) web.textContent = "floatarete.com/shop/" + slugify(d.name || "new-product");
    if (!create || draftMissing(d).length || d.saving) return;
    d.saving = true;
    try {
      const result = await call("create_product", { name: d.name, brand: d.brand, description: d.description, category: d.category, ...(d.category === "Pantry" ? { foodTaxType: d.foodTaxType } : {}), options: d.options.map((o) => ({ name: o.name, priceCents: o.priceCents, image: o.image, ...(o.sku.trim() ? { sku: o.sku.trim() } : {}) })) });
      remember(`new product ${d.name}`, () => call("undo_change", { changeId: result.changeId }).then(() => { if (S.editing === result.productId) S.editing = null; }), result.changeId);
      if (S.draft === d) S.draft = null;
      const stillOpen = S.editing === "new";
      if (stillOpen) S.editing = result.productId;
      // refresh() leaves another product's half-typed field alone.
      if (stillOpen) { await load(); render(); } else await refresh();
      toast(`${d.name} saved. Now enter its Boulevard count.`);
      if (stillOpen) { const box = $("#stockbox"); box?.scrollIntoView({ block: "center" }); box?.querySelector("[data-count]")?.focus(); }
    } catch (error) {
      d.saving = false;
      const n = $("#drafttext"); if (n) n.textContent = "Not saved. " + error.message;
      else { toast(`The new product was not saved: ${error.message} Open “Continue the new product” to fix it.`); await refresh(); }
    }
  }
  // Stock saves say which count they expect, so a newer count saved by an
  // agent or another person is never overwritten.
  async function setStock(item, label, undoItem) {
    try {
      await call("set_stock", { items: [item] });
      remember(label, () => call("set_stock", { items: [undoItem] }));
      toast(label + " · live now");
    } catch (error) { toast(error.message); }
    await refresh();
  }
  const option = (id) => { for (const p of products()) for (const o of p.options) if (o.optionId === id) return { p, o }; return {}; };
  // Quick taps on + and − are saved one after another, each from the count
  // the previous save left.
  let stockQueue = Promise.resolve();
  function changeCount(o, p, count) {
    stockQueue = stockQueue.then(async () => {
      const latest = option(o.optionId).o || o;
      const next = typeof count === "function" ? count(latest.boulevardCount ?? 0) : count;
      if (next === latest.boulevardCount) return;
      const before = latest.boulevardCount;
      try {
        await call("set_stock", { items: [{ optionId: o.optionId, boulevardCount: next, expectedCount: before }] });
        latest.boulevardCount = next;
        remember(`${p.name}: Boulevard count ${next}`, () => call("set_stock", { items: [{ optionId: o.optionId, boulevardCount: before ?? 0, expectedCount: next }] }));
        toast(`${p.name}: Boulevard count ${next} · live now`);
      } catch (error) { toast(error.message); }
      await refresh();
    }).catch(() => {}); // one failed step never stops the next ones
  }

  // Photos are made smaller in the browser (longest side 1600 px) before upload.
  async function shrink(file) {
    if (file.size > 25 * 1024 * 1024) throw new Error("That photo is too large. Choose one under 25 MB.");
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error("That file is not a photo this page can read. Use a JPEG or PNG."); });
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height); // see-through parts turn white, not black
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    const data = await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(blob); });
    return String(data).split(",")[1];
  }
  async function upload(file) { toast("Uploading the photo…"); return call("upload_photo", { base64: await shrink(file) }); }

  // Order emails wait 5 seconds, so a wrong tap can be cancelled.
  function sendOrder(input) {
    const label = { ready: "Pickup email", shipped: "Shipping email", collected: "Marked as collected" }[input.action];
    if (input.action === "collected") return runOrder(input, label);
    S.sending = { orderId: input.orderId, timer: setTimeout(() => { S.sending = null; runOrder(input, `${label} sent to the customer`); }, 5000) };
    toast(`${label} goes out in 5 seconds`, { label: "Cancel", ms: 5000, run: cancelSend });
    render();
  }
  function cancelSend() { if (!S.sending) return; clearTimeout(S.sending.timer); S.sending = null; toast("Cancelled. No email was sent."); render(); }
  async function runOrder(input, done) {
    try { await call("update_order", input); toast(done); } catch (error) { toast(error.message); }
    await refresh();
  }

  function closeEditor() {
    clearTimeout(typing);
    const a = document.activeElement; S.closing = true;
    if (a?.closest?.(".edit")) commit(a);
    S.closing = false;
    const back = S.editing;
    S.editing = null; S.addOption = null; S.foodWait = null;
    if (S.draft?.saving) toast("Saving the new product…");
    else if (S.draft && (S.draft.name || S.draft.options[0].priceCents || S.draft.options[0].image)) toast("Draft kept. Open it again with “Continue the new product”.");
    else S.draft = null;
    render();
    (document.querySelector(`[data-edit="${CSS.escape(back || "")}"]`) || $("#add"))?.focus();
  }

  // ---------- Events ----------
  document.addEventListener("click", async (e) => {
    if (e.target.id === "scrim") return closeEditor();
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "toastact") { const act = toast.action; $("#toast").hidden = true; act?.run(); return; }
    if (b.dataset.tab) { S.tab = b.dataset.tab; S.editing = null; history.replaceState(null, "", "#" + b.dataset.tab); render(); }
    else if (b.id === "signout") { await fetch(API + "?action=logout", { method: "POST", credentials: "same-origin" }); S.signedIn = false; S.data = null; S.history = []; render(); }
    else if (b.dataset.undo) undoLast();
    else if (b.dataset.pf) { S.pf = b.dataset.pf; S.shown = 25; render(); }
    else if (b.dataset.of) { S.ofilter = b.dataset.of; S.doneShown = 20; render(); }
    else if (b.id === "cancelsend") cancelSend();
    else if (b.id === "hideproblem") { try { await call("clear_publish_problem"); } catch (error) { toast(error.message); } await refresh(); }
    else if (b.dataset.order) {
      const id = b.dataset.order, action = b.dataset.a, input = { orderId: id, action };
      if (S.sending) return toast("Wait for the other email to go first.");
      if (action === "shipped") {
        const trk = document.querySelector(`[data-trk="${CSS.escape(id)}"]`), car = document.querySelector(`[data-car="${CSS.escape(id)}"]`);
        if (!/^[A-Za-z0-9 -]{5,100}$/.test(trk.value.trim())) { fieldError(trk, "Enter the tracking number first."); trk.focus(); return; }
        Object.assign(input, { tracking: trk.value.trim(), carrier: car.value.trim() || "USPS" });
      }
      sendOrder(input);
    }
    else if (b.dataset.step) {
      const { p, o } = option(b.dataset.step); if (!o) return;
      const step = Number(b.dataset.d);
      changeCount(o, p, (now) => Math.max(0, now + step));
    }
    else if (b.dataset.edit) { S.editing = b.dataset.edit; S.addOption = null; S.foodWait = null; render(); if (!touch) setTimeout(() => $("#price, #name")?.focus(), 0); else $("#close")?.focus(); }
    else if (b.id === "close") closeEditor();
    else if (b.id === "more") { S.shown += 25; render(); }
    else if (b.id === "moredone") { S.doneShown += 20; render(); }
    else if (b.id === "add") { S.draft ||= blankDraft(); S.editing = "new"; render(); if (!touch) setTimeout(() => $("#price")?.focus(), 0); }
    else if (b.id === "addopt") { S.addOption = { productId: S.editing, name: "", image: "" }; render(); setTimeout(() => $(product(S.editing)?.options.length === 1 && unnamed(product(S.editing).options[0]) ? "[data-oname='0']" : "#newoptname")?.focus(), 0); }
    else if (b.id === "testmail") {
      const id = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
      try { await call("send_test_emails", { attemptId: id }); toast("Sample emails sent to the team inbox"); } catch (error) { toast(error.message); }
    }
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && S.editing) { e.preventDefault(); closeEditor(); }
    // Keep the keyboard inside the open editor.
    if (e.key === "Tab" && S.editing) {
      const items = [...document.querySelectorAll(".edit button, .edit input, .edit select, .edit textarea")].filter((x) => !x.disabled && x.offsetParent !== null);
      if (!items.length) return;
      if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items[items.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === items[items.length - 1]) { e.preventDefault(); items[0].focus(); }
    }
  });
  document.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (e.target.id !== "login") return;
    const pw = $("#pw"), button = e.target.querySelector("button");
    button.disabled = true;
    const response = await fetch(API + "?action=login", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw.value }) }).catch(() => null);
    const body = await response?.json().catch(() => ({}));
    button.disabled = false;
    if (!response?.ok) { $("#loginerr").textContent = body?.error || "Could not sign in. Check the connection and try again."; pw.select(); return; }
    S.signedIn = true; await start();
  });
  const textField = (t) => t.closest(".edit") && t.matches("input:not([type=file]):not([type=checkbox]):not([data-count]),textarea");
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "pq") { S.pq = t.value; S.shown = 25; const pos = t.selectionStart; render(); const n = $("#pq"); n.focus(); n.setSelectionRange(pos, pos); return; }
    if (t.dataset.trk) fieldError(t, "");
    if (t.id === "newoptname") { S.addOption.name = t.value; return; }
    // Prices save when you leave the field; text also after 3 quiet seconds.
    if (S.editing !== "new" && textField(t) && t.id !== "price" && t.dataset.oprice === undefined) { clearTimeout(typing); typing = setTimeout(() => commit(t), 3000); }
    if (S.editing === "new" && textField(t)) commitDraft(t, false);
  });
  document.addEventListener("focusout", (e) => {
    if (S.drawing || S.closing) return;
    const t = e.target;
    if (t.id === "newoptname") { saveNewOption(); return; }
    if (textField(t)) { clearTimeout(typing); commit(t); }
  });
  async function saveNewOption() {
    const a = S.addOption; if (!a || !a.name.trim() || !a.image || a.saving) return;
    const p = product(a.productId);
    const first = p.options.length === 1 && unnamed(p.options[0]) ? $("[data-oname='0']")?.value.trim() : null;
    if (first === "") return toast("Name the first option too, then the new one is saved.");
    a.saving = true;
    try {
      const changes = { addOptions: [{ name: a.name.trim(), image: a.image }], ...(first ? { options: [{ optionId: p.options[0].optionId, name: first }] } : {}) };
      const result = await call("update_product", { productId: a.productId, changes });
      remember(`option ${a.name.trim()}`, () => call("undo_change", { changeId: result.changeId }), result.changeId);
      S.addOption = null; await load(); render();
      toast("Option saved. Now enter its Boulevard count.");
    } catch (error) { a.saving = false; toast("Not saved. " + error.message); }
  }
  document.addEventListener("change", async (e) => {
    if (S.drawing) return; // a field removed by a redraw is not a change
    const t = e.target;
    if (t.dataset.bv) {
      const id = t.dataset.bv, entered = t.checked;
      try {
        await call("mark_sale_entered_in_boulevard", { orderId: id, entered });
        toast(entered ? "Marked as entered in Boulevard" : "Marked as not entered in Boulevard");
      } catch (error) { t.checked = !entered; toast(error.message); }
      return refresh();
    }
    if (t.dataset.count) {
      const { p, o } = option(t.dataset.count); if (!o) return;
      const n = Number(t.value.trim());
      if (!Number.isInteger(n) || n < 0 || n > 9999 || t.value.trim() === "") { toast("Not saved. Enter a whole number from 0 to 9999."); t.value = o.boulevardCount ?? ""; return; }
      return changeCount(o, p, n);
    }
    if (t.dataset.keep) {
      const { p, o } = option(t.dataset.keep); if (!o) return;
      return setStock({ optionId: o.optionId, sellLastUnit: t.checked }, t.checked ? `${p.name}: last one sells online too` : `${p.name}: keeping 1 back again`, { optionId: o.optionId, sellLastUnit: !t.checked });
    }
    if (t.dataset.photo !== undefined && t.files?.[0]) {
      const i = +t.dataset.photo;
      try {
        const photo = await upload(t.files[0]);
        if (S.editing === "new") { S.draft.options[i].image = photo.image; S.draft.options[i].imageUrl = photo.imageUrl; render(); return commitDraft($("#name")); }
        const o = product(S.editing).options[i];
        await saveProduct({ options: [{ optionId: o.optionId, image: photo.image }] }, "photo");
      } catch (error) { toast(error.message); }
      return;
    }
    if (t.id === "newoptphoto" && t.files?.[0]) {
      try { const photo = await upload(t.files[0]); S.addOption.image = photo.image; render(); await saveNewOption(); } catch (error) { toast(error.message); }
      return;
    }
    if (t.id === "cat") {
      if (S.editing === "new") { S.draft.category = t.value; render(); return commitDraft($("#name")); }
      const p = product(S.editing);
      if (t.value === "Pantry" && p.category !== "Pantry") { S.foodWait = { productId: p.productId }; render(); return; }
      S.foodWait = null;
      if (t.value !== p.category) await saveProduct({ category: t.value }, `category ${t.value}`);
      return;
    }
    if (t.id === "food") {
      if (!t.value) return;
      if (S.editing === "new") { S.draft.foodTaxType = t.value; return commitDraft($("#name")); }
      const changes = S.foodWait ? { category: "Pantry", foodTaxType: t.value } : { foodTaxType: t.value };
      S.foodWait = null;
      await saveProduct(changes, "food type");
    }
  });
  addEventListener("beforeunload", (e) => { if (S.sending) e.preventDefault(); });
  addEventListener("hashchange", () => { const h = location.hash.slice(1); if (["orders", "products"].includes(h)) { S.tab = h; render(); } });
  // Saves a field that is still being typed in before the page closes.
  addEventListener("pagehide", () => { const a = document.activeElement; if (a?.closest?.(".edit")) commit(a); });

  // ---------- Start ----------
  async function start() {
    render();
    try { await load(); } catch (error) { $("#app").innerHTML = `<p class="empty">${esc(error.message)}</p>`; return; }
    const h = location.hash.slice(1);
    S.tab = ["orders", "products"].includes(h) ? h : badge() ? "orders" : "products";
    render();
  }
  setInterval(bar, 1000);
  setInterval(() => { if (S.signedIn && S.data && document.visibilityState === "visible" && !S.saving && !S.sending) refresh(); }, 20000);
  fetch(API + "?action=me", { credentials: "same-origin" }).then((r) => r.json()).then((me) => {
    S.signedIn = Boolean(me.signedIn);
    if (S.signedIn) start(); else render();
  }).catch(() => { $("#app").innerHTML = '<p class="empty">The staff page could not load. Check the connection and reload the page.</p>'; });
})();
