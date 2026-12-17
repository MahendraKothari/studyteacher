// app.js — AI Study Teacher (Android/PWA). Sab data phone me (IndexedDB), offline padhai.
import * as core from "./core.js";
import { Gemini } from "./ai.js";
import * as db from "./db.js";
import * as sp from "./speech.js";
import { CREDITS, creditLine } from "./credits.js";
import { makeDocxBlob } from "./docxexport.js";
const { esc, LANGS } = core;

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const SPEEDS = [0.6, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5];
const DEFAULT_CFG = { apiKey: "", model: "gemini-3.5-flash-lite", lang: "hinglish", speed: 1, autoNext: true, wake: true,
  parallel: 3, gap: 5000, voice1: "", voice2: "", hours: 2, exam: "", planMode: "hours" };
const S = { cfg: { ...DEFAULT_CFG }, book: null, parts: [], lessons: {}, notes: {}, summary: null, cur: null, sel: new Set(),
  noteSel: new Set(), chat: [], iv: null, ivPrev: [], ivFollow: "", voices: [], retr: null, busy: false, stop: false,
  view: "lib", wake: null, installEv: null };
const key = (i) => `${S.book.id}|${i}`;
const lkey = (i) => `${S.book.id}|${i}|${S.cfg.lang}`;
const L = () => LANGS[S.cfg.lang] || LANGS.hinglish;
const saveCfg = () => db.put("kv", "cfg", S.cfg);
const saveBook = () => db.put("books", S.book.id, S.book);

const ai = new Gemini({ getKey: () => S.cfg.apiKey, getModel: () => S.cfg.model, setModel: m => { S.cfg.model = m; saveCfg(); }, gap: 5000 });

// ---------------------------------------------------------------- small UI helpers
let toastT;
function toast(msg, ms = 3500) { const t = $("#toast"); t.textContent = msg; t.classList.add("on"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("on"), ms); }
function modal(html) { $("#modal-box").innerHTML = html; $("#modal").classList.remove("hidden"); }
function closeModal() { $("#modal").classList.add("hidden"); $("#modal-box").innerHTML = ""; }
function err(e) { console.error(e); toast("⚠ " + (e.message || e), 7000); }
const fmtMin = m => m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
const dstr = d => d.toLocaleDateString("en-GB", { weekday: "short", day: "2-digit", month: "short" });
function download(name, data, type) { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([data], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); }

// ---------------------------------------------------------------- views / nav
function show(v) {
  S.view = v;
  $$(".view").forEach(x => x.classList.toggle("on", x.id === "v-" + v));
  $$("nav button").forEach(b => b.classList.toggle("on", b.dataset.v === v));
  ({ lib: renderLib, teach: renderTeach, notes: renderNotes, iv: renderIv, plan: renderPlan })[v]();
  window.scrollTo(0, 0);
}
const renderAll = () => show(S.view);

// ---------------------------------------------------------------- Library
async function renderLib() {
  const el = $("#v-lib"), books = (await db.all("books")).map(x => x[1]);
  const rows = [];
  for (const b of books) {
    const les = (await db.all("lessons", b.id + "|")).filter(([k]) => k.endsWith("|" + S.cfg.lang)).length;
    const nt = (await db.all("notes", b.id + "|")).filter(([k]) => k.endsWith("|" + S.cfg.lang)).length;
    rows.push(`<div class="row"><div class="grow" data-openbook="${esc(b.id)}"><b>${esc(b.name)}</b><br><small class="muted">${b.parts.length} parts · ${b.pages} pages · 🎧 ${les} podcasts · 📝 ${nt} notes${S.book && S.book.id === b.id ? " · ✔ khuli hai" : ""}</small></div><button class="btn sm danger" data-delbook="${esc(b.id)}">🗑</button></div>`);
  }
  const u = await db.usage();
  el.innerHTML = `<div class="card"><h3>📚 Meri books</h3>${rows.join("") || '<p class="muted">Abhi koi book nahi. Neeche se PDF jodo.</p>'}
    <button class="btn primary" id="add-pdf">＋ PDF jodo</button><input id="pdf-in" type="file" accept="application/pdf,.pdf" hidden>
    <div id="imp-prog" class="prog"></div></div>
    <div class="card"><h3>💾 Phone me save + backup</h3><p class="muted">Sab kuch (books, podcasts, notes, scores) is phone ki memory me save hai — bina internet padh sakte ho (awaaz bhi phone ki apni). ${u ? `Abhi use: ${(u.used / 1048576).toFixed(1)} MB.` : ""}</p>
    <button class="btn" id="bk-exp">⬇ Backup file banao</button><button class="btn" id="bk-imp">⬆ Backup wapas lao</button><input id="bk-in" type="file" accept="application/json,.json" hidden>
    ${S.installEv ? '<button class="btn primary" id="install">📲 App install karo</button>' : '<p class="muted"><small>Install: Chrome ⋮ menu → "Install app" / "Add to Home screen".</small></p>'}</div>
    <div class="card"><small class="muted">🔒 Aapki PDF phone se bahar nahi jati. Sirf AI ke liye book ka text Google Gemini ko bheja jata hai (aapki free key se). Apni padhai ke liye sirf wahi PDF use karo jiska aapko haq hai.</small></div>`;
}

