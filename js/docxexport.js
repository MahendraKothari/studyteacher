// docxexport.js — Revision notes ko printable Word (.docx) me. lib = docx library (browser iife).
import { creditLine, CREDITS } from "./credits.js";

// groups: [[chapterLabel, [[partTitle, notes], ...]], ...]
export function buildDocx(lib, title, groups, summary) {
  const { Document, Paragraph, TextRun, HeadingLevel, Table, TableRow, TableCell, WidthType, ShadingType } = lib;
  const kids = [];
  const run = (t, o = {}) => new TextRun({ text: String(t ?? ""), font: "Arial", ...o });
  const para = (t, o = {}, ro = {}) => new Paragraph({ children: [run(t, ro)], spacing: { after: 80 }, ...o });
  const bullet = t => new Paragraph({ children: [run(t)], bullet: { level: 0 }, spacing: { after: 40 } });
  const shaded = (t, fill, bold = false) => para(t, { shading: { type: ShadingType.CLEAR, fill, color: "auto" } }, { bold });
  const head = (t, level, color) => new Paragraph({ heading: level, children: [run(t, { bold: true, color })], spacing: { before: 200, after: 100 } });
  const border = { style: "single", size: 4, color: "999999" }, borders = { top: border, bottom: border, left: border, right: border };
  const cell = (t, w, fill, bold) => new TableCell({
    width: { size: w, type: WidthType.DXA }, borders, margins: { top: 60, bottom: 60, left: 100, right: 100 },
    shading: fill ? { type: ShadingType.CLEAR, fill, color: "auto" } : undefined, children: [para(t, {}, { bold })],
  });
  const qa = arr => (arr || []).forEach(x => { kids.push(shaded("Q. " + x.q, "E2EFDA", true)); kids.push(para(x.a, { indent: { left: 240 } })); });

  kids.push(head(`${title} — Revision Notes`, HeadingLevel.TITLE, "1F4E79"));
  if (summary) {
    kids.push(head("⭐ Book at a glance", HeadingLevel.HEADING_1, "C00000"));
    kids.push(shaded(summary.overview || "", "FDE9D9"));
    kids.push(head("Must remember", HeadingLevel.HEADING_2, "1F4E79"));
    (summary.must_remember || []).forEach(x => kids.push(bullet(x)));
    if (summary.mnemonics?.length) { kids.push(head("🧠 Best mnemonics", HeadingLevel.HEADING_2, "BF9000")); summary.mnemonics.forEach(x => kids.push(shaded(x, "FFF2CC"))); }
    if (summary.top_interview_qa?.length) { kids.push(head("🎤 Top interview questions", HeadingLevel.HEADING_2, "C55A11")); qa(summary.top_interview_qa); }
  }
  groups.forEach(([label, parts], gi) => {
    kids.push(head(`${gi + 1}. ${label}`, HeadingLevel.HEADING_1, "1F4E79"));
    for (const [ptitle, n] of parts) {
      if (parts.length > 1) kids.push(head(ptitle, HeadingLevel.HEADING_3, "C55A11"));
      if (n.summary) kids.push(shaded(n.summary, "DEEBF7"));
      if (n.key_points?.length) { kids.push(head("🔑 Key points", HeadingLevel.HEADING_3, "1F4E79")); n.key_points.forEach(x => kids.push(bullet(x))); }
      if (n.definitions?.length) {
        kids.push(head("📖 Definitions", HeadingLevel.HEADING_3, "7030A0"));
        kids.push(new Table({ width: { size: 9600, type: WidthType.DXA }, columnWidths: [2800, 6800],
          rows: n.definitions.map(d => new TableRow({ children: [cell(d.term, 2800, "EADCF4", true), cell(d.meaning, 6800)] })) }));
      }
      if (n.formulas?.length) { kids.push(head("∑ Formulas", HeadingLevel.HEADING_3, "548235")); n.formulas.forEach(x => kids.push(bullet(x))); }
      if (n.mnemonics?.length) { kids.push(head("🧠 Yaad rakhne ki tricks", HeadingLevel.HEADING_3, "BF9000")); n.mnemonics.forEach(x => kids.push(shaded(x, "FFF2CC"))); }
      if (n.interview_qa?.length) { kids.push(head("🎤 Interview Q&A", HeadingLevel.HEADING_3, "C55A11")); qa(n.interview_qa); }
    }
  });
  kids.push(para(creditLine(), { spacing: { before: 300 } }, { size: 16, color: "666666" }));
  return new Document({
    creator: CREDITS.developer, title: `${title} — Revision Notes`,
    styles: { default: { document: { run: { font: "Arial", size: 21 } } } },
    sections: [{ properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1000, bottom: 1000, left: 1100, right: 1100 } } }, children: kids }],
  });
}

let loading = null;
export function loadDocxLib() {
  if (typeof window !== "undefined" && window.docx) return Promise.resolve(window.docx);
  if (!loading) loading = new Promise((res, rej) => {
    const s = document.createElement("script");
    s.src = new URL("./lib/docx.iife.js", import.meta.url).href;
    s.onload = () => res(window.docx); s.onerror = () => { loading = null; rej(new Error("Word export library load nahi hui.")); };
    document.head.appendChild(s);
  });
  return loading;
}
export async function makeDocxBlob(title, groups, summary) {
  const lib = await loadDocxLib();
  return lib.Packer.toBlob(buildDocx(lib, title, groups, summary));
}
