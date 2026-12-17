// speech.js — phone ki apni awaaz (offline TTS) + mic (Chrome speech recognition)
export const hasTTS = () => typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";

export function loadVoices() {
  return new Promise(res => {
    if (!hasTTS()) return res([]);
    const v = speechSynthesis.getVoices();
    if (v.length) return res(v);
    let fin = false;
    const f = () => { if (!fin) { fin = true; res(speechSynthesis.getVoices()); } };
    speechSynthesis.addEventListener?.("voiceschanged", f, { once: true });
    setTimeout(f, 1500);
  });
}
export const voicesFor = (voices, tag) => {
  const base = tag.split("-")[0].toLowerCase();
  const m = voices.filter(v => (v.lang || "").replace("_", "-").toLowerCase().startsWith(base));
  return m.sort((a, b) => (+((b.lang || "").replace("_", "-").toLowerCase() === tag.toLowerCase())) - (+((a.lang || "").replace("_", "-").toLowerCase() === tag.toLowerCase())));
};
export function pickVoices(voices, tag, n1, n2) {
  const m = voicesFor(voices, tag);
  const by = n => voices.find(v => v.name === n);
  const v1 = by(n1) || m[0] || null;
  const v2 = by(n2) || m.find(v => v !== v1) || v1;
  return [v1, v2];
}
export function segment(text, max = 180) {
  const out = []; let cur = "";
  for (const s of String(text).split(/(?<=[.!?।॥\n])\s+/)) {
    if (cur && (cur + " " + s).length > max) { out.push(cur); cur = s; } else cur = cur ? cur + " " + s : s;
  }
  if (cur) out.push(cur);
  return out.flatMap(x => x.length > max * 1.5 ? x.match(new RegExp(`.{1,${max}}(\\s|$)`, "g")) : [x]).map(x => x.trim()).filter(Boolean);
}

// Ek utterance bolta hai; end/error par resolve. Watchdog: kuch phones par 'end' event nahi aata.
function say(text, { lang, voice, rate = 1, pitch = 1 }, token) {
  return new Promise(res => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = voice?.lang || lang; if (voice) u.voice = voice; u.rate = rate; u.pitch = pitch;
    let fin = false;
    const end = () => { if (!fin) { fin = true; clearTimeout(wd); res(); } };
    const wd = setTimeout(end, Math.max(4000, (text.length * 110) / rate + 4000));
    u.onend = end; u.onerror = end;
    speechSynthesis.speak(u);
  });
}

export function speakText(text, opts) {            // jawab / sawal ke liye; stopSpeaking() se ruk sakta hai
  if (!hasTTS()) return Promise.resolve();
  speechSynthesis.cancel();
  const token = ++speakText.tok;
  return (async () => {
    for (const seg of segment(text)) { if (token !== speakText.tok) return; await say(seg, opts, token); }
  })();
}
speakText.tok = 0;
export function stopSpeaking() { speakText.tok++; if (hasTTS()) speechSynthesis.cancel(); }

export class LinePlayer {
  constructor({ getOpts, onLine, onEnd, onState }) {
    this.getOpts = getOpts; this.onLine = onLine || (() => {}); this.onEnd = onEnd || (() => {}); this.onState = onState || (() => {});
    this.lines = []; this.i = -1; this.state = "idle"; this.token = 0;
  }
  load(lines) { this.stop(); this.lines = lines; this.i = -1; }
  _set(s) { this.state = s; this.onState(s); }
  async playAt(i) {
    this.token++; const tok = this.token;
    if (hasTTS()) speechSynthesis.cancel();
    if (i < 0 || i >= this.lines.length) { this._set("idle"); this.onEnd(); return; }
    this.i = i; this._set("playing"); this.onLine(i);
    const line = this.lines[i], o = this.getOpts(line.speaker);
    for (const seg of segment(line.text)) {
      if (tok !== this.token) return;
      await say(seg, o, tok);
    }
    if (tok === this.token) this.playAt(i + 1);
  }
  pause() { if (this.state === "playing") { this.token++; if (hasTTS()) speechSynthesis.cancel(); this._set("paused"); } }
  resume() { if (this.state === "paused") this.playAt(Math.max(0, this.i)); }
  toggle() { if (this.state === "playing") this.pause(); else if (this.state === "paused") this.resume(); else this.playAt(this.i >= 0 && this.i < this.lines.length - 1 ? this.i : 0); }
  restartLine() { if (this.state === "playing") this.playAt(this.i); }     // speed badalne par
  stop() { this.token++; if (hasTTS()) speechSynthesis.cancel(); if (this.state !== "idle") this._set("idle"); }
}

// ---------------------------------------------------------------- mic
export const hasSTT = () => !!(typeof window !== "undefined" && (window.SpeechRecognition || window.webkitSpeechRecognition));
const sttMsg = e => ({
  "not-allowed": "Mic ki permission do (Chrome → ⋮ → Site settings → Microphone → Allow).",
  "service-not-allowed": "Mic/voice service allowed nahi hai. Chrome me permission do.",
  "no-speech": "Awaaz nahi suni. Mic dabakar turant bolo.",
  "audio-capture": "Mic nahi mila. Earphone/mic check karo.",
  "network": "Voice input ke liye internet chahiye.",
}[e] || `Voice input error: ${e}`);
export function listenOnce(lang) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return Promise.reject(new Error("Is browser me voice input nahi hai. Android par Chrome use karo."));
  stopSpeaking();                                   // echo se bachne ke liye pehle awaaz band
  return new Promise((res, rej) => {
    const r = new SR(); r.lang = lang; r.interimResults = false; r.maxAlternatives = 1; r.continuous = false;
    let got = false;
    r.onresult = e => { got = true; res(e.results[0][0].transcript); };
    r.onerror = e => rej(new Error(sttMsg(e.error)));
    r.onend = () => { if (!got) rej(new Error("Awaaz nahi suni. Dobara 🎤 dabao aur turant bolo.")); };
    try { r.start(); } catch (e) { rej(e); }
  });
}