async function importPdf(file) {
  const prog = $("#imp-prog"), say = m => { prog.textContent = m; };
  try {
    say("PDF khol raha hoon...");
    const pdfjs = await import("./lib/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("./lib/pdf.worker.min.mjs", import.meta.url).href;
    const buf = await file.arrayBuffer();
    const hash = [...new Uint8Array(await crypto.subtle.digest("SHA-1", buf.slice(0, 4 << 20)))].slice(0, 6).map(b => b.toString(16).padStart(2, "0")).join("") + buf.byteLength.toString(36);
    const doc = await pdfjs.getDocument({ data: buf }).promise;
    const pages = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const pg = await doc.getPage(i), tc = await pg.getTextContent();
      pages.push(core.pageText(tc.items)); pg.cleanup();
      if (i % 5 === 0 || i === doc.numPages) { say(`Padh raha hoon... ${i}/${doc.numPages} pages`); await new Promise(r => setTimeout(r)); }
    }
    let toc = [];
    try {
      const ol = await doc.getOutline();
      for (const it of ol || []) {
        let dest = it.dest; if (typeof dest === "string") dest = await doc.getDestination(dest);
        if (Array.isArray(dest) && dest[0] != null) toc.push([1, it.title || "", (typeof dest[0] === "object" ? await doc.getPageIndex(dest[0]) : dest[0]) + 1]);
      }
    } catch { toc = []; }
    const total = pages.reduce((a, p) => a + p.length, 0);
    prog.textContent = "";
    if (total < 300) return modal(`<h3>Is PDF me text nahi mila</h3><p>Ye scanned (photo wali) PDF lagti hai. Pehle use "searchable PDF" banao (Google Drive → Open with Google Docs, ya Adobe Scan / CamScanner ka OCR), phir jodo.</p><button class="btn primary" id="m-close">Theek hai</button>`);
    const a = core.autoParts(total), mn = core.minParts(total);
    modal(`<h3>PDF ko kitne parts me baantein?</h3><p><b>${esc(file.name)}</b><br>${doc.numPages} pages · ~${Math.round(total / 1000)}k characters</p>
      <label><input type="radio" name="pm" value="auto" checked> Auto (recommended) — lagbhag <b>${a}</b> parts</label><br>
      <label><input type="radio" name="pm" value="cus"> Main khud chunta hoon:</label> <input id="pm-n" type="number" min="${mn}" max="500" value="${Math.max(a, mn)}" style="width:100px;display:inline-block">
      <p class="muted"><small>Kam parts = jaldi ban jayega par har part me kam detail. Zyada parts = detailed, par zyada AI calls/time. Kam se kam ${mn} parts.</small></p>
      <button class="btn primary" id="pm-go">Aage badho</button><button class="btn" id="m-close">Cancel</button>`);
    $("#pm-go").onclick = async () => {
      const req = $("input[name=pm]:checked").value === "auto" ? "auto" : Math.max(mn, parseInt($("#pm-n").value) || a);
      const n = req === "auto" ? a : req;
      $("#modal-box").innerHTML = "<p>Parts bana raha hoon...</p>";
      await new Promise(r => setTimeout(r, 30));
      const book = await createBook(hash, file.name.replace(/\.pdf$/i, ""), doc.numPages, pages, toc, req, n);
      closeModal(); toast(`✔ ${book.parts.length} parts bane`);
      await openBook(hash); show("teach");
    };
  } catch (e) { prog.textContent = ""; err(e); }
}

async function createBook(hash, name, numPages, pages, toc, req, n) {
  const chunks = core.buildChunks(pages, toc, n);
  if (await db.get("books", hash)) for (const s of ["parts", "lessons", "notes", "summaries"]) await db.delPrefix(s, hash + "|");
  await db.putMany("parts", chunks.map(c => [`${hash}|${c.id}`, c]));
  const book = { id: hash, name, pages: numPages, totalChars: pages.reduce((a, p) => a + p.length, 0), partsReq: req, createdAt: Date.now(),
    parts: chunks.map(c => ({ id: c.id, title: c.title, chapter: c.chapter, pages: c.pages, len: c.text.length, mins: core.chunkMinutes(c.text.length) })),
    done: [], scores: [], plan: {} };
  await db.put("books", hash, book);
  return book;
}

async function openBook(id) {
  player.stop(); sp.stopSpeaking();
  S.book = await db.get("books", id); S.parts = S.book.parts; S.cur = null; S.chat = []; S.retr = null; S.sel.clear(); S.noteSel.clear();
  S.cfg.lastBook = id; saveCfg();
  await loadLang();
}
async function loadLang() {
  S.lessons = {}; S.notes = {}; S.summary = null;
  if (!S.book) return;
  const suf = "|" + S.cfg.lang;
  for (const [k, v] of await db.all("lessons", S.book.id + "|")) if (k.endsWith(suf)) S.lessons[+k.split("|")[1]] = v;
  for (const [k, v] of await db.all("notes", S.book.id + "|")) if (k.endsWith(suf)) S.notes[+k.split("|")[1]] = v;
  S.summary = (await db.get("summaries", `${S.book.id}|${S.cfg.lang}`)) || null;
}
async function getRetr() {
  if (!S.retr) S.retr = new core.Retriever((await db.all("parts", S.book.id + "|")).map(x => x[1]));
  return S.retr;
}

// ---------------------------------------------------------------- Lessons (podcast scripts)
async function ensureLesson(i, pr = () => {}) {
  if (S.lessons[i]) return S.lessons[i];
  const part = await db.get("parts", key(i)), lang = S.cfg.lang, bookId = S.book.id;
  const len = part.text.length;
  const [turns, mt] = len > 60000 ? ["36 to 48", 16000] : len > 14000 ? ["30 to 40", 12000] : ["22 to 30", 8000];
  pr(`Lesson likh raha hoon: ${part.title.slice(0, 40)}`);
  const Ls = await ai.json(core.lessonSys(lang, turns), `Chapter: ${part.title}  (pages ${part.pages[0]}-${part.pages[1]})\n\nBOOK TEXT:\n${part.text}`, { maxTokens: mt, tries: 2 });
  Ls.dialogue = (Ls.dialogue || []).filter(t => t && core.speakable(t.text));
  if (!Ls.dialogue.length) throw new Error("Lesson me dialogue nahi aaya, dobara try karo.");
  Ls.language = lang;
  await db.put("lessons", `${bookId}|${i}|${lang}`, Ls);
  if (S.book.id === bookId && S.cfg.lang === lang) S.lessons[i] = Ls;
  return Ls;
}

