// core.js — DOM-free logic: languages, PDF text -> parts, plan, search, prompts, notes HTML
export const esc = s => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// ---------------------------------------------------------------- languages
const L = (label, name, script, tts) => ({
  label, name, script, tts, mic: tts,
  prompt: script
    ? `${name} in its native ${script} script (natural spoken style, like a friendly Indian teacher). Keep technical terms (e.g. deadlock, pointer, cache, normalization) in English using Roman letters.`
    : `Simple, clear ${name}, conversational.`,
});
export const LANGS = {
  hinglish: L("हिन्दी + English terms (Hinglish)", "Hindi", "Devanagari", "hi-IN"),
  english: L("English (Indian accent)", "Indian English", null, "en-IN"),
  english_us: L("English (US accent)", "American English", null, "en-US"),
  marathi: L("मराठी (Marathi)", "Marathi", "Devanagari", "mr-IN"),
  gujarati: L("ગુજરાતી (Gujarati)", "Gujarati", "Gujarati", "gu-IN"),
  bengali: L("বাংলা (Bengali)", "Bengali", "Bengali", "bn-IN"),
  tamil: L("தமிழ் (Tamil)", "Tamil", "Tamil", "ta-IN"),
  telugu: L("తెలుగు (Telugu)", "Telugu", "Telugu", "te-IN"),
  kannada: L("ಕನ್ನಡ (Kannada)", "Kannada", "Kannada", "kn-IN"),
  malayalam: L("മലയാളം (Malayalam)", "Malayalam", "Malayalam", "ml-IN"),
  urdu: L("اردو (Urdu)", "Urdu", "Arabic/Nastaliq", "ur-IN"),
};
export const langPrompt = id => (LANGS[id] || LANGS.hinglish).prompt;

// ---------------------------------------------------------------- PDF page text (pdf.js text items)
export function pageText(items) {
  let out = "", lastY = null, endX = null;
  for (const it of items) {
    if (!("str" in it)) continue;
    const tr = it.transform || null;
    const x = tr ? tr[4] : null, y = tr ? tr[5] : null;
    if (lastY !== null && y !== null && Math.abs(y - lastY) > 2) {
      if (!out.endsWith("\n")) out += "\n";
    } else if (out && !out.endsWith("\n") && !out.endsWith(" ") && endX !== null && x !== null && it.str && !it.str.startsWith(" ")) {
      if (x - endX > (it.height || 10) * 0.2) out += " ";
    }
    out += it.str;
    if (it.hasEOL) out += "\n";
    if (y !== null) lastY = y;
    endX = x !== null ? x + (it.width || 0) : null;
  }
  return out;
}

// ---------------------------------------------------------------- parts (port of desktop logic)
export const clean = t => t.replace(/-\n(?=[a-z])/g, "").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();

export function splitText(text, maxChars) {
  if (text.length <= maxChars) return [text];
  const parts = []; let cur = "";
  for (let para of text.split(/\n\s*\n|\n/)) {
    if (cur && cur.length + para.length + 1 > maxChars) { parts.push(cur); cur = ""; }
    while (para.length > maxChars) { parts.push(para.slice(0, maxChars)); para = para.slice(maxChars); }
    cur += para + "\n";
  }
  if (cur.trim()) parts.push(cur);
  if (parts.length > 1 && parts[parts.length - 1].length < maxChars * 0.25) {
    const last = parts.pop(); parts[parts.length - 1] += "\n" + last;
  }
  return parts;
}

export function sectionsFrom(pages, toc) {
  const n = pages.length, seen = new Set(), top = [];
  for (const [lvl, t, p] of toc || []) {
    const title = (t || "").trim();
    if (lvl !== 1 || !title) continue;
    const pg = Math.max(1, Math.min(p, n)), k = pg + "|" + title;
    if (!seen.has(k)) { seen.add(k); top.push([pg, title]); }
  }
  top.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  const secs = [];
  if (top.length >= 3) {
    top.forEach(([pg, title], i) => {
      const start = pg - 1;
      let end = i + 1 < top.length ? top[i + 1][0] - 1 : n;
      if (end <= start) end = start + 1;
      secs.push([title, start, end]);
    });
  } else {
    for (let s = 0; s < n; s += 12) secs.push([`Pages ${s + 1}-${Math.min(s + 12, n)}`, s, Math.min(s + 12, n)]);
  }
  return secs;
}

