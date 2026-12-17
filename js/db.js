// db.js — IndexedDB (phone ki memory me save). Sab kuch offline padhne ke liye.
const NAME = "study-teacher", STORES = ["books", "parts", "lessons", "notes", "summaries", "kv"];
let dbp = null;
export function open() {
  if (!dbp) dbp = new Promise((res, rej) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => { for (const s of STORES) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = t => new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
const range = p => p ? IDBKeyRange.bound(p, p + "\uffff") : undefined;

export async function get(store, key) { const db = await open(); return req(db.transaction(store).objectStore(store).get(key)); }
export async function put(store, key, val) { const db = await open(); const t = db.transaction(store, "readwrite"); t.objectStore(store).put(val, key); return done(t); }
export async function putMany(store, entries) { const db = await open(); const t = db.transaction(store, "readwrite"); const s = t.objectStore(store); for (const [k, v] of entries) s.put(v, k); return done(t); }
export async function del(store, key) { const db = await open(); const t = db.transaction(store, "readwrite"); t.objectStore(store).delete(key); return done(t); }
export async function delPrefix(store, prefix) { const db = await open(); const t = db.transaction(store, "readwrite"); t.objectStore(store).delete(range(prefix)); return done(t); }
export async function all(store, prefix) {
  const db = await open(), s = db.transaction(store).objectStore(store), r = range(prefix);
  const [keys, vals] = await Promise.all([req(s.getAllKeys(r)), req(s.getAll(r))]);
  return keys.map((k, i) => [k, vals[i]]);
}
export async function count(store, prefix) { const db = await open(); return req(db.transaction(store).objectStore(store).count(range(prefix))); }

export async function exportAll() {
  const out = { app: "ai-study-teacher", version: 1, exportedAt: new Date().toISOString() };
  for (const s of STORES.filter(s => s !== "kv")) out[s] = await all(s);
  return out;
}
export async function importAll(obj) {
  if (!obj || obj.app !== "ai-study-teacher") throw new Error("Ye backup file is app ki nahi hai.");
  for (const s of STORES.filter(s => s !== "kv")) if (obj[s]) await putMany(s, obj[s]);
}
export async function persist() { try { return navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false; } catch { return false; } }
export async function usage() { try { const e = await navigator.storage.estimate(); return { used: e.usage || 0, quota: e.quota || 0 }; } catch { return null; } }