async function runBatch(ids, worker, label, prog) {
  if (S.busy) return toast("Ek kaam pehle se chal raha hai.");
  S.busy = true; S.stop = false;
  let ok = 0, consec = 0, abort = false, idx = 0; const fails = [];
  const pr = m => { if (prog) prog(m); };
  const run = async () => {
    while (!S.stop && !abort) {
      const n = idx++; if (n >= ids.length) return;
      try { await worker(ids[n], m => pr(`[${n + 1}/${ids.length}] ${m}`)); ok++; consec = 0; pr(`✔ ${ok}/${ids.length} ho gaye`); }
      catch (e) { fails.push([ids[n], e.message]); if (++consec >= 3 || /daily/i.test(e.message)) abort = true; }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, S.cfg.parallel) }, run));
  S.busy = false;
  let msg = `${ok} ${label} ban gaye.`;
  if (S.stop) msg += "\n(Aapne beech me roka.)";
  if (abort) msg += "\n(Lagatar errors ya daily limit — ruk gaya.)";
  if (fails.length) msg += `\n\n${fails.length} me problem: part ${fails[0][0] + 1}\n${fails[0][1].slice(0, 250)}\nBaad me dobara chalao — bane hue skip honge.`;
  modal(`<h3>Batch complete</h3><p style="white-space:pre-wrap">${esc(msg)}</p><button class="btn primary" id="m-close">OK</button>`);
  return { ok, fails, abort };
}

// ---------------------------------------------------------------- Teacher tab
function renderTeach() {
  const el = $("#v-teach");
  if (!S.book) { el.innerHTML = `<div class="card">Pehle <b>📚 Library</b> me PDF jodo ya book kholo.</div>`; return; }
  const done = new Set(S.book.done);
  el.innerHTML = `<div class="card"><b>${esc(S.book.name)}</b><br><small class="muted">${L().label} · parts tap karo = podcast sunna</small>
    <div class="chips"><button class="chip" id="t-all">☑ Sab</button><button class="chip" id="t-todo">☑ Podcast baaki wale</button><button class="chip" id="t-none">☐ Clear</button></div>
    <button class="btn primary" id="t-gen">🎙 Chune hue ke podcast banao (${S.sel.size})</button><button class="btn danger" id="t-stop" ${S.busy ? "" : "disabled"}>⏹ Rokho</button>
    <div id="t-prog" class="prog"></div></div>
    <div class="card">${S.parts.map(p => `<div class="row"><input type="checkbox" class="sel" data-i="${p.id}" ${S.sel.has(p.id) ? "checked" : ""}>
      <div class="grow" data-open="${p.id}"><b>${p.id + 1}.</b> ${esc(p.title)}<br><small class="muted">pp ${p.pages[0]}–${p.pages[1]} · ~${fmtMin(p.mins)}</small></div>
      <span id="st-${p.id}">${done.has(p.id) ? "✔" : ""}${S.lessons[p.id] ? "🎧" : ""}</span></div>`).join("")}</div>`;
}
const setStatus = i => { const e = $("#st-" + i); if (e) e.textContent = (S.book.done.includes(i) ? "✔" : "") + (S.lessons[i] ? "🎧" : ""); };

async function genSelected() {
  const ids = [...S.sel].sort((a, b) => a - b);
  if (!ids.length) return toast("Pehle parts chuno (☑ Sab ya tick karke).");
  if (!S.cfg.apiKey) return needKey();
  const fresh = ids.filter(i => !S.lessons[i]);
  if (!fresh.length) return toast("In sab ke podcast pehle se bane hain.");
  if (!confirm(`${fresh.length} parts ke podcast banenge (ek saath ${S.cfg.parallel}).\nShuru karein?`)) return;
  $("#t-stop").disabled = false;
  await runBatch(fresh, async (i, pr) => { await ensureLesson(i, pr); setStatus(i); }, "podcast", m => { const e = $("#t-prog"); if (e) e.textContent = m; });
  const s = $("#t-stop"); if (s) s.disabled = true;
}
function needKey() { toast("Pehle ⚙ Settings me free Gemini key daalo."); openSettings(); }

// ---------------------------------------------------------------- Player
const player = new sp.LinePlayer({
  getOpts: speaker => {
    const [v1, v2] = sp.pickVoices(S.voices, L().tts, S.cfg.voice1, S.cfg.voice2), r = /rahul/i.test(speaker || "");
    return { lang: L().tts, voice: r ? v2 : v1, rate: S.cfg.speed, pitch: r && v1 === v2 ? 1.2 : r ? 1.05 : 0.95 };
  },
  onLine: k => { const e = $(`#pl-tr [data-l="${k}"]`); $$("#pl-tr .on").forEach(x => x.classList.remove("on")); if (e) { e.classList.add("on"); e.scrollIntoView({ block: "center", behavior: "smooth" }); } },
  onState: st => { const b = $("#pl-play"); if (b) b.textContent = st === "playing" ? "⏸" : "▶"; st === "playing" ? wake(true) : wake(false); mediaSession(); },
  onEnd: () => onLessonEnd(),
});
async function wake(on) {
  try {
    if (on && S.cfg.wake && navigator.wakeLock && !S.wake) S.wake = await navigator.wakeLock.request("screen");
    else if (!on && S.wake) { await S.wake.release(); S.wake = null; }
  } catch { S.wake = null; }
}
function mediaSession() {
  if (!("mediaSession" in navigator) || S.cur === null) return;
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: S.parts[S.cur]?.title || "Podcast", artist: "Guru ji", album: S.book?.name || "" });
    navigator.mediaSession.setActionHandler("play", () => player.toggle()); navigator.mediaSession.setActionHandler("pause", () => player.toggle());
    navigator.mediaSession.setActionHandler("nexttrack", () => player.playAt(player.i + 1)); navigator.mediaSession.setActionHandler("previoustrack", () => player.playAt(player.i - 1));
  } catch { /* ignore */ }
}

