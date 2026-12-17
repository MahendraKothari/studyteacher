// credits.js — About screen aur exported notes ke footer me dikhne wala credit.
// Sirf wahi likho jo sach hai; role/naam yahin se badal sakte ho.
export const CREDITS = {
  appName: "AI Study Teacher",
  version: "1.0",
  developer: "Muskan Maheshwari",
  idea: "Mahendra",                       // idea, requirements aur testing
  ai: "AI-assisted development (Claude, Anthropic)",
};
export const creditLine = () => `${CREDITS.appName} — Developed by ${CREDITS.developer} | Idea & testing: ${CREDITS.idea} | ${CREDITS.ai}`;
