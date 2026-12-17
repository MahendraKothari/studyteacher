// ai.js — Google Gemini (free tier) client for the browser: throttle, retry, auto model discovery
import { parseJson } from "./core.js";
const BASE = "https://generativelanguage.googleapis.com/v1beta";

export function pickModel(names, avoid = "") {
  const ver = n => { const m = n.match(/^gemini-(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : 0; };
  const rank = n => n.includes("flash-lite") ? 2 : n.includes("flash") ? 1 : 0;
  const c = names.filter(n => n !== avoid && rank(n) > 0);
  c.sort((a, b) => (ver(b) - ver(a)) || ((+(!/preview|exp/.test(b))) - (+(!/preview|exp/.test(a)))) || (rank(b) - rank(a)));
  return c[0] || null;
}

export class Gemini {
  constructor(o) {
    this.getKey = o.getKey; this.getModel = o.getModel; this.setModel = o.setModel || (() => {});
    this.f = o.fetch || ((...a) => fetch(...a));
    this.sleep = o.sleep || (ms => new Promise(r => setTimeout(r, ms)));
    this.gap = o.gap ?? 5000; this.next = 0; this.log = o.log || (() => {});
  }
  async throttle() {                       // free tier per-minute limit se bachne ke liye calls ke beech gap
    const now = Date.now(), slot = Math.max(now, this.next);
    this.next = slot + this.gap;
    if (slot > now) await this.sleep(slot - now);
  }
  async listModels() {
    const res = await this.f(`${BASE}/models?pageSize=200`, { headers: { "x-goog-api-key": this.getKey() } });
    if (!res.ok) throw new Error("models list nahi mili: " + res.status);
    const d = await res.json(), out = [];
    for (const m of d.models || []) {
      const n = (m.name || "").replace("models/", "");
      if (!(m.supportedGenerationMethods || []).includes("generateContent") || !n.startsWith("gemini")) continue;
      if (/tts|image|embedding|live|audio|robotics|computer-use|vision/.test(n)) continue;
      out.push(n);
    }
    return out;
  }
  async call(system, messages, { maxTokens = 4000, json = false, signal } = {}) {
    const key = this.getKey();
    if (!key) throw new Error("Gemini API key nahi mili. ⚙ Settings me free key daalo (aistudio.google.com/apikey).");
    let model = this.getModel();
    const gen = { maxOutputTokens: maxTokens };
    if (json) gen.responseMimeType = "application/json";
    if (/flash/.test(model)) gen.thinkingConfig = { thinkingBudget: 0 };
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map(m => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.content }] })),
      generationConfig: gen,
    };
    let rediscovered = false;
    for (let attempt = 0; attempt < 5; attempt++) {
      await this.throttle();
      let res, text;
      try {
        res = await this.f(`${BASE}/models/${model}:generateContent`, {
          method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify(body), signal,
        });
        text = await res.text();
      } catch (e) {
        if (e.name === "AbortError") throw e;
        if (attempt < 4) { await this.sleep(3000 * (attempt + 1)); continue; }
        throw new Error("Internet / network problem: " + e.message);
      }
      if (res.ok) {
        const d = JSON.parse(text), c = (d.candidates || [])[0];
        if (!c) throw new Error("Gemini ne jawab nahi diya: " + JSON.stringify(d.promptFeedback || d).slice(0, 300));
        return ((c.content && c.content.parts) || []).map(p => p.text || "").join("");
      }
      const code = res.status, low = text.toLowerCase();
      if (code === 400 && gen.thinkingConfig) { delete gen.thinkingConfig; continue; }
      if ((code === 404 || code === 403) && !rediscovered && low.includes("model")) {
        rediscovered = true;                                   // model retire ho gaya -> naya khud dhundo
        try {
          const nm = pickModel(await this.listModels(), model);
          if (nm) { model = nm; this.setModel(nm); if (/flash/.test(nm) && !gen.thinkingConfig) gen.thinkingConfig = { thinkingBudget: 0 }; continue; }
        } catch { /* fall through */ }
      }
      if (code === 429 && low.replace(/[ _]/g, "").includes("perday"))
        throw new Error("Aaj ki free daily limit poori ho gayi. Kal dobara chalao (jo ban chuke wo skip honge).");
      if ([429, 500, 503].includes(code) && attempt < 4) { await this.sleep(20000 * (attempt + 1)); continue; }
      if (code === 429) throw new Error("Free limit (per-minute) poori ho gayi. 1-2 minute ruko aur dobara try karo.");
      if ([400, 401, 403].includes(code) && low.includes("api key")) throw new Error("Gemini API key galat/band hai. aistudio.google.com/apikey se nayi key banao.");
      throw new Error(`Gemini error ${code}: ${text.slice(0, 300)}`);
    }
    throw new Error("Gemini se jawab nahi mila, dobara try karo.");
  }
  async json(system, user, { maxTokens = 4000, tries = 2, signal } = {}) {
    let last;
    for (let i = 0; i < tries; i++) {
      const txt = await this.call(system, [{ role: "user", content: user }], { maxTokens, json: true, signal });
      try { return parseJson(txt); } catch (e) { last = e; }
    }
    throw new Error("Model ka output samajh nahi aaya: " + last.message);
  }
}
