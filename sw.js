// sw.js — app offline chalane ke liye (app shell + pdf.js cache). Version badalne par cache refresh hota hai.
const VER = "st-v1.0";
const FILES = ["./", "./index.html", "./manifest.webmanifest", "./icon-192.png", "./icon-512.png",
  "./js/app.js", "./js/core.js", "./js/ai.js", "./js/db.js", "./js/speech.js", "./js/credits.js", "./js/docxexport.js",
  "./js/lib/pdf.min.mjs", "./js/lib/pdf.worker.min.mjs", "./js/lib/docx.iife.js"];
self.addEventListener("install", e => { e.waitUntil(caches.open(VER).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VER).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;           // Gemini API wagairah cache nahi hote
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(hit => {
    const net = fetch(r).then(res => { if (res.ok) { const cp = res.clone(); caches.open(VER).then(c => c.put(r, cp)); } return res; }).catch(() => hit);
    return hit || net;                                                      // cache-first, background me update
  }));
});