async function openPlayer(i, autoplay = false) {
  S.cur = i; S.chat = [];
  const p = S.parts[i], Ls = S.lessons[i], el = $("#player");
  el.classList.remove("hidden");
  if (!Ls) {
    player.load([]);
    el.innerHTML = `<div class="ctl"><button class="btn" id="pl-close">✕</button><b class="grow">${i + 1}. ${esc(p.title)}</b></div>
      <div class="card"><p>Is part ka podcast abhi nahi bana (${L().label}).</p><button class="btn primary" id="pl-gen">🎙 Podcast banao</button><div id="pl-prog" class="prog"></div></div>`;
    return;
  }
  player.load(Ls.dialogue);
  const kp = (Ls.key_points || []).map(x => `<li>${esc(x)}</li>`).join(""), mn = (Ls.mnemonics || []).map(x => `<li>${esc(x)}</li>`).join("");
  const qa = (Ls.interview_qa || []).map(x => `<p><b>Q: ${esc(x.q)}</b><br>A: ${esc(x.a)}</p>`).join("");
  el.innerHTML = `<div class="ctl"><button class="btn" id="pl-close">✕</button><b class="grow">${i + 1}. ${esc(p.title)}</b></div>
    <div class="ctl"><button class="btn" id="pl-prev">⏮</button><button class="btn primary" id="pl-play">▶</button><button class="btn" id="pl-next">⏭</button>
      <button class="btn sm" id="pl-done">${S.book.done.includes(i) ? "✔ Complete" : "☐ Mark complete"}</button></div>
    <div class="card" id="pl-tr">${Ls.dialogue.map((t, k) => `<div class="ln ${/rahul/i.test(t.speaker) ? "r" : "g"}" data-l="${k}"><b>${esc(t.speaker)}:</b> ${esc(t.text)}</div>`).join("")}</div>
    <div class="card"><h3>🙋 Doubt / Cross-question</h3><div style="display:flex;gap:6px"><input type="text" id="q-in" placeholder="Yahan likho ya 🎤 dabao..."><button class="btn" id="q-mic">🎤</button><button class="btn primary" id="q-go">Poochho</button></div><div id="chat"></div></div>
    <details class="card"><summary><b>Key points / mnemonics / interview Q&A</b></summary><div class="kpbox"><ul>${kp}</ul></div>${mn ? `<h4>🧠 Mnemonics</h4><div class="mnbox"><ul>${mn}</ul></div>` : ""}<h4>Interview Q&A</h4>${qa}</details>`;
  if (autoplay) player.playAt(0);
  if (S.cfg.autoNext && S.cfg.apiKey && !S.busy && S.parts[i + 1] && !S.lessons[i + 1]) ensureLesson(i + 1).then(() => setStatus(i + 1)).catch(() => {});
}
function closePlayer() { player.stop(); sp.stopSpeaking(); $("#player").classList.add("hidden"); $("#player").innerHTML = ""; renderTeach(); }
async function onLessonEnd() {
  if (S.cur === null) return;
  if (!S.book.done.includes(S.cur)) { S.book.done.push(S.cur); saveBook(); }
  if (!S.cfg.autoNext || !S.parts[S.cur + 1]) return toast("🎉 Podcast khatam");
  const nx = S.cur + 1;
  try { if (!S.lessons[nx]) { toast("Agla part bana raha hoon..."); await ensureLesson(nx); } await openPlayer(nx, true); }
  catch (e) { err(e); }
}

// ---------------------------------------------------------------- Doubts (voice / text)
const speakOpts = () => { const [v1] = sp.pickVoices(S.voices, L().tts, S.cfg.voice1, S.cfg.voice2); return { lang: L().tts, voice: v1, rate: S.cfg.speed, pitch: 0.95 }; };
function addBub(cls, text) { const c = $("#chat"); if (!c) return null; const d = document.createElement("div"); d.className = "bub " + cls; d.textContent = text; c.appendChild(d); d.scrollIntoView({ block: "nearest" }); return d; }
async function ask(q) {
  q = (q || "").trim(); if (!q || !S.book) return;
  if (!S.cfg.apiKey) return needKey();
  const was = player.state === "playing"; player.pause(); sp.stopSpeaking();
  addBub("you", q); const ph = addBub("guru", "Guru ji soch rahe hain...");
  try {
    const hits = (await getRetr()).search(q, 4, S.cur);
    let ctx = hits.map(h => h.seg).join("\n---\n");
    if (S.cur !== null) ctx = (await db.get("parts", key(S.cur))).text.slice(0, 3500) + "\n---\n" + ctx;
    const msgs = [...S.chat.slice(-8), { role: "user", content: q }];
    const a = (await ai.call(core.doubtSys(S.cfg.lang, S.parts[S.cur ?? 0]?.title || "-", ctx), msgs, { maxTokens: 700 })).trim();
    S.chat.push({ role: "user", content: q }, { role: "assistant", content: a });
    if (ph) ph.textContent = a;
    await sp.speakText(core.speakable(a), speakOpts());
  } catch (e) { if (ph) ph.textContent = "⚠ " + e.message; }
  if (was) player.resume();
}
async function micInto(input, then) {
  try { toast("🎤 Boliye..."); const t = await sp.listenOnce(L().tts); input.value = t; if (then) then(t); }
  catch (e) { err(e); }
}

