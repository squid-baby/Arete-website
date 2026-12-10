// A stand-in for Netlify Blobs that keeps everything in memory. Used by the
// local previews and the tests. It never touches the hosted shop's data.
export function memoryStore(initial = {}) {
  const records = new Map(Object.entries(initial).map(([key, data]) => [key, { data: structuredClone(data), etag: "1" }]));
  let revision = 1;
  return {
    async getWithMetadata(key) { const entry = records.get(key); return entry ? structuredClone(entry) : null; },
    async get(key) { return records.has(key) ? structuredClone(records.get(key).data) : null; },
    async setJSON(key, data, condition = {}) {
      const old = records.get(key);
      if ((condition.onlyIfNew && old) || (condition.onlyIfMatch && old?.etag !== condition.onlyIfMatch)) return { modified: false };
      const etag = String(++revision);
      records.set(key, { data: structuredClone(data), etag });
      return { modified: true, etag };
    },
    async delete(key) { records.delete(key); },
    async *list({ prefix = "" } = {}) { yield { blobs: [...records.keys()].filter((key) => key.startsWith(prefix)).sort().map((key) => ({ key })) }; },
    keys: () => [...records.keys()],
    read: (key) => structuredClone(records.get(key)?.data ?? null),
  };
}