function buildOnce(pages, toc, nParts) {
  const secs = [];
  for (const [title, s, e] of sectionsFrom(pages, toc)) {
    const text = clean(pages.slice(s, e).join("\n"));
    if (text.length >= 80) secs.push([title, text, s, e]);
  }
  const total = secs.reduce((a, x) => a + x[1].length, 0);
  const target = Math.max(2000, total / Math.max(1, nParts));
  const out = []; let buf = [], buflen = 0;
  const flush = () => {
    if (!buf.length) return;
    out.push({
      title: buf.length === 1 ? buf[0][0] : `${buf[0][0]} … ${buf[buf.length - 1][0]}`,
      chapter: buf[0][0], pages: [buf[0][2] + 1, buf[buf.length - 1][3]],
      text: buf.map(b => b[1]).join("\n\n"),
    });
    buf = []; buflen = 0;
  };
  for (const [title, text, s, e] of secs) {
    if (text.length > 1.4 * target) {
      flush();
      const k = Math.max(2, Math.round(text.length / target));
      const parts = splitText(text, Math.ceil(text.length / k) + 500);
      parts.forEach((pt, j) => out.push({ title: `${title} (Part ${j + 1}/${parts.length})`, chapter: title, pages: [s + 1, e], text: pt.trim() }));
    } else {
      if (buf.length && buflen + text.length > 1.3 * target) flush();
      buf.push([title, text, s, e]); buflen += text.length;
      if (buflen >= 0.9 * target) flush();
    }
  }
  flush();
  out.forEach((c, i) => { c.id = i; });
  return out;
}

export function buildChunks(pages, toc, nParts) {
  let best = null;
  for (const f of [1.0, 0.9, 0.8, 1.1, 0.7, 1.2, 1.3, 0.6, 1.5, 0.5, 1.75, 2.0]) {
    const out = buildOnce(pages, toc, Math.max(1, Math.round(nParts * f)));
    if (best === null || Math.abs(out.length - nParts) < Math.abs(best.length - nParts)) best = out;
    if (best.length === nParts) break;
  }
  return best;
}
export const autoParts = T => Math.max(1, Math.min(150, Math.round(T / 20000)));
export const minParts = T => Math.max(1, Math.ceil(T / 100000));

export function chapterGroups(parts) {
  const groups = [], idx = new Map();
  for (const c of parts) {
    const k = c.chapter || c.title;
    if (!idx.has(k)) { idx.set(k, groups.length); groups.push([k, []]); }
    groups[idx.get(k)][1].push(c.id);
  }
  return groups;
}

// ---------------------------------------------------------------- study plan
export const chunkMinutes = len => Math.floor(Math.min(120, Math.max(20, 40 * len / 12000)));
const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };

export function makePlan(parts, start, exam, hours, mode = "hours", revisionRatio = 0.2) {
  const n = parts.length;
  start = new Date(start.getFullYear(), start.getMonth(), start.getDate());
  exam = new Date(exam.getFullYear(), exam.getMonth(), exam.getDate());
  const days = Math.round((exam - start) / 864e5);
  if (days < 1) return { plan: [], msg: "Exam date aaj se baad ki rakho." };
  if (n === 0) return { plan: [], msg: "Pehle koi book jodo." };
  const budget = Math.max(15, hours * 60);
  const mins = parts.map(c => c.mins);
  const total = mins.reduce((a, b) => a + b, 0);
  const minRev = days >= 5 ? Math.max(1, Math.round(days * revisionRatio)) : 0;
  const studyCap = Math.max(1, days - minRev);
  let dayLists = [];
  if (mode === "hours") {
    let cur = [], used = 0;
    parts.forEach((c, i) => {
      if (cur.length && used + mins[i] > budget) { dayLists.push(cur); cur = []; used = 0; }
      cur.push(c.id); used += mins[i];
    });
    if (cur.length) dayLists.push(cur);
  }
  const compressed = mode === "hours" && dayLists.length > studyCap;
  if (mode !== "hours" || compressed) {
    dayLists = Array.from({ length: studyCap }, () => []);
    let cum = 0;
    parts.forEach((c, i) => {
      const mid = cum + mins[i] / 2;
      dayLists[Math.min(studyCap - 1, Math.floor(mid / total * studyCap))].push(c.id);
      cum += mins[i];
    });
    dayLists = dayLists.filter(d => d.length);
  }
  const byId = new Map(parts.map((c, i) => [c.id, mins[i]]));
  const plan = [];
  for (let d = 0; d < days; d++) {
    const date = addDays(start, d);
    if (d < dayLists.length) plan.push({ date, kind: "study", ids: dayLists[d], mins: dayLists[d].reduce((a, i) => a + byId.get(i), 0) });
    else plan.push({ date, kind: "revision", ids: [], mins: 0 });
  }
  const needH = total / studyCap / 60;
  let msg = `${n} parts, kul ~${(total / 60).toFixed(1)} ghante ka kaam. ${dayLists.length} din padhai + ${days - dayLists.length} din revision/interview practice. ` +
    `Exam tak (revision chhodkar) kam se kam ~${needH.toFixed(1)} ghante/din chahiye.`;
  if (compressed) msg += `  ⚠ Aapke ${hours} ghante/din se exam tak poora nahi hoga — plan exam tak failaya gaya hai (roz ~${needH.toFixed(1)}h).`;
  else if (mode === "hours") msg += `  ✔ ${hours} ghante/din me padhai ${dayLists.length} din me khatam.`;
  if (mode === "hours" && Math.max(...mins) > budget) msg += `  ℹ Ek part ~${Math.max(...mins)} min ka hai jo roz ke ${hours} ghante se bada hai, isliye roz 1 part hi aayega.`;
  else if (mode !== "hours") msg += "  (Exam tak barabar failaya gaya.)";
  return { plan, msg };
}