// ---------------------------------------------------------------- Notes
function notesGroups() { return core.chapterGroups(S.parts); }
function notesFor(i) { return S.notes[i] || core.notesFromLesson(S.lessons[i]); }
function notesData(groups) {
  return groups.map(([label, ids]) => [label, ids.map(i => [S.parts[i].title, notesFor(i)]).filter(x => x[1])]).filter(g => g[1].length);
}
function selectedGroups() { const g = notesGroups(); return S.noteSel.size ? g.filter((_, gi) => S.noteSel.has(gi)) : g; }
function renderNotes() {
  const el = $("#v-notes");
  if (!S.book) { el.innerHTML = `<div class="card">Pehle <b>📚 Library</b> me PDF jodo.</div>`; return; }
  const groups = notesGroups(), whole = !S.noteSel.size, data = notesData(selectedGroups());
  const chips = groups.map(([label, ids], gi) => { const have = ids.filter(i => notesFor(i)).length;
    return `<button class="chip ${S.noteSel.has(gi) ? "on" : ""}" data-g="${gi}">${have === ids.length ? "✔ " : ""}${gi + 1}. ${esc(label.slice(0, 28))} (${have}/${ids.length})</button>`; }).join("");
  el.innerHTML = `<div class="card"><b>📝 Revision Notes</b> <small class="muted">${L().label}</small>
    <p class="muted"><small>Chapter chuno (kuch na chuno = poori book). Podcast bane hon to unke key points yahan apne aap aate hain.</small></p><div class="chips">${chips}</div>
    <div class="chips"><button class="chip" id="n-all">☑ Sab chapters</button><button class="chip" id="n-none">☐ Clear</button></div>
    <button class="btn" id="n-sel">📝 Chune hue ke notes banao</button><button class="btn primary" id="n-whole">📚 POORI book ke notes</button><button class="btn" id="n-sum">⭐ Book at a glance</button>
    <button class="btn danger" id="n-stop" ${S.busy ? "" : "disabled"}>⏹</button><label style="font-size:13px"><input type="checkbox" id="n-force"> bane hue bhi dobara banao</label><div id="n-prog" class="prog"></div>
    <div><button class="btn sm" id="n-print">🖨 Print / PDF</button><button class="btn sm" id="n-doc">📄 Word (.docx)</button><button class="btn sm" id="n-share">📤 Share / Copy</button></div></div>
    <div class="card" id="notes-body">${data.length || (whole && S.summary) ? core.notesBodyHtml(data, whole ? S.summary : null) : '<p class="muted">Is bhasha me abhi notes nahi bane. Upar ke buttons se banao.</p>'}</div>`;
}
async function genNotes(whole) {
  if (!S.cfg.apiKey) return needKey();
  const groups = whole ? notesGroups() : selectedGroups(), force = $("#n-force").checked;
  const ids = groups.flatMap(g => g[1]).filter(i => force || !S.notes[i]);
  if (!ids.length) return toast("In chapters ke notes pehle se bane hain.");
  if (!confirm(`${ids.length} parts ke notes banenge. Shuru karein?`)) return;
  $("#n-stop").disabled = false;
  await runBatch(ids, async (i, pr) => {
    const part = await db.get("parts", key(i)), lang = S.cfg.lang, bid = S.book.id;
    pr(`Notes: ${part.title.slice(0, 40)}`);
    const N = await ai.json(core.notesSys(lang), `Chapter: ${part.title}  (pages ${part.pages[0]}-${part.pages[1]})\n\nBOOK TEXT:\n${part.text}`, { maxTokens: 6000, tries: 2 });
    N.language = lang; await db.put("notes", `${bid}|${i}|${lang}`, N);
    if (S.book.id === bid && S.cfg.lang === lang) S.notes[i] = N;
  }, "parts ke notes", m => { const e = $("#n-prog"); if (e) e.textContent = m; });
  renderNotes();
}
async function genSummary() {
  if (!S.cfg.apiKey) return needKey();
  const lines = notesGroups().map(([label, ids], gi) => {
    const pts = [], mn = [];
    for (const i of ids) { const n = notesFor(i); if (n) { pts.push(...(n.key_points || []).slice(0, 5)); mn.push(...(n.mnemonics || []).slice(0, 1)); } }
    return pts.length ? `## ${gi + 1}. ${label}\n` + pts.slice(0, 8).map(p => "- " + p).join("\n") + (mn.length ? "\n" + mn.slice(0, 2).map(m => "* " + m).join("\n") : "") : null;
  }).filter(Boolean);
  if (!lines.length) return toast("Pehle chapters ke notes ya podcast banao.");
  $("#n-prog").textContent = "Poori book ka summary ban raha hai...";
  try {
    const lang = S.cfg.lang, bid = S.book.id;
    const Sm = await ai.json(core.summarySys(lang), "DIGEST:\n" + lines.join("\n\n").slice(0, 70000), { maxTokens: 8000, tries: 2 });
    await db.put("summaries", `${bid}|${lang}`, Sm); S.summary = Sm; S.noteSel.clear(); renderNotes();
  } catch (e) { $("#n-prog").textContent = ""; err(e); }
}
function exportNotes(kind) {
  const whole = !S.noteSel.size, data = notesData(selectedGroups()), sm = whole ? S.summary : null;
  if (!data.length && !sm) return toast("Pehle notes banao.");
  const doc = core.notesDocument(S.book.name, data, sm), base = S.book.name.replace(/[^\w\u0900-\u097F-]+/g, "_");
  if (kind === "doc") { toast("Word file ban rahi hai..."); return makeDocxBlob(S.book.name, data, sm).then(b => download(base + "_notes.docx", b, b.type), err); }
  if (kind === "share") {
    const txt = core.notesText(S.book.name, data, sm);
    if (navigator.share) return navigator.share({ title: S.book.name + " notes", text: txt }).catch(() => {});
    return navigator.clipboard?.writeText(txt).then(() => toast("Copy ho gaya ✔"), () => download(base + "_notes.txt", txt, "text/plain"));
  }
  const f = document.createElement("iframe"); f.style.cssText = "position:fixed;width:0;height:0;border:0"; document.body.appendChild(f);
  f.srcdoc = doc; f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { err(e); } setTimeout(() => f.remove(), 60000); };
}

