AI STUDY TEACHER — Android (PWA) — padhne ka poora saathi
===========================================================
Kya karta hai (sab phone par):
 • PDF book jodo -> app use "Auto" ya aapke chune hue parts me baant deta hai
 • Har part ka Guru ji + Rahul ka PODCAST (phone ki apni awaaz se, 11 bhashaon me)
 • Podcast ke beech 🎤 se cross-question poochho -> jawab awaaz me aata hai
 • Poori book ke REVISION NOTES (chapter-wise chun sakte ho) + "Book at a glance"; Word (.docx) / PDF print / Share
 • Interview practice: sawal, voice jawab, score, model answer, cross-question, weak topics
 • Study plan (exam date + roz ke ghante)
 • Sab data phone ki memory me save: bina internet ke podcasts/notes padh-sun sakte ho (revision ke liye)
 • Backup/Restore (⬇ / ⬆) — phone badalne par bhi data wapas

STEP 1 — App ko ONLINE rakho (ek baar, free). PWA ko HTTPS chahiye (mic aur install ke liye).
 A) GitHub Pages (sabse aasan):
    1. github.com par free account -> New repository (naam: studyteacher, Public)
    2. "uploading an existing file" -> is folder ke SAARE files/folders (index.html, js, sw.js, ...) drag-drop -> Commit
    3. Repo -> Settings -> Pages -> Source: "Deploy from a branch" -> main / (root) -> Save
    4. 1-2 minute baad link milega: https://<aapka-naam>.github.io/studyteacher/
 B) Netlify Drop: app.netlify.com/drop par poora folder drag-drop karo -> link mil jayega.
 C) Sirf computer par test: folder me terminal kholo -> python3 -m http.server 8000 -> Chrome me http://localhost:8000
    (phone par mic/install ke liye HTTPS wala link chahiye)

STEP 2 — Phone par (Android + Chrome)
 1. Chrome me link kholo -> ⋮ menu -> "Install app" (ya "Add to Home screen"). Ab ye normal app ki tarah khulega.
 2. ⚙ Settings -> FREE Gemini key: aistudio.google.com/apikey (Google login) -> key paste -> Save.
    (Har student apni free key use kare. Key sirf us phone me save hoti hai.)
 3. Awaaz: Phone Settings -> Language -> Text-to-speech -> Google TTS -> Hindi/English voice data install karo
    (offline sunne ke liye bhi yehi chahiye).
 4. Pehli baar 🎤 dabane par Chrome mic permission maangega -> Allow.
 5. 📚 Library -> "＋ PDF jodo" -> parts (Auto ya khud) -> 🎧 Teacher -> parts chuno -> "podcast banao" -> part par tap karke suno.

Dhyan rakhne wali baatein (sachchai):
 • AI jawab/podcast/notes banane ke liye internet + Gemini free key chahiye. Ek baar ban gaye to sab phone me save hai
   aur offline padh-sun sakte ho. Free tier ki daily/minute limit hoti hai — limit lage to baad me "baaki wale" chuno.
 • Awaaz phone ki hoti hai (Google TTS), isliye quality phone/voice par nirbhar hai. Chrome me screen band hone par awaaz
   ruk sakti hai — isliye app "screen on" rakhta hai (Settings me on/off). Earphone lagakar sunna behtar.
 • Voice input (🎤) Chrome ki service se chalta hai, internet chahiye.
 • Bahut badi PDF (100 MB+) phone me bhaari ho sakti hai; usse chhote hisson me baantkar jodo.
 • Scanned (photo wali) PDF me text nahi hota — pehle OCR / "searchable PDF" banao.
 • Privacy: PDF phone se bahar nahi jati; AI ke liye book ka text Google Gemini ko jata hai. Sirf wahi PDF jodo jiska haq aapko hai.
 • Ye PWA hai (Play Store wali native APK nahi). Play Store par daalna ho to pwabuilder.com se is link ko APK/AAB me wrap kiya ja sakta hai.

Credit / About: js/credits.js me naam badal sakte ho. App ke About me "Developed by ... | AI-assisted development (Claude, Anthropic)" dikhta hai.
Desktop (Windows/Linux) wala alag app study_teacher folder me hai; dono ek jaise prompts use karte hain.
