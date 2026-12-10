// Staff page (admin.html): orders, products and stock.
//
// The page talks only to /.netlify/functions/shop-admin, and every change is
// one of the shop tools in netlify/lib/shop-admin.mjs (the same tools Codex
// and Claude use). Nothing private is kept in the browser: the sign-in is an
// HttpOnly cookie.
//
// Saving: there is no Save button.
//   - Stock counts and order steps are live at once.
//   - Product edits save at once and go live 2 quiet minutes later. The status
//     strip shows "Saved · goes live in 1:40", then "Going live", then "live".
//   - A value that is not valid is not saved: the field shows a red message.
(() => {
  const API = "/.netlify/functions/shop-admin";
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const money = (c) => "$" + (c / 100).toFixed(2);
  const S = { signedIn: null, data: null, syncedAt: 0, tab: "orders", ofilter: "todo", pf: "all", pq: "", shown: 25, editing: null, draft: null, history: [], saving: 0, drawing: false, foodWait: null };
  let typing;

  // ---------- Server ----------
  async function call(tool, input = {}) {
    S.saving++; bar();
    try {
      const response = await fetch(API, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tool, input }) });
      const body = await response.json().catch(() => ({}));
      if (response.status === 401) { S.signedIn = false; render(); throw new Error("Please sign in again."); }
      if (!response.ok) throw new Error(body.error || "Something went wrong. Please try again.");
      return body.result;
    } finally { S.saving--; bar(); }
  }
  async function load() {
    S.data = await call("dashboard");
    S.syncedAt = Date.now();
    const waiting = new Set(S.data.publish.waitingChanges.map((c) => c.id));
    S.history = S.history.filter((h) => !h.changeId || waiting.has(h.changeId));
  }
  // Refreshes the page without moving the cursor out of a field.
  async function refresh() {
    try { await load(); } catch (error) { return toast(error.message); }
    const active = document.activeElement;
    if (active && active.matches("input,textarea,select") && active.id !== "pq") return bar();
    render();
  }
  const products = () => S.data?.products || [];
  const product = (id) => products().find((p) => p.productId === id);

  // ---------- Feedback ----------
  function toast(text) {
    const el = $("#toast"); el.textContent = text; el.hidden = false;
    clearTimeout(toast.timer); toast.timer = setTimeout(() => { el.hidden = true; }, 3200);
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
    if (p.problem && p.status !== "live") return { cls: "bad", text: "Saved, not live yet. We will try again." };
    if (p.status === "waiting") {
      const left = Math.max(0, Math.ceil(p.secondsUntilLive - (Date.now() - S.syncedAt) / 1000));
      return left ? { cls: "wait", text: `Saved · goes live in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}` } : { cls: "go", text: "Going live · about 2 minutes" };
    }
    if (p.status === "publishing") return { cls: "go", text: "Going live · about 1 minute" };
    return { cls: "", text: "Everything is saved and live" };
  }
  function bar() {
    const { cls, text } = barState();
    for (const el of document.querySelectorAll(".save")) {
      el.className = "save " + cls;
      el.innerHTML = `<span class="dot" aria-hidden="true"></span><b>${esc(text)}</b>` + (S.history.length ? '<button class="lnk" data-undo="1">Undo</button>' : '<span style="width:8px"></span>');
    }
  }

  // ---------- Pages ----------
  const todo = () => (S.data?.orders || []).filter((o) => ["new", "ready"].includes(o.status)).length;
  function render() { S.drawing = true; try { draw(); } finally { S.drawing = false; } }
  function draw() {
    const app = $("#app");
    if (S.signedIn === false) {
      app.innerHTML = `<form class="login" id="login"><h1>Staff sign-in</h1><p class="note">For Areté staff only. You stay signed in for 12 hours on this device.</p><div class="f"><label for="pw">Staff password</label><input class="in" id="pw" type="password" autocomplete="current-password" required></div><p class="err" id="loginerr" role="alert"></p><button class="btn">Sign in</button></form>`;
      return;
    }
    if (!S.data) { app.innerHTML = '<p class="empty">Loading the staff page…</p>'; return; }
    const t = S.tab;
    app.innerHTML = `<header class="top"><div class="bar"><span class="brand">Areté staff</span>
    <nav class="tabs" role="tablist">${[["orders", "Orders"], ["products", "Products"]].map(([k, l]) => `<button class="tab" role="tab" data-tab="${k}" aria-selected="${t === k}">${l}${k === "orders" && todo() ? `<span class="badge" aria-label="${todo()} to do">${todo()}</span>` : ""}</button>`).join("")}</nav>
    <div class="save" role="status"></div><button class="lnk signout" id="signout">Sign out</button></div></header>
    <main>${t === "orders" ? ordersPage() : productsPage()}</main>${editor()}`;
    bar();
  }

  // ---------- Orders ----------
  function ordersPage() {
    const all = S.data.orders;
    const list = all.filter((o) => S.ofilter === "todo" ? ["new", "ready"].includes(o.status) : !["new", "ready"].includes(o.status));
    const shown = S.ofilter === "todo" ? list.slice().reverse() : list;
    return `<div class="head"><div><h1>Orders</h1><p>${S.data.ordersProblem ? "" : todo() ? `${todo()} to pack or hand over, oldest first.` : "Nothing waiting. Nice work."}</p></div>
    <div class="seg" role="group" aria-label="Show"><button data-of="todo" aria-pressed="${S.ofilter === "todo"}">To do</button><button data-of="done" aria-pressed="${S.ofilter === "done"}">Done</button></div></div>
    ${S.data.ordersProblem ? `<p class="problem">${esc(S.data.ordersProblem)}</p>` : ""}
    ${S.data.testEmailsAvailable ? '<p class="sample">Test shop. <button class="lnk" id="testmail">Send the sample emails to the team inbox</button></p>' : ""}
    <div class="cards">${shown.length ? shown.map(card).join("") : `<p class="empty">${S.ofilter === "todo" ? "No orders to do." : "No finished orders yet."}</p>`}</div>`;
  }
  function address(a) { return a ? [a.line1, a.line2, a.city && `${a.city}, ${a.state || ""} ${a.postal_code || ""}`.trim()].filter(Boolean).join(", ") : ""; }
  function card(o) {
    const pickup = o.fulfillment === "pickup";
    const st = { new: "New", ready: "Ready for pickup", shipped: "Shipped", collected: "Collected" }[o.status] || o.status;
    const id = esc(o.orderId);
    let act = "";
    if (o.status === "new" && pickup) act = `<button class="btn" data-order="${id}" data-a="ready">Email: ready for pickup</button>`;
    if (o.status === "ready") act = `<button class="btn" data-order="${id}" data-a="collected">Mark as collected</button>`;
    if (o.status === "new" && !pickup) act = `<div class="row"><input class="in" data-car="${id}" placeholder="Carrier" value="USPS" aria-label="Carrier"><input class="in" data-trk="${id}" placeholder="Tracking number" aria-label="Tracking number"></div><button class="btn" data-order="${id}" data-a="shipped">Email shipping confirmation</button>`;
    const sent = Object.entries(o.emails || {}).map(([k, v]) => `${{ owner: "Your notice", receipt: "Receipt", ready: "Pickup email", shipped: "Shipping email" }[k] || k}: ${v.status === "sent" ? "sent" : "not sent yet"}`).join(" · ");
    const placed = new Date(o.placedAt);
    return `<article class="card"><div class="kind"><strong>${pickup ? "Pickup" : "Ship"}</strong><span class="st ${o.status === "new" ? "new" : ""}">${esc(st)}</span></div>
    <ul class="items">${o.items.map((x) => `<li>${x.imageUrl ? `<img src="${esc(x.imageUrl)}" alt="">` : '<span class="thumb"></span>'}<span><span class="q">${x.quantity} ×</span> ${esc(x.name)}${x.option ? ` · ${esc(x.option)}` : ""}</span></li>`).join("")}</ul>
    ${act ? `<div class="act">${act}</div>` : ""}
    ${o.canMarkEnteredInBoulevard ? `<label class="check"><input type="checkbox" data-bv="${id}" ${o.enteredInBoulevard ? "checked" : ""}> Entered in Boulevard</label>` : ""}
    ${o.tracking ? `<p class="note">${esc(o.carrier)} · ${esc(o.tracking)}</p>` : ""}
    <div class="meta"><span>${esc(o.customerName)}</span><span>${esc(placed.toLocaleDateString("en-US", { month: "short", day: "numeric" }))}, ${esc(placed.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }))} · #${esc(o.reference)}</span></div>
    <details><summary>Details</summary><p>${esc(o.email)}</p>${o.address ? `<p>${esc(address(o.address))}</p>` : ""}${sent ? `<p>${esc(sent)}</p>` : ""}<p>Total ${money(o.totalCents)}</p></details></article>`;
  }

  // ---------- Products ----------
  const studio = (p) => (p.shopRule || "").startsWith("Studio");
  const soldOut = (p) => !studio(p) && p.liveOnSite && p.options.every((o) => o.online === 0);
  function productsPage() {
    const q = S.pq.toLowerCase().trim();
    const all = products();
    const list = all.filter((p) => (!q || [p.name, p.brand, p.category, ...p.options.map((o) => o.name + " " + o.sku)].join(" ").toLowerCase().includes(q)) && (S.pf !== "sold" || soldOut(p)));
    return `<div class="head"><div><h1>Products</h1><p>Everything saves by itself. Stock changes are live at once. Other changes go live 2 minutes after you stop typing.</p></div>
    <div class="tools"><input type="search" id="pq" placeholder="Search ${all.length} products" aria-label="Search products" value="${esc(S.pq)}" style="width:240px"><button class="btn" id="add">Add a product</button></div></div>
    <div class="rule"><strong>Online shows the Boulevard count minus 1.</strong><span class="note">Chat sends the Boulevard counts after each Faire order. 3 in Boulevard shows 2 online; 1 shows 0 online.</span></div>
    ${S.data.publish.problem ? `<p class="problem">${esc(S.data.publish.problem)}</p>` : ""}
    <div class="tools" style="margin-bottom:14px"><div class="seg" role="group" aria-label="Show"><button data-pf="all" aria-pressed="${S.pf !== "sold"}">All</button><button data-pf="sold" aria-pressed="${S.pf === "sold"}">Sold out online (${all.filter(soldOut).length})</button></div></div>
    <div class="plist">${list.slice(0, S.shown).map(row).join("") || '<p class="empty">No product matches that search.</p>'}</div>
    ${list.length > S.shown ? `<button class="pill more" id="more">Show ${Math.min(25, list.length - S.shown)} more of ${list.length - S.shown}</button>` : ""}`;
  }
  function row(p) {
    const prices = [...new Set(p.options.map((o) => o.priceCents))];
    const range = prices.length > 1 ? money(Math.min(...prices)) + "–" + money(Math.max(...prices)) : money(prices[0]);
    const rule = p.shopRule ? " · " + p.shopRule.split(":")[0] : "";
    const state = studio(p) ? "Studio only" : !p.liveOnSite ? "Not live yet" : soldOut(p) ? "Sold out online" : p.options.reduce((a, o) => a + o.online, 0) + " online";
    return `<button class="prow" data-edit="${esc(p.productId)}"><img class="thumb" src="${esc(p.options[0].imageUrl)}" alt=""><span>${esc(p.name)}<small>${esc(p.brand)} · ${esc(p.category)}${p.options.length > 1 ? ` · ${p.options.length} options` : ""}${esc(rule)}</small></span><span class="price">${range}<small class="${soldOut(p) ? "out" : ""}">${state}</small></span></button>`;
  }
  function stockRow(p, o) {
    const id = esc(o.optionId), extra = [];
    if (o.inCheckoutNow) extra.push(`<span class="tag">−${o.inCheckoutNow} in a checkout now</span>`);
    if (o.paidNotInBoulevard) extra.push(`<span class="tag">−${o.paidNotInBoulevard} paid online, not yet in Boulevard</span>`);
    if (!studio(p)) extra.push(`<label class="sw"><input type="checkbox" data-keep="${id}" ${o.sellLastUnit ? "checked" : ""}> Sell the last one online too</label>`);
    extra.push(`<span>${o.countedAt ? `Updated ${esc(new Date(o.countedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }))}${o.countedBy ? ` by ${esc(o.countedBy)}` : ""}` : "No Boulevard count yet"}</span>`);
    return `<div class="srow"><img class="thumb" src="${esc(o.imageUrl)}" alt=""><div class="nm">${p.options.length > 1 ? esc(o.name) : "In Boulevard"}<small>Boulevard count</small></div>
    <div class="step"><button data-step="${id}" data-d="-1" aria-label="One less">−</button><input inputmode="numeric" data-count="${id}" value="${o.boulevardCount ?? ""}" placeholder="0" aria-label="Boulevard count for ${esc(p.name)} ${esc(o.name)}"><button data-step="${id}" data-d="1" aria-label="One more">+</button></div>
    <div class="on ${o.online ? "" : "zero"}">${studio(p) ? "<span>Studio only</span>" : `<b>${o.online}</b><span>online</span>`}</div>
    <div class="extra">${extra.join("")}</div></div>`;
  }
  // A new product is a draft in this page until it has a name, price and photo.
  const blankDraft = () => ({ productId: null, name: "", brand: "", description: "", category: "Self-care", foodTaxType: null, shopRule: null, liveOnSite: false, options: [{ optionId: "draft", name: "", sku: "", priceCents: 0, image: "", imageUrl: "" }] });
  function draftMissing(d) { return [!d.name.trim() && "a name", !d.options[0].priceCents && "a price", !d.options[0].image && "a photo", !d.brand.trim() && "a brand", d.category === "Pantry" && !d.foodTaxType && "a food type"].filter(Boolean); }
  function draftText(d) { const m = draftMissing(d); return m.length ? `Draft. It is saved after you add ${m.join(", ").replace(/, ([^,]*)$/, " and $1")}.` : "Saving…"; }
  const slugify = (s) => s.toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-");

  function editor() {
    const isNew = S.editing === "new";
    const p = isNew ? S.draft : product(S.editing);
    if (!p) return "";
    const same = new Set(p.options.map((o) => o.priceCents)).size <= 1;
    const cat = S.foodWait?.productId === p.productId && !isNew ? "Pantry" : p.category;
    return `<aside class="edit" aria-label="Edit product"><div class="ehead"><div class="et"><h2>${isNew ? "New product" : esc(p.name)}</h2><div class="save" aria-hidden="true"></div></div><button class="close" id="close" aria-label="Close">×</button></div><div class="form">
    ${isNew ? `<p class="draft" id="drafttext">${draftText(p)}</p>` : !p.liveOnSite ? '<p class="draft">Saved. It shows on the site with your other changes.</p>' : ""}
    ${same ? `<div class="f" id="fprice"><label for="price">Price</label><div class="money"><span>$</span><input class="in" id="price" inputmode="decimal" value="${p.options[0].priceCents ? (p.options[0].priceCents / 100).toFixed(2) : ""}"></div><span class="err" role="alert"></span></div>` : ""}
    <div class="f"><label for="name">Name</label><input class="in" id="name" maxlength="120" value="${esc(p.name)}"><span class="err" role="alert"></span></div>
    <section class="stockbox" aria-label="Stock"><div class="sh"><span>Stock</span><small>Live at once · online = Boulevard count minus 1</small></div>${isNew ? '<p class="note" style="padding:12px 14px">It shows 0 online until it has a Boulevard count.</p>' : p.options.map((o) => stockRow(p, o)).join("")}</section>
    <div class="f"><span class="lab">${p.options.length > 1 ? "Options and photos" : "Photo"}</span><div class="opts">${p.options.map((o, i) => `<div class="opt"><img src="${esc(o.imageUrl)}" alt="">${optionFields(p, o, i, same, isNew)}<label class="up">${o.image ? "Replace photo" : "Add photo"}<input type="file" accept="image/jpeg,image/png,image/webp" data-photo="${i}"></label></div>`).join("")}</div>
    ${isNew ? "" : S.addOption?.productId === p.productId ? `<div class="addopt"><input class="in" id="newoptname" placeholder="New option name, for example Blue" aria-label="New option name" value="${esc(S.addOption.name)}"><label class="up">${S.addOption.image ? "Photo added" : "Add its photo"}<input type="file" accept="image/jpeg,image/png,image/webp" id="newoptphoto"></label><span class="note">The option is saved when it has a name and a photo.</span></div>` : '<button class="pill" id="addopt" style="justify-self:start">Add an option</button>'}</div>
    <div class="f"><label for="desc">Description</label><textarea id="desc" rows="5" maxlength="3000">${esc(p.description)}</textarea><span class="err" role="alert"></span></div>
    <div class="f"><label for="cat">Category</label><select id="cat">${S.data.categories.map((c) => `<option ${c === cat ? "selected" : ""}>${esc(c)}</option>`).join("")}</select></div>
    ${cat === "Pantry" ? `<div class="f"><label for="food">Food type (for sales tax)</label><select id="food"><option value="">Choose…</option>${Object.entries(S.data.foodTaxTypes).map(([k, v]) => `<option value="${k}" ${k === p.foodTaxType ? "selected" : ""}>${esc(v)}</option>`).join("")}</select>${S.foodWait && !isNew ? '<span class="err">Not saved yet. Choose the food type to move it to Pantry.</span>' : ""}</div>` : ""}
    <div class="f"><label for="brandin">Brand</label><input class="in" id="brandin" maxlength="80" value="${esc(p.brand)}"><span class="err" role="alert"></span></div>
    <div class="locked"><span>Web address</span><b>floatarete.com/shop/${esc(isNew ? slugify(p.name || "new-product") : p.webAddress.split("/shop/")[1])}</b><span>${isNew ? "Made from the name. It cannot change after the product is live." : "Locked. Links and order records use it."}</span></div>
    ${p.shopRule ? `<div class="locked"><span>Shop rule</span><b>${esc(p.shopRule)}</b><span>Locked by the shop rules.</span></div>` : ""}
    </div></aside>`;
  }
  function optionFields(p, o, i, same, isNew) {
    const name = p.options.length > 1 || isNew ? `<input class="in" data-oname="${i}" maxlength="60" value="${esc(o.name)}" aria-label="Option name" placeholder="Option name, for example Blue (optional)">` : "";
    const price = same ? "" : `<div class="money" style="margin-top:6px"><span>$</span><input class="in" data-oprice="${i}" inputmode="decimal" value="${(o.priceCents / 100).toFixed(2)}" aria-label="Price for ${esc(o.name)}"></div>`;
    const sku = o.sku ? `<small>SKU ${esc(o.sku)}</small>` : isNew ? `<input class="in" data-osku="${i}" maxlength="64" value="" aria-label="SKU" placeholder="SKU from Boulevard (optional)" style="margin-top:6px">` : "";
    return `<div>${name}${price}${sku}<span class="err" role="alert"></span></div>`;
  }

  // ---------- Saving ----------
  function parsePrice(s) { const n = Math.round(parseFloat(String(s).replace(/[$,\s]/g, "")) * 100); return Number.isFinite(n) && n >= 50 && n <= 100000 ? n : null; }
  function fieldError(input, text) {
    const box = input.closest(".f") || input.closest(".opt");
    box?.classList.toggle("bad", Boolean(text));
    const err = box?.querySelector(".err"); if (err) err.textContent = text || "";
  }
  async function saveProduct(changes, label, input) {
    const productId = S.editing;
    try {
      const result = await call("update_product", { productId, changes });
      if (input) fieldError(input, "");
      remember(label, () => call("undo_change", { changeId: result.changeId }), result.changeId);
      await refresh();
    } catch (error) { if (input) fieldError(input, "Not saved. " + error.message); else toast(error.message); }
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
      if (t.id === "price") { if (p.options.every((o) => o.priceCents === cents)) return; return saveProduct({ priceCents: cents }, `Price changed to ${money(cents)}`, t); }
      const o = p.options[+t.dataset.oprice]; if (o.priceCents === cents) return;
      return saveProduct({ options: [{ optionId: o.optionId, priceCents: cents }] }, `Price of ${o.name} changed`, t);
    }
    const text = { name: ["name", "Name"], desc: ["description", "Description"], brandin: ["brand", "Brand"] }[t.id];
    if (text) {
      const [field, label] = text;
      if (value.trim() === (p[field] || "").trim()) return fieldError(t, "");
      if (field !== "description" && !value.trim()) return fieldError(t, `Not saved. ${label} cannot be empty.`);
      return saveProduct({ [field]: value }, `${label} changed`, t);
    }
    if (t.dataset.oname !== undefined) {
      const o = p.options[+t.dataset.oname];
      if (value.trim() === o.name || !value.trim()) return fieldError(t, value.trim() ? "" : "Not saved. An option needs a name.");
      return saveProduct({ options: [{ optionId: o.optionId, name: value }] }, "Option renamed", t);
    }
  }
  async function commitDraft(t) {
    const d = S.draft; if (!d) return;
    if (t.id === "price") { const cents = parsePrice(t.value); if (cents === null && t.value.trim()) return fieldError(t, "Not saved. Enter a price from $0.50 to $1,000."); fieldError(t, ""); for (const o of d.options) o.priceCents = cents || 0; }
    if (t.id === "name") d.name = t.value;
    if (t.id === "brandin") d.brand = t.value;
    if (t.id === "desc") d.description = t.value;
    if (t.dataset.oname !== undefined) d.options[+t.dataset.oname].name = t.value;
    if (t.dataset.osku !== undefined) d.options[+t.dataset.osku].sku = t.value;
    const note = $("#drafttext"); if (note) note.textContent = draftText(d);
    const web = $(".locked b"); if (web) web.textContent = "floatarete.com/shop/" + slugify(d.name || "new-product");
    if (draftMissing(d).length || d.saving) return;
    d.saving = true;
    try {
      const result = await call("create_product", { name: d.name, brand: d.brand, description: d.description, category: d.category, ...(d.category === "Pantry" ? { foodTaxType: d.foodTaxType } : {}), options: d.options.map((o) => ({ name: o.name, priceCents: o.priceCents, image: o.image, ...(o.sku.trim() ? { sku: o.sku.trim() } : {}) })) });
      remember(`New product ${d.name}`, () => call("undo_change", { changeId: result.changeId }).then(() => { if (S.editing === result.productId) S.editing = null; }), result.changeId);
      S.draft = null; S.editing = result.productId;
      toast("Saved. It goes live with your other changes.");
      await load(); render();
    } catch (error) { d.saving = false; const note = $("#drafttext"); if (note) note.textContent = "Not saved. " + error.message; }
  }
  async function setStock(item, label, undoItem) {
    try {
      await call("set_stock", { items: [item] });
      remember(label, () => call("set_stock", { items: [undoItem] }));
      toast(label + " · live now");
    } catch (error) { toast(error.message); }
    await refresh();
  }
  const option = (id) => { for (const p of products()) for (const o of p.options) if (o.optionId === id) return { p, o }; return {}; };

  // Photos are made smaller in the browser (longest side 1600 px) before upload.
  async function shrink(file) {
    if (file.size > 25 * 1024 * 1024) throw new Error("That photo is too large. Choose one under 25 MB.");
    const bitmap = await createImageBitmap(file).catch(() => { throw new Error("That file is not a photo this page can read. Use a JPEG or PNG."); });
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((done) => canvas.toBlob(done, "image/jpeg", 0.85));
    const data = await new Promise((done) => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsDataURL(blob); });
    return String(data).split(",")[1];
  }
  async function upload(file) { toast("Uploading the photo…"); return call("upload_photo", { base64: await shrink(file) }); }

  // ---------- Events ----------
  document.addEventListener("click", async (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.tab) { S.tab = b.dataset.tab; S.editing = null; history.replaceState(null, "", "#" + b.dataset.tab); render(); }
    else if (b.id === "signout") { await fetch(API + "?action=logout", { method: "POST", credentials: "same-origin" }); S.signedIn = false; S.data = null; S.history = []; render(); }
    else if (b.dataset.undo) undoLast();
    else if (b.dataset.pf) { S.pf = b.dataset.pf; S.shown = 25; render(); }
    else if (b.dataset.of) { S.ofilter = b.dataset.of; render(); }
    else if (b.dataset.order) {
      const id = b.dataset.order, action = b.dataset.a, input = { orderId: id, action };
      if (action === "shipped") {
        const trk = document.querySelector(`[data-trk="${CSS.escape(id)}"]`), car = document.querySelector(`[data-car="${CSS.escape(id)}"]`);
        if (!/^[A-Za-z0-9 -]{5,100}$/.test(trk.value.trim())) { toast("Enter the tracking number first"); trk.focus(); return; }
        Object.assign(input, { tracking: trk.value.trim(), carrier: car.value.trim() || "USPS" });
      }
      b.disabled = true;
      try { await call("update_order", input); toast(action === "collected" ? "Marked as collected" : "Email sent to the customer"); } catch (error) { toast(error.message); }
      await refresh();
    }
    else if (b.dataset.step) {
      const { p, o } = option(b.dataset.step); if (!o) return;
      const before = o.boulevardCount ?? 0, after = Math.max(0, before + Number(b.dataset.d));
      if (after !== before) setStock({ optionId: o.optionId, boulevardCount: after }, `${p.name}: Boulevard count ${after}`, { optionId: o.optionId, boulevardCount: before });
    }
    else if (b.dataset.edit) { S.editing = b.dataset.edit; S.addOption = null; S.foodWait = null; render(); setTimeout(() => $("#price, #name")?.focus(), 0); }
    else if (b.id === "close") { clearTimeout(typing); const a = document.activeElement; S.closing = true; if (a?.closest?.(".edit")) await commit(a); S.closing = false; S.editing = null; S.draft = null; S.addOption = null; S.foodWait = null; render(); }
    else if (b.id === "more") { S.shown += 25; render(); }
    else if (b.id === "add") { S.draft = blankDraft(); S.editing = "new"; render(); setTimeout(() => $("#price")?.focus(), 0); }
    else if (b.id === "addopt") { S.addOption = { productId: S.editing, name: "", image: "" }; render(); setTimeout(() => $("#newoptname")?.focus(), 0); }
    else if (b.id === "testmail") {
      const id = [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, "0")).join("");
      try { await call("send_test_emails", { attemptId: id }); toast("Sample emails sent to the team inbox"); } catch (error) { toast(error.message); }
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
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "pq") { S.pq = t.value; S.shown = 25; const pos = t.selectionStart; render(); const n = $("#pq"); n.focus(); n.setSelectionRange(pos, pos); return; }
    if (t.id === "newoptname") { S.addOption.name = t.value; clearTimeout(typing); typing = setTimeout(saveNewOption, 1000); return; }
    if (t.closest(".edit") && t.matches("input:not([type=file]):not([type=checkbox]):not([data-count]),textarea")) { clearTimeout(typing); typing = setTimeout(() => commit(t), 1000); }
  });
  document.addEventListener("focusout", (e) => {
    if (S.drawing || S.closing) return;
    const t = e.target;
    if (t.id === "newoptname") { clearTimeout(typing); saveNewOption(); return; }
    if (t.closest?.(".edit") && t.matches("input:not([type=file]):not([type=checkbox]):not([data-count]),textarea")) { clearTimeout(typing); commit(t); }
  });
  async function saveNewOption() {
    const a = S.addOption; if (!a || !a.name.trim() || !a.image || a.saving) return;
    a.saving = true;
    try {
      const result = await call("update_product", { productId: a.productId, changes: { addOptions: [{ name: a.name.trim(), image: a.image }] } });
      remember(`Option ${a.name.trim()} added`, () => call("undo_change", { changeId: result.changeId }), result.changeId);
      S.addOption = null; await load(); render();
    } catch (error) { a.saving = false; toast("Not saved. " + error.message); }
  }
  document.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.dataset.bv) {
      const id = t.dataset.bv, entered = t.checked;
      try {
        await call("mark_sale_entered_in_boulevard", { orderId: id, entered });
        remember(entered ? "Marked as entered in Boulevard" : "Unmarked", () => call("mark_sale_entered_in_boulevard", { orderId: id, entered: !entered }));
        toast(entered ? "Marked as entered in Boulevard" : "Marked as not entered in Boulevard");
      } catch (error) { t.checked = !entered; toast(error.message); }
      return refresh();
    }
    if (t.dataset.count) {
      const { p, o } = option(t.dataset.count); if (!o) return;
      const n = Number(t.value.trim());
      if (!Number.isInteger(n) || n < 0 || n > 9999 || t.value.trim() === "") { toast("Not saved. Enter a whole number from 0 to 9999."); t.value = o.boulevardCount ?? ""; return; }
      if (n !== o.boulevardCount) setStock({ optionId: o.optionId, boulevardCount: n }, `${p.name}: Boulevard count ${n}`, o.boulevardCount === null ? { optionId: o.optionId, boulevardCount: 0 } : { optionId: o.optionId, boulevardCount: o.boulevardCount });
      return;
    }
    if (t.dataset.keep) {
      const { p, o } = option(t.dataset.keep); if (!o) return;
      return setStock({ optionId: o.optionId, sellLastUnit: t.checked }, t.checked ? `${p.name}: last one sold online too` : `${p.name}: keeping 1 back again`, { optionId: o.optionId, sellLastUnit: !t.checked });
    }
    if (t.dataset.photo !== undefined && t.files?.[0]) {
      const i = +t.dataset.photo;
      try {
        const photo = await upload(t.files[0]);
        if (S.editing === "new") { S.draft.options[i].image = photo.image; S.draft.options[i].imageUrl = photo.imageUrl; render(); return commitDraft($("#name") || t); }
        const o = product(S.editing).options[i];
        await saveProduct({ options: [{ optionId: o.optionId, image: photo.image }] }, "Photo changed");
      } catch (error) { toast(error.message); }
      return;
    }
    if (t.id === "newoptphoto" && t.files?.[0]) {
      try { const photo = await upload(t.files[0]); S.addOption.image = photo.image; render(); await saveNewOption(); } catch (error) { toast(error.message); }
      return;
    }
    if (t.id === "cat") {
      if (S.editing === "new") { S.draft.category = t.value; render(); return commitDraft(t); }
      const p = product(S.editing);
      if (t.value === "Pantry" && p.category !== "Pantry") { S.foodWait = { productId: p.productId }; render(); return; }
      S.foodWait = null;
      if (t.value !== p.category) await saveProduct({ category: t.value }, `Category changed to ${t.value}`);
      return;
    }
    if (t.id === "food") {
      if (!t.value) return;
      if (S.editing === "new") { S.draft.foodTaxType = t.value; return commitDraft(t); }
      const p = product(S.editing);
      const changes = S.foodWait ? { category: "Pantry", foodTaxType: t.value } : { foodTaxType: t.value };
      S.foodWait = null;
      await saveProduct(changes, "Food type changed");
    }
  });
  addEventListener("hashchange", () => { const h = location.hash.slice(1); if (["orders", "products"].includes(h)) { S.tab = h; render(); } });
  // Saves a field that is still being typed in before the page closes.
  addEventListener("pagehide", () => { const a = document.activeElement; if (a?.closest?.(".edit")) commit(a); });

  // ---------- Start ----------
  async function start() {
    render();
    try { await load(); } catch (error) { $("#app").innerHTML = `<p class="empty">${esc(error.message)}</p>`; return; }
    const h = location.hash.slice(1);
    S.tab = ["orders", "products"].includes(h) ? h : todo() ? "orders" : "products";
    render();
  }
  setInterval(bar, 1000);
  setInterval(() => { if (S.signedIn && S.data && document.visibilityState === "visible" && !S.saving) refresh(); }, 20000);
  fetch(API + "?action=me", { credentials: "same-origin" }).then((r) => r.json()).then((me) => {
    S.signedIn = Boolean(me.signedIn);
    if (S.signedIn) start(); else render();
  }).catch(() => { $("#app").innerHTML = '<p class="empty">The staff page could not load. Check the connection and reload the page.</p>'; });
})();