// ---------------------------------------------------------------- Interview
function renderIv() {
  const el = $("#v-iv");
  if (!S.book) { el.innerHTML = `<div class="card">Pehle <b>📚 Library</b> me PDF jodo.</div>`; return; }
  const sc = S.book.scores, avg = sc.length ? (sc.reduce((a, x) => a + x.score, 0) / sc.length).toFixed(1) : null;
  el.innerHTML = `<div class="card"><b>🎤 Interview Practice</b>
    <label class="f">Scope</label><select id="iv-scope"><option value="cur">Current part</option><option value="rand">Poori book (random)</option><option value="weak">Weak topics</option></select>
    <label class="f">Level</label><select id="iv-level"><option>easy</option><option selected>medium</option><option>hard</option></select>
    <label style="display:block;margin:8px 0"><input type="checkbox" id="iv-voice"> 🗣 Voice mode (sawal bolega, phir apne aap sunega)</label>
    <button class="btn primary" id="iv-new">❓ Naya sawal</button><button class="btn" id="iv-follow" disabled>↪ Cross-question</button></div>
    <div class="card"><div id="iv-q" style="font-size:18px">Interviewer: 'Naya sawal' dabao.</div>
    <textarea id="iv-ans" placeholder="Apna jawab likho ya 🎤 dabakar bolo..."></textarea>
    <button class="btn" id="iv-mic">🎤 Bolkar jawab do</button><button class="btn primary" id="iv-sub">✅ Jawab submit</button><div id="iv-prog" class="prog"></div><div id="iv-out"></div></div>
    <div class="card"><small class="muted">${sc.length ? `Ab tak ${sc.length} sawal · average ${avg}/10 · weak parts: ${weakIds().map(i => i + 1).join(", ") || "koi nahi"}` : "Abhi koi score nahi."}</small></div>`;
}
const weakIds = () => { const m = {}; for (const s of S.book.scores) (m[s.chunk] ||= []).push(s.score); return Object.keys(m).filter(k => m[k].reduce((a, b) => a + b, 0) / m[k].length < 6).map(Number); };
async function ivContextPart() {
  const sc = $("#iv-scope").value;
  let i = S.cur ?? 0;
  if (sc === "rand") i = Math.floor(Math.random() * S.parts.length);
  if (sc === "weak") { const w = weakIds(); i = w.length ? w[Math.floor(Math.random() * w.length)] : Math.floor(Math.random() * S.parts.length); }
  return [i, await db.get("parts", key(i))];
}
async function ivNew(follow) {
  if (!S.cfg.apiKey) return needKey();
  const prog = $("#iv-prog");
  try {
    if (follow && S.ivFollow) S.iv = { question: S.ivFollow, ideal_answer: "", chunk: S.iv?.chunk ?? 0 };
    else {
      prog.textContent = "Interviewer sawal soch raha hai...";
      const [i, part] = await ivContextPart();
      const d = await ai.json(core.ivqSys(S.cfg.lang, $("#iv-level").value, S.ivPrev.slice(-8), part.text.slice(0, 6000)), "Ask the question.", { maxTokens: 800, tries: 2 });
      S.iv = { question: d.question, ideal_answer: d.ideal_answer || "", chunk: i };
    }
    prog.textContent = ""; S.ivPrev.push(S.iv.question); S.ivFollow = "";
    $("#iv-q").textContent = "Interviewer: " + S.iv.question; $("#iv-ans").value = ""; $("#iv-out").innerHTML = ""; $("#iv-follow").disabled = true;
    await sp.speakText(core.speakable(S.iv.question), speakOpts());
    if ($("#iv-voice").checked) await micInto($("#iv-ans"), () => ivSubmit());
  } catch (e) { prog.textContent = ""; err(e); }
}
async function ivSubmit() {
  const ans = $("#iv-ans").value.trim();
  if (!S.iv || !ans) return toast("Pehle sawal lo aur jawab likho/bolo.");
  const prog = $("#iv-prog"); prog.textContent = "Jawab check ho raha hai...";
  try {
    const part = await db.get("parts", key(S.iv.chunk));
    const r = await ai.json(core.iveSys(S.cfg.lang, part.text.slice(0, 6000)), `QUESTION: ${S.iv.question}\nIDEAL ANSWER: ${S.iv.ideal_answer}\nCANDIDATE ANSWER: ${ans}`, { maxTokens: 1200, tries: 2 });
    const sc = Math.max(0, Math.min(10, parseInt(r.score) || 0));
    S.book.scores.push({ chunk: S.iv.chunk, q: S.iv.question, score: sc, ts: Date.now() }); await saveBook();
    prog.textContent = ""; S.ivFollow = r.follow_up || "";
    $("#iv-out").innerHTML = `<div class="score">Score: ${sc}/10</div><p>${esc(r.feedback)}</p><b>Chhoot gaye points:</b><ul>${(r.missed_points || []).map(x => `<li>${esc(x)}</li>`).join("")}</ul><b>Model answer:</b><p>${esc(r.model_answer)}</p><b>Cross-question:</b> ${esc(r.follow_up || "-")}`;
    $("#iv-follow").disabled = !S.ivFollow;
    await sp.speakText(core.speakable(`${r.feedback} ${r.model_answer}`), speakOpts());
  } catch (e) { prog.textContent = ""; err(e); }
}

// ---------------------------------------------------------------- Plan
function renderPlan() {
  const el = $("#v-plan");
  if (!S.book) { el.innerHTML = `<div class="card">Pehle <b>📚 Library</b> me PDF jodo.</div>`; return; }
  const pl = S.book.plan || {};
  const exam = pl.exam || S.cfg.exam || new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);
  el.innerHTML = `<div class="card"><b>📅 Study Plan</b>
    <label class="f">Exam / target date</label><input type="date" id="pl-exam" value="${exam}">
    <label class="f">Roz ke ghante</label><input type="number" id="pl-hours" min="0.5" max="14" step="0.5" value="${pl.hours || S.cfg.hours}">
    <label class="f">Tarika</label><select id="pl-mode"><option value="hours">Roz ke ghante ke hisaab se (jaldi khatam, baaki din revision)</option><option value="even" ${pl.mode === "even" ? "selected" : ""}>Exam tak barabar failao</option></select>
    <button class="btn primary" id="pl-save">📅 Plan banao / save</button><div id="pl-msg" class="prog"></div></div><div class="card" style="overflow:auto"><table id="pl-tbl"></table></div>`;
  drawPlan();
}
function drawPlan() {
  const exam = new Date($("#pl-exam").value + "T00:00:00"), hours = parseFloat($("#pl-hours").value) || 2, mode = $("#pl-mode").value;
  const { plan, msg } = core.makePlan(S.parts, new Date(), exam, hours, mode);
  $("#pl-msg").textContent = msg;
  const done = new Set(S.book.done), today = dstr(new Date());
  $("#pl-tbl").innerHTML = `<tr><th>Din</th><th>Date</th><th>Samay</th><th>Aaj kya</th></tr>` + plan.map((p, r) => {
    if (p.kind === "revision") return `<tr class="rev" data-rev="1"><td>${r + 1}</td><td>${dstr(p.date)}</td><td>-</td><td>🔁 Revision: Notes + Interview practice</td></tr>`;
    const nd = p.ids.filter(i => done.has(i)).length, all = nd === p.ids.length;
    return `<tr class="${all ? "done" : ""}" data-first="${p.ids.find(i => !done.has(i)) ?? p.ids[0]}"><td>${r + 1}</td><td>${dstr(p.date)}${dstr(p.date) === today ? " ⭐" : ""}</td><td>${fmtMin(p.mins)}</td><td>${p.ids.map(i => `${i + 1}. ${esc(S.parts[i].title)}`).join("<br>")}<br><small>${all ? "✔ Done" : nd + "/" + p.ids.length}</small></td></tr>`;
  }).join("");
}

