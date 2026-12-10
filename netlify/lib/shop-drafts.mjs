// The save queue for product edits.
//
// 1. An edit is checked and saved at once in private storage ("waiting").
//    Nothing is lost if the page closes.
// 2. Two minutes after the last edit, the scheduled job (functions/shop-publish)
//    sends every waiting edit to GitHub in one commit ("publishing").
// 3. Netlify rebuilds the site. When the running site shows the edit, it
//    leaves the queue. The dashboard shows queued edits the whole time, so
//    nobody ever sees an old value.
// Stock counts do not use this queue: they are live at once (shop-core.mjs).
import { ShopError } from "./shop-core.mjs";
import { applyChange, describeChange, newId, serializeJson, writeCatalogBlock, readCatalogBlock } from "./shop-catalog-edit.mjs";

export const QUIET_MS = 2 * 60 * 1000;
const PUBLISH_TIMEOUT_MS = 20 * 60 * 1000;
const QUEUE = "catalog/queue";
const PHOTOS = "catalog/photos/";
// notices: problems staff must read (kept until they hide them).
// retryError: why the last send failed; cleared by the next good send.
const emptyQueue = () => ({ changes: [], publishAfter: null, notices: [], retryError: null });

export function draftQueue({ store, github, now = Date.now }) {
  async function read() {
    const entry = await store.getWithMetadata(QUEUE, { type: "json", consistency: "strong" });
    return { queue: entry?.data || emptyQueue(), etag: entry?.etag };
  }
  async function change(update) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const { queue, etag } = await read();
      const result = update(queue);
      const written = await store.setJSON(QUEUE, queue, etag ? { onlyIfMatch: etag } : { onlyIfNew: true });
      if (written.modified) return { queue, result };
    }
    throw new ShopError("The shop is busy. Please try again in a moment.", 409);
  }

  // Product data as the running site has it, plus every queued edit.
  function withQueue(deployed, queue) {
    let docs = deployed;
    for (const entry of queue.changes) {
      try { docs = applyChange(docs, entry.change, entry.at); } catch { /* already live, or replaced by a later edit */ }
    }
    return docs;
  }

  // A sent batch (one commit) is live when the running site already shows
  // every edit in it. Checked as a batch, because a later edit in the same
  // commit can replace an earlier one (price 40, then 45).
  function batchLive(entries, deployed) {
    let docs = { catalog: deployed.catalog, tax: deployed.tax, archive: deployed.archive };
    // A product the site already shows as taken out: its edits in this batch
    // (made before it was taken out) need no check.
    const gone = new Set(deployed.archive.products.map((p) => p.id).filter((id) => !deployed.catalog.products.some((p) => p.id === id)));
    try {
      for (const { change: c, at } of entries) {
        if (gone.has(c.productId)) continue;
        docs = applyChange(docs, c, at);
      }
    } catch { return false; }
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    return same(docs.catalog, deployed.catalog) && same(docs.tax.products || {}, deployed.tax.products || {}) && same(docs.archive, deployed.archive);
  }
  const STUCK_MS = 5 * 60 * 1000;

  async function state(deployed) {
    let { queue } = await read();
    const sent = new Map();
    for (const e of queue.changes) if (e.status === "publishing" && e.commit) sent.set(e.commit, [...(sent.get(e.commit) || []), e]);
    const live = [...sent].filter(([, entries]) => batchLive(entries, deployed)).map(([sha]) => sha);
    const late = [...sent].filter(([sha, entries]) => !live.includes(sha) && now() - entries[0].publishingSince > PUBLISH_TIMEOUT_MS).map(([sha]) => sha);
    // A publish run that stopped before its commit: its edits wait again.
    const isStuck = (e) => e.status === "publishing" && !e.commit && now() - e.publishingSince > STUCK_MS;
    if (live.length || late.length || queue.changes.some(isStuck)) ({ queue } = await change((q) => {
      q.changes = q.changes.filter((e) => !(e.commit && (live.includes(e.commit) || late.includes(e.commit))));
      for (const e of q.changes) if (isStuck(e)) { e.status = "waiting"; delete e.publishingSince; q.publishAfter = now(); }
      if (late.length) q.notices = [...(q.notices || []), "An edit was sent to the website but did not show within 20 minutes. Check the latest Netlify deploy."];
    }));
    const waiting = queue.changes.filter((e) => e.status === "waiting");
    const publishing = queue.changes.filter((e) => e.status === "publishing");
    return {
      docs: withQueue(deployed, queue),
      status: waiting.length ? "waiting" : publishing.length ? "publishing" : "live",
      publishAfter: waiting.length ? queue.publishAfter : null,
      secondsLeft: waiting.length ? Math.max(0, Math.ceil((queue.publishAfter - now()) / 1000)) : null,
      changes: queue.changes.map(({ id, at, by, summary, status, change: c }) => ({ id, at, by, summary, status, productId: c.productId })),
      problem: (queue.notices || []).join(" ") || null,
      retrying: queue.retryError || null,
    };
  }

  async function stage(edit, by, catalog) {
    const entry = { id: newId(8), at: new Date(now()).toISOString(), by, summary: describeChange(edit, catalog), status: "waiting", change: edit };
    await change((q) => { if (!q.changes.length) q.retryError = null; q.changes.push(entry); q.publishAfter = now() + QUIET_MS; });
    return { changeId: entry.id, summary: entry.summary, goesLiveInSeconds: QUIET_MS / 1000 };
  }

  // Takes back a waiting edit. An edit that already went to GitHub cannot be
  // taken back here: make a new edit with the old value instead.
  async function undo(changeId) {
    const { result } = await change((q) => {
      const entry = q.changes.find((e) => e.id === changeId);
      if (!entry) throw new ShopError("That change was not found. It may already be live.", 404);
      if (entry.status !== "waiting") throw new ShopError("That change is already on its way to the live site. Make a new change with the old value instead.", 409);
      q.changes = q.changes.filter((e) => e.id !== changeId);
      if (!q.changes.some((e) => e.status === "waiting")) q.publishAfter = null;
      // Nothing is left to retry, so an old "could not go live" message goes too.
      if (!q.changes.length) q.retryError = null;
      return entry.summary;
    });
    return { undone: result };
  }

  async function savePhoto(path, bytes, type) {
    const key = PHOTOS + path.split("/").pop();
    await store.setJSON(key, { type, base64: Buffer.from(bytes).toString("base64"), at: now() });
    return path;
  }
  async function photo(file) {
    if (!/^[a-f0-9]{16}\.(?:jpg|png|webp)$/.test(file || "")) return null;
    const entry = await store.getWithMetadata(PHOTOS + file, { type: "json", consistency: "strong" });
    return entry ? { type: entry.data.type, bytes: Buffer.from(entry.data.base64, "base64") } : null;
  }
  async function photoPaths() {
    const paths = new Set();
    for await (const page of store.list({ prefix: PHOTOS, paginate: true })) for (const blob of page.blobs) paths.add(`assets/shop/${blob.key.slice(PHOTOS.length)}`);
    return paths;
  }

  // Photos that went live more than an hour ago are now on the site itself.
  async function removeOldPhotos() {
    const { queue } = await read();
    const old = (queue.oldPhotos || []).filter((p) => now() - p.at > 60 * 60 * 1000);
    if (!old.length) return;
    for (const p of old) await store.delete(PHOTOS + p.file);
    await change((q) => { q.oldPhotos = (q.oldPhotos || []).filter((p) => !old.some((o) => o.file === p.file)); });
  }

  // Sends waiting edits to GitHub when two quiet minutes have passed. Safe to
  // run from several places at once: only one run can claim the edits.
  async function publishDue({ force = false } = {}) {
    if (!github.ready()) return { published: false, reason: "Edits go to GitHub only from the live site." };
    await removeOldPhotos();
    const claimed = await change((q) => {
      const waiting = q.changes.filter((e) => e.status === "waiting");
      if (!waiting.length || (!force && now() < q.publishAfter)) return [];
      for (const e of waiting) { e.status = "publishing"; e.publishingSince = now(); }
      return waiting.map((e) => e.id);
    }).then((r) => r.result);
    if (!claimed.length) return { published: false, reason: "Nothing is due." };
    try {
      const { queue } = await read();
      const entries = queue.changes.filter((e) => claimed.includes(e.id));
      for (let attempt = 0; attempt < 3; attempt++) {
        const { head, files } = await github.readLatest(["retail.html", "shop-tax.json", "shop-archive.json"]);
        let docs = { catalog: readCatalogBlock(files["retail.html"]), tax: JSON.parse(files["shop-tax.json"]), archive: files["shop-archive.json"] ? JSON.parse(files["shop-archive.json"]) : { products: [] } };
        const failed = {};
        for (const entry of entries) {
          try { docs = applyChange(docs, entry.change, entry.at); } catch (error) { failed[entry.id] = error.message; }
        }
        const used = new Set(entries.filter((e) => !failed[e.id]).flatMap((e) => JSON.stringify(e.change).match(/assets\/shop\/[a-f0-9]{16}\.(?:jpg|png|webp)/g) || []));
        const binary = {};
        for (const path of used) { const found = await photo(path.split("/").pop()); if (found) binary[path] = found.bytes; }
        const message = `Shop dashboard: ${entries.filter((e) => !failed[e.id]).map((e) => `${e.summary} (${e.by})`).join("; ") || "no changes"}`;
        const result = Object.keys(failed).length === entries.length ? { sha: "none" } : await github.commit({ head, message, binary, text: {
          "retail.html": writeCatalogBlock(files["retail.html"], docs.catalog),
          "shop-tax.json": serializeJson(docs.tax),
          "shop-archive.json": serializeJson(docs.archive),
        } });
        if (result.conflict) continue;
        // Photos stay in storage for an hour, so the staff page can show them
        // while the site rebuilds.
        // An edit that no longer fits the newest files (for example, its
        // product was removed by hand) is dropped and reported.
        await change((q) => {
          const dropped = q.changes.filter((e) => failed[e.id]);
          q.changes = q.changes.filter((e) => !failed[e.id]);
          for (const e of q.changes) if (claimed.includes(e.id)) e.commit = result.sha;
          // Reports stay until staff hide them (clear_publish_problem).
          if (dropped.length) q.notices = [...(q.notices || []), `Not saved to the website: ${dropped.map((e) => `${e.summary} (${failed[e.id]})`).join("; ")}. Please make that change again.`];
          q.retryError = null;
          q.oldPhotos = [...(q.oldPhotos || []), ...Object.keys(binary).map((path) => ({ file: path.split("/").pop(), at: now() }))];
        });
        return { published: true, commit: result.sha, failed };
      }
      throw new ShopError("Someone else kept saving at the same time. The edits will be tried again.", 409);
    } catch (error) {
      await change((q) => { for (const e of q.changes) if (claimed.includes(e.id) && e.status === "publishing") { e.status = "waiting"; delete e.publishingSince; } q.publishAfter = now() + 60000; q.retryError = `Could not go live yet: ${error.message}`; });
      return { published: false, reason: error.message };
    }
  }

  async function clearProblem() { await change((q) => { q.notices = []; }); return { cleared: true }; }

  return { state, stage, undo, savePhoto, photo, photoPaths, publishDue, clearProblem };
}