// ---------------------------------------------------------------- search (BM25) for doubts
const tok = s => (s.toLowerCase().match(/[a-z0-9_\u0900-\u0DFF\u0600-\u06FF]+/g) || []);
export class Retriever {
  constructor(parts, win = 1200) {
    this.docs = [];
    for (const c of parts) for (let i = 0; i < c.text.length; i += win) {
      const seg = c.text.slice(i, i + win + 200);
      this.docs.push({ cid: c.id, seg, toks: tok(seg) });
    }
    this.N = Math.max(1, this.docs.length);
    this.avg = this.docs.length ? this.docs.reduce((a, d) => a + d.toks.length, 0) / this.N : 1;
    this.df = new Map();
    for (const d of this.docs) for (const w of new Set(d.toks)) this.df.set(w, (this.df.get(w) || 0) + 1);
  }
  search(query, k = 4, boost = null) {
    const q = tok(query), scored = [];
    for (const d of this.docs) {
      if (!d.toks.length) continue;
      const tf = new Map();
      for (const w of d.toks) tf.set(w, (tf.get(w) || 0) + 1);
      let s = 0;
      for (const w of q) if (tf.has(w)) {
        const df = this.df.get(w), f = tf.get(w);
        s += Math.log(1 + (this.N - df + 0.5) / (df + 0.5)) * f * 2.2 / (f + 1.2 * (0.25 + 0.75 * d.toks.length / this.avg));
      }
      if (boost !== null && d.cid === boost) s *= 1.3;
      if (s > 0) scored.push([s, d]);
    }
    scored.sort((a, b) => b[0] - a[0]);
    return scored.slice(0, k).map(([, d]) => d);
  }
}

// ---------------------------------------------------------------- JSON from the model (with repair of cut-off output)
export function parseJson(txt) {
  let t = String(txt).trim().replace(/^```(?:json)?\s*|\s*```$/g, "");
  const starts = [t.indexOf("{"), t.indexOf("[")].filter(i => i >= 0);
  if (!starts.length) throw new Error("Model ne JSON nahi diya");
  const body = t.slice(Math.min(...starts));
  const end = Math.max(body.lastIndexOf("}"), body.lastIndexOf("]"));
  try { return JSON.parse(body.slice(0, end + 1)); }
  catch (e0) {
    let pos = body.length;
    for (let n = 0; n < 80; n++) {
      const k = body.lastIndexOf("}", pos - 1);
      if (k < 0) break;
      for (const tail of ["]}", "}]}", "]}}"]) {
        try { const d = JSON.parse(body.slice(0, k + 1) + tail); if (d && typeof d === "object" && !Array.isArray(d)) return d; } catch { /* next */ }
      }
      pos = k;
    }
    throw e0;
  }
}