// ---------------------------------------------------------------- Settings / About
async function openSettings() {
  const c = S.cfg, vs = sp.voicesFor(S.voices, L().tts);
  const vopt = sel => `<option value="">Auto</option>` + vs.map(v => `<option value="${esc(v.name)}" ${sel === v.name ? "selected" : ""}>${esc(v.name)} (${esc(v.lang)})</option>`).join("");
  modal(`<h3>⚙ Settings</h3>
    <label class="f">Google Gemini API key (FREE) — <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a></label><input type="password" id="s-key" value="${esc(c.apiKey)}" placeholder="AIza... / AQ...">
    <label class="f">Model (retire ho jaye to app khud naya dhundh leta hai)</label><input type="text" id="s-model" value="${esc(c.model)}">
    <label class="f">Podcast ek saath kitne bane (1–4)</label><input type="number" id="s-par" min="1" max="4" value="${c.parallel}">
    <label class="f">Voices (${L().label}) ${vs.length ? "" : "— ⚠ is bhasha ki awaaz phone me nahi mili: Phone Settings → Language → Text-to-speech → Google TTS → voice data install karo"}</label>
    <select id="s-v1">${vopt(c.voice1)}</select><select id="s-v2" style="margin-top:6px">${vopt(c.voice2)}</select>
    <button class="btn sm" id="s-test">🔊 Awaaz test</button>
    <label style="display:block;margin:8px 0"><input type="checkbox" id="s-auto" ${c.autoNext ? "checked" : ""}> Podcast khatam hone par agla part apne aap chalao</label>
    <label style="display:block;margin:8px 0"><input type="checkbox" id="s-wake" ${c.wake ? "checked" : ""}> Sunte waqt screen on rakho (screen band hone par awaaz ruk sakti hai)</label>
    <button class="btn primary" id="s-save">Save</button><button class="btn" id="s-about">ℹ About / Credits</button><button class="btn" id="m-close">Band karo</button>`);
}
function openAbout() {
  const C = CREDITS;
  modal(`<h3>ℹ ${esc(C.appName)} v${esc(C.version)}</h3>
    <p>Developed by <b>${esc(C.developer)}</b></p><p>Idea &amp; testing: <b>${esc(C.idea)}</b></p>
    <p class="muted">${esc(C.ai)}</p>
    <p class="muted"><small>Privacy: PDF aur sab data sirf aapke phone me. AI jawab ke liye book ka relevant text Google Gemini API ko jata hai (aapki apni free key). Free tier me Google data ko apne products sudharne me use kar sakta hai.</small></p>
    <button class="btn primary" id="m-close">OK</button>`);
}

