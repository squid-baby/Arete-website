// Saves product edits to the website's code on GitHub. Netlify sees the new
// commit and rebuilds the site, which takes about a minute.
//
// Needs two private Netlify settings:
//   SHOP_GITHUB_TOKEN  a fine-grained GitHub token with "Contents: read and
//                      write" on this one repository, nothing else
//   SHOP_GITHUB_REPO   optional, default "squid-baby/Arete-website"
// Commits go to the main branch, and only from the live site (production).
import { ShopError } from "./shop-core.mjs";

export function githubFiles({ env, fetchImpl = fetch }) {
  const repo = env.SHOP_GITHUB_REPO || "squid-baby/Arete-website";
  const branch = env.SHOP_GITHUB_BRANCH || "main";
  const ready = () => Boolean(env.SHOP_GITHUB_TOKEN) && env.CONTEXT === "production";

  async function call(path, { method = "GET", body, raw = false } = {}) {
    const response = await fetchImpl(`https://api.github.com/repos/${repo}${path}`, {
      method,
      headers: { Authorization: `Bearer ${env.SHOP_GITHUB_TOKEN}`, Accept: raw ? "application/vnd.github.raw" : "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "arete-shop-dashboard", ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(20000),
    });
    if (response.status === 404 && raw) return null;
    if (response.status === 422 && method === "PATCH") return { conflict: true };
    if (!response.ok) throw new ShopError(`GitHub refused the save (status ${response.status}). Check the SHOP_GITHUB_TOKEN setting.`, 502);
    return raw ? response.text() : response.json();
  }

  // Reads text files at the newest commit. A missing file is null.
  async function readLatest(paths) {
    const head = (await call(`/git/ref/heads/${branch}`)).object.sha;
    const files = {};
    for (const path of paths) files[path] = await call(`/contents/${path}?ref=${head}`, { raw: true });
    return { head, files };
  }

  // One commit with every file. text: { path: string }, binary: { path: Buffer }.
  // Returns { conflict: true } if someone saved first; the caller starts again.
  async function commit({ head, text = {}, binary = {}, message }) {
    const base = await call(`/git/commits/${head}`);
    const tree = [
      ...Object.entries(text).map(([path, content]) => ({ path, mode: "100644", type: "blob", content })),
      ...await Promise.all(Object.entries(binary).map(async ([path, bytes]) => ({ path, mode: "100644", type: "blob", sha: (await call("/git/blobs", { method: "POST", body: { content: Buffer.from(bytes).toString("base64"), encoding: "base64" } })).sha }))),
    ];
    const newTree = await call("/git/trees", { method: "POST", body: { base_tree: base.tree.sha, tree } });
    const created = await call("/git/commits", { method: "POST", body: { message, tree: newTree.sha, parents: [head] } });
    const moved = await call(`/git/refs/heads/${branch}`, { method: "PATCH", body: { sha: created.sha, force: false } });
    return moved.conflict ? { conflict: true } : { sha: created.sha };
  }

  return { ready, readLatest, commit, repo, branch };
}