// ---------------------------------------------------------------- prompts
export const lessonSys = (lang, turns) => `You are 'Guru ji', a warm, expert Indian teacher preparing a student for competitive exams (BARC OCES / GATE) and technical interviews.
Turn the supplied book text into a PODCAST-STYLE LESSON: a lively dialogue between Guru ji (teacher) and Rahul (curious student).
Rules:
- Facts must come ONLY from the supplied text. Analogies/stories you add must be clearly everyday analogies, not new facts.
- Teaching flow: hook (story or real-life analogy) -> core concepts step by step -> worked example -> common mistakes/traps -> a memory trick (mnemonic) -> quick recap.
- Rahul asks natural doubts and cross-questions; Guru ji sometimes asks Rahul 2-3 check questions and Rahul answers (sometimes slightly wrong, then Guru ji corrects).
- ${turns} turns. Each turn 1-4 short sentences, easy to listen to. NO markdown, NO bullet symbols, NO code blocks. Read formulas and code in words.
- Language: ${langPrompt(lang)}
Return ONLY valid JSON, nothing else:
{"title": str,
 "dialogue": [{"speaker": "Guru ji" | "Rahul", "text": str}],
 "key_points": [str, ...],
 "mnemonics": [str, ...],
 "interview_qa": [{"q": str, "a": str}, ...]}
key_points: 6-10 crisp revision points. interview_qa: 5-8 questions an interviewer could ask on this part, with short model answers.`;

export const notesSys = lang => `You are an expert teacher making EXAM-ORIENTED REVISION NOTES from the supplied book text, for fast memorization.
Use ONLY the text for facts. Be crisp. Language: ${langPrompt(lang)}
Return ONLY valid JSON:
{"summary": str (3-5 sentences),
 "key_points": [8-15 short lines],
 "definitions": [{"term": str, "meaning": str}]  (max 10),
 "formulas": [str]  (max 8, plain text, may be empty),
 "mnemonics": [str]  (2-5 memory tricks or tiny stories),
 "interview_qa": [{"q": str, "a": str}]  (5-8)}`;

export const summarySys = lang => `You are an expert teacher. From the chapter-wise revision digest below, write a 'BOOK AT A GLANCE' sheet so a student can revise the WHOLE book in one sitting.
Language: ${langPrompt(lang)}
Return ONLY valid JSON:
{"overview": str (6-10 sentences),
 "must_remember": [30-40 short, most important points across the book, each prefixed with its chapter number or name],
 "mnemonics": [up to 12 best memory tricks],
 "top_interview_qa": [{"q": str, "a": str}]  (12-18 most likely interview questions)}`;

export const doubtSys = (lang, title, ctx) => `You are 'Guru ji', a patient Indian teacher. The student asks a doubt while studying a book. Use the BOOK CONTEXT below first.
Your answer will be READ ALOUD: plain spoken text only, no markdown, no bullets, no symbols, maximum about 120 words.
If the book context does not cover it, say so in one short sentence, then answer from general knowledge and say it is general knowledge.
End with ONE short cross-question to check the student's understanding.
Language: ${langPrompt(lang)}

CURRENT CHAPTER: ${title}

BOOK CONTEXT:
${ctx}`;

export const ivqSys = (lang, level, prev, ctx) => `You are a strict but fair interviewer for BARC OCES / technical interviews (Computer Science).
Using ONLY the context, ask ONE interview question of difficulty '${level}'. Do not repeat these earlier questions: ${JSON.stringify(prev)}
Language: ${langPrompt(lang)}
Return ONLY JSON: {"question": str, "ideal_answer": str}  (ideal_answer: 2-5 sentences)

CONTEXT:
${ctx}`;

export const iveSys = (lang, ctx) => `You are a strict but fair interviewer evaluating a candidate's spoken answer. Compare with the ideal answer and context.
Language: ${langPrompt(lang)}
Return ONLY JSON: {"score": integer 0-10, "feedback": str (2-3 spoken sentences, no markdown),
 "missed_points": [str], "model_answer": str (spoken, max 90 words, no markdown),
 "follow_up": str (one sharper cross-question on the same topic)}

CONTEXT:
${ctx}`;