// ---------------------------------------------------------------- events
function changeSpeed(d) {
  let i = SPEEDS.indexOf(S.cfg.speed); if (i < 0) i = SPEEDS.indexOf(1);
  S.cfg.speed = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, i + d))];
  $("#spd").textContent = S.cfg.speed + "x"; saveCfg(); player.restartLine();
}
document.addEventListener("click", async e => {
  const t = e.target.closest("button, [data-open], [data-openbook], [data-delbook], tr[data-first]"); if (!t) return;
  const id = t.id, d = t.dataset;
  try {
    if (d.v) return show(d.v);
    if (id === "spd-") return changeSpeed(-1);
    if (id === "spd+") return changeSpeed(1);
    if (id === "btn-settings") return openSettings();
    if (id === "m-close") return closeModal();
    if (id === "add-pdf") return $("#pdf-in").click();
    if (id === "install" && S.installEv) { S.installEv.prompt(); return; }
    if (id === "bk-exp") return download(`study-teacher-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await db.exportAll()), "application/json");
    if (id === "bk-imp") return $("#bk-in").click();
    if (d.openbook) { await openBook(d.openbook); toast("Book khul gayi ✔"); return show("teach"); }
    if (d.delbook) { if (!confirm("Is book ke podcasts/notes sab hat jayenge. Pakka?")) return;
      for (const s of ["parts", "lessons", "notes", "summaries"]) await db.delPrefix(s, d.delbook + "|");
      await db.del("books", d.delbook); if (S.book?.id === d.delbook) { S.book = null; S.parts = []; } return renderLib(); }
    // teacher
    if (d.open !== undefined) return openPlayer(+d.open);
    if (id === "t-all") { S.parts.forEach(p => S.sel.add(p.id)); return renderTeach(); }
    if (id === "t-todo") { S.sel = new Set(S.parts.filter(p => !S.lessons[p.id]).map(p => p.id)); return renderTeach(); }
    if (id === "t-none") { S.sel.clear(); return renderTeach(); }
    if (id === "t-gen") return genSelected();
    if (id === "t-stop" || id === "n-stop") { S.stop = true; return toast("Rok raha hoon (chalta hua part poora hoga)..."); }
    // player
    if (id === "pl-close") return closePlayer();
    if (id === "pl-play") return player.toggle();
    if (id === "pl-prev") return player.playAt(Math.max(0, player.i - 1));
    if (id === "pl-next") return player.playAt(player.i + 1);
    if (id === "pl-done") { const i = S.cur; const k = S.book.done.indexOf(i); k >= 0 ? S.book.done.splice(k, 1) : S.book.done.push(i); await saveBook(); t.textContent = k >= 0 ? "☐ Mark complete" : "✔ Complete"; return; }
    if (id === "pl-gen") { if (!S.cfg.apiKey) return needKey(); t.disabled = true; try { await ensureLesson(S.cur, m => { $("#pl-prog").textContent = m; }); await openPlayer(S.cur, true); } catch (x) { t.disabled = false; $("#pl-prog").textContent = ""; err(x); } return; }
    if (id === "q-go") { const i = $("#q-in"); const q = i.value; i.value = ""; return ask(q); }
    if (id === "q-mic") return micInto($("#q-in"), q => { $("#q-in").value = ""; ask(q); });
    // notes
    if (d.g !== undefined) { const g = +d.g; S.noteSel.has(g) ? S.noteSel.delete(g) : S.noteSel.add(g); return renderNotes(); }
    if (id === "n-all") { notesGroups().forEach((_, gi) => S.noteSel.add(gi)); return renderNotes(); }
    if (id === "n-none") { S.noteSel.clear(); return renderNotes(); }
    if (id === "n-sel") return genNotes(false);
    if (id === "n-whole") return genNotes(true);
    if (id === "n-sum") return genSummary();
    if (id === "n-print") return exportNotes("print");
    if (id === "n-doc") return exportNotes("doc");
    if (id === "n-share") return exportNotes("share");
    // interview
    if (id === "iv-new") return ivNew(false);
    if (id === "iv-follow") return ivNew(true);
    if (id === "iv-sub") return ivSubmit();
    if (id === "iv-mic") return micInto($("#iv-ans"), null);
    // plan
    if (id === "pl-save") { S.book.plan = { exam: $("#pl-exam").value, hours: parseFloat($("#pl-hours").value) || 2, mode: $("#pl-mode").value }; S.cfg.hours = S.book.plan.hours; await saveBook(); await saveCfg(); drawPlan(); return toast("Plan save ho gaya ✔"); }
    if (t.matches("tr[data-first]")) { await openPlayer(+t.dataset.first); return show("teach"); }
    // settings
    if (id === "s-save") {
      Object.assign(S.cfg, { apiKey: $("#s-key").value.trim(), model: $("#s-model").value.trim() || DEFAULT_CFG.model, parallel: Math.max(1, Math.min(4, +$("#s-par").value || 3)),
        voice1: $("#s-v1").value, voice2: $("#s-v2").value, autoNext: $("#s-auto").checked, wake: $("#s-wake").checked });
      await saveCfg(); closeModal(); return toast("Settings save ho gayi ✔");
    }
    if (id === "s-test") { const [v1, v2] = [$("#s-v1").value, $("#s-v2").value]; const [a, b] = sp.pickVoices(S.voices, L().tts, v1, v2);
      await sp.speakText("Namaste! Main Guru ji hoon.", { lang: L().tts, voice: a, rate: S.cfg.speed, pitch: 0.95 }); return sp.speakText("Namaste Guru ji, main Rahul hoon.", { lang: L().tts, voice: b, rate: S.cfg.speed, pitch: a === b ? 1.2 : 1.05 }); }
    if (id === "s-about") return openAbout();
  } catch (x) { err(x); }
});
document.addEventListener("change", async e => {
  const t = e.target;
  try {
    if (t.id === "pdf-in" && t.files[0]) { const f = t.files[0]; t.value = ""; return importPdf(f); }
    if (t.id === "bk-in" && t.files[0]) { const f = t.files[0]; t.value = ""; await db.importAll(JSON.parse(await f.text())); toast("Backup wapas aa gaya ✔"); return renderLib(); }
    if (t.classList.contains("sel")) { t.checked ? S.sel.add(+t.dataset.i) : S.sel.delete(+t.dataset.i); const b = $("#t-gen"); if (b) b.textContent = `🎙 Chune hue ke podcast banao (${S.sel.size})`; return; }
    if (t.id === "lang") { player.stop(); sp.stopSpeaking(); S.cfg.lang = t.value; await saveCfg(); await loadLang(); S.chat = []; if (!$("#player").classList.contains("hidden")) closePlayer(); return renderAll(); }
    if (["pl-exam", "pl-hours", "pl-mode"].includes(t.id)) return drawPlan();
  } catch (x) { err(x); }
});
document.addEventListener("keydown", e => { if (e.key === "Enter" && e.target.id === "q-in") { const q = e.target.value; e.target.value = ""; ask(q); } });
window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); S.installEv = e; if (S.view === "lib") renderLib(); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && player.state === "playing") wake(true); });

// ---------------------------------------------------------------- init
export async function init() {
  const cfg = await db.get("kv", "cfg"); if (cfg) S.cfg = { ...DEFAULT_CFG, ...cfg };
  if (/gemini-(2\.5|2\.0|1\.5)-flash/.test(S.cfg.model)) S.cfg.model = DEFAULT_CFG.model;          // retire ho chuke models
  ai.gap = S.cfg.gap;
  $("#lang").innerHTML = Object.entries(LANGS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join(""); $("#lang").value = S.cfg.lang;
  $("#spd").textContent = S.cfg.speed + "x";
  S.voices = await sp.loadVoices();
  db.persist();
  if (S.cfg.lastBook && await db.get("books", S.cfg.lastBook)) await openBook(S.cfg.lastBook);
  show(S.book ? "teach" : "lib");
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
}
window.__app = { S, createBook, exportNotes, show, openBook, ask, ensureLesson, genSelected, runBatch, player, changeSpeed, loadLang, importPdf, ivNew, ivSubmit, genNotes, genSummary, openPlayer, drawPlan, init };
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