export const speakable = t => String(t || "").replace(/[*#`_>~|]/g, "").replace(/\s+/g, " ").trim();

// ---------------------------------------------------------------- notes (lesson fallback, HTML, text)
export function notesFromLesson(L) {
  return L ? { summary: "", key_points: L.key_points || [], definitions: [], formulas: [], mnemonics: L.mnemonics || [], interview_qa: L.interview_qa || [] } : null;
}
const CSS = `body{font-family:system-ui,Arial,sans-serif;max-width:820px;margin:auto;padding:14px;color:#222}h1{color:#1F4E79}h2{background:#1F4E79;color:#fff;padding:6px 10px;border-radius:6px}h3{color:#C55A11;margin:14px 0 4px}
.kp{background:#DEEBF7;border-left:5px solid #2E75B6;padding:6px 12px;border-radius:4px}.mn{background:#EADCF4;border-left:5px solid #7030A0;padding:6px 12px;border-radius:4px}.fm{background:#FFE6CC;border-left:5px solid #C55A11;padding:6px 12px;border-radius:4px}
table{border-collapse:collapse;width:100%;margin:6px 0}th{background:#548235;color:#fff;text-align:left}th,td{border:1px solid #999;padding:5px 7px;vertical-align:top}tr:nth-child(even) td{background:#F2F2F2}.qa th{background:#C00000}li{margin:2px 0}`;
const ul = a => (a && a.length) ? "<ul>" + a.map(x => `<li>${esc(x)}</li>`).join("") + "</ul>" : "";
const qaTable = qa => (qa && qa.length) ? `<table class="qa"><tr><th>Interview Q</th><th>Answer</th></tr>${qa.map(x => `<tr><td>${esc(x.q)}</td><td>${esc(x.a)}</td></tr>`).join("")}</table>` : "";

export function noteBlockHtml(N) {
  let h = "";
  if (N.summary) h += `<p><i>${esc(N.summary)}</i></p>`;
  if (N.key_points?.length) h += `<h3>Key points</h3><div class="kp">${ul(N.key_points)}</div>`;
  if (N.definitions?.length) h += `<h3>Definitions</h3><table><tr><th>Term</th><th>Meaning</th></tr>${N.definitions.map(d => `<tr><td><b>${esc(d.term)}</b></td><td>${esc(d.meaning)}</td></tr>`).join("")}</table>`;
  if (N.formulas?.length) h += `<h3>Formulas</h3><div class="fm">${ul(N.formulas)}</div>`;
  if (N.mnemonics?.length) h += `<h3>Yaad rakhne ki tricks</h3><div class="mn">${ul(N.mnemonics)}</div>`;
  if (N.interview_qa?.length) h += `<h3>Interview Q&amp;A</h3>${qaTable(N.interview_qa)}`;
  return h;
}
export function summaryHtml(S) {
  if (!S) return "";
  return `<h2>⭐ Book at a glance</h2><p>${esc(S.overview)}</p><h3>Must remember</h3><div class="kp">${ul(S.must_remember)}</div>` +
    (S.mnemonics?.length ? `<h3>Best memory tricks</h3><div class="mn">${ul(S.mnemonics)}</div>` : "") +
    (S.top_interview_qa?.length ? `<h3>Top interview questions</h3>${qaTable(S.top_interview_qa)}` : "");
}
// groups: [[chapterLabel, [[partTitle, notes], ...]], ...]
export function notesBodyHtml(groups, summary) {
  let h = summaryHtml(summary);
  groups.forEach(([label, parts], gi) => {
    h += `<h2>${gi + 1}. ${esc(label)}</h2>`;
    for (const [pt, N] of parts) h += (parts.length > 1 ? `<h3 style="color:#1F4E79">${esc(pt)}</h3>` : "") + noteBlockHtml(N);
  });
  return h;
}
export const notesDocument = (title, groups, summary) =>
  `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body><h1>${esc(title)} — Revision Notes</h1>${notesBodyHtml(groups, summary)}</body></html>`;
export function notesText(title, groups, summary) {
  const out = [`${title} — Revision Notes`, ""];
  if (summary) { out.push("BOOK AT A GLANCE", summary.overview || "", ...(summary.must_remember || []).map(x => "• " + x), ""); }
  groups.forEach(([label, parts], gi) => {
    out.push(`${gi + 1}. ${label}`);
    for (const [, N] of parts) {
      (N.key_points || []).forEach(x => out.push("• " + x));
      (N.mnemonics || []).forEach(x => out.push("🧠 " + x));
      (N.interview_qa || []).forEach(x => out.push(`Q: ${x.q}\nA: ${x.a}`));
    }
    out.push("");
  });
  return out.join("\n");
}
