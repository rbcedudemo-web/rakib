# Decision Log

| Date | Decision | By |
| --- | --- | --- |
| 6 Dec 2026 | School LMS demo: school admin + school teacher roles separate from RBC staff; homework with text/photos, marks and comment; AI marking shown as a paid add-on (off); guardian SMS shown as text only (no paid SMS service) | Claude (told Rakib) |
| 6 Dec 2026 | Reports: answer-sheet photos deleted after 30 days, results kept 365 days for student, teacher and admin; all can download Excel and PDF; parts named আমার দূরশিক্ষণ / আমার স্কুল | Rakib |
| 5 Dec 2026 | Live class = Zoom/Meet-style room (teacher live, chat, students speak when the teacher allows), not YouTube; no recordings for students, RBC keeps them | Rakib |
| 5 Dec 2026 | Teachers' portal shows the live schedule (own classes + who teaches what, when), set by admin | Rakib |
| 5 Dec 2026 | Video rooms on LiveKit Cloud free Build plan (100ms and Daily.co both asked for a credit card; Rakib has only a debit card). No RBC recording for now | Rakib / Claude |
| 5 Dec 2026 | Screen recording: blocked in the Android app; web shows a moving student-ID watermark (browsers cannot block it) | Claude (told Rakib) |
| 5 Dec 2026 | Login: mobile or email + password; code (demo 123456) only for a new account or a forgotten password; max 2 devices per student, 3rd login can sign out the oldest | Rakib (2 Dec) / Claude |
| 5 Dec 2026 | "আমার দূরশিক্ষণ" package unlocks exams and AI Tutor per class; videos and notes free; demo payment is UI only | Rakib (2 Dec) / Claude |
| 5 Dec 2026 | Class change upward only with admin approval; 3 lower-class tries = 7-day block; no package carries over | Rakib (2 Dec) |
| 5 Dec 2026 | Notice moves from the menu to a bell icon popup, shown once per new notice | Rakib (2 Dec) |
| 5 Dec 2026 | AI Tutor shows "this is an AI, not a person" (Anthropic guidance for services used by minors) | Claude |
| 22 Nov 2026 | Phase 1 is an investor demo: web + Android, no iOS, free tools only | Rakib |
| 22 Nov 2026 | Live class and payment as UI only; no IPTV or LMS licence now | Rakib |
| 22 Nov 2026 | Demo content: Class 9–10 Bangla, Math, English; AI exams per lesson | Rakib |
| 23 Nov 2026 | Signup with class + version (+ group for 9–12); ordered lessons unlock at 50% watched; highest score counts | Rakib |
| 23 Nov 2026 | Demo Build Guideline approved; repository `rbcedudemo-web/rakib` (name kept) | Rakib |
| 23 Nov 2026 | Monorepo with npm workspaces; Next.js 15 + Tailwind 3 for web; shared TS package for tokens, text and rules | Claude (per guideline stack) |
| 23 Nov 2026 | Brand colours from the Bangladesh flag (green primary, red accent used sparingly); Hind Siliguri font, self-hosted | Claude (proposal, open to Rakib's change) |
| 23 Nov 2026 | Default language Bangla; choice kept in a cookie | Claude |
| 23 Nov 2026 | Lesson version comes from its subject (no separate column), so they cannot disagree | Claude |
| 23 Nov 2026 | Demo OTP issues sessions on the server through Supabase magic-link tokens; each phone user has an internal address that never receives mail | Claude |
| 23 Nov 2026 | New phone numbers always become students; teachers and admins are created by an admin | Claude |
| 23 Nov 2026 | Class 9–10 subject list beyond Bangla/English/Math follows NCTB SSC structure [Inferred]; English Medium and Madrasa get only the three demo subjects until the admin adds theirs | Claude |
| 23 Nov 2026 | Database setup is one SQL file pasted into the Supabase SQL Editor, so no database password leaves Rakib | Claude |
| 23 Nov 2026 | Hosting on Vercel Hobby (project rakib, https://rakib-azure.vercel.app); table/function grants to API roles are explicit in a migration instead of relying on project defaults | Claude |
| 25 Nov 2026 | AI question bank runs as a Next.js server action on Vercel (up to 300 s) instead of a Supabase Edge Function, so the API key lives in one place (Vercel) | Claude |
| 25 Nov 2026 | Questions made with `claude-opus-5-5` using JSON structured output, then checked again in code; refusal fallback on; about $0.30–0.60 per lesson | Claude |
| 25 Nov 2026 | Exam marks per question come from the lesson's exam settings; questions drawn at random and options shuffled per attempt; 30 s grace after the timer for slow networks | Claude |
| 25 Nov 2026 | Written answers are saved as photos and wait for marking until D5 (AI marking + teacher review) | Claude |
| 25 Nov 2026 | Rakib writes his own 30 MCQs per lesson; each attempt draws the exam's count at random from them. Bulk import: fixed-format Word/text is free (no AI); PDF import uses Claude Sonnet 5.5 because Bangla text in PDFs often cannot be read reliably without it | Rakib / Claude |
| 25 Nov 2026 | Android app is a native Expo shell around the student portal (same accounts and features); APK built by GitHub Actions. Built early, parked until after D5/D6 at Rakib's request | Rakib / Claude |
| 25 Nov 2026 | Order after exams (Rakib): teacher review + reports, then AI Tutor + AI marking, Android last | Rakib |
| 25 Nov 2026 | Teacher marks: 0 to the question's marks in steps of 0.5; teacher comment shown instead of an AI comment; changes logged in `mark_changes` | Claude |
| 30 Nov 2026 | AI does not make questions for now; AI only marks written answers (by an admin-set marking form) and runs the AI Tutor | Rakib |
| 30 Nov 2026 | AI Tutor answers only about the lesson it is opened from; off-topic questions get a polite refusal | Rakib |
| 30 Nov 2026 | Tutor uses Claude Haiku 5.5 (about $0.10 / $0.50 per million tokens, lesson material cached); AI marking uses Claude Sonnet 5.5 with vision. Rough cost: about $0.001–0.002 per tutor answer (free when the bank answers), about $0.02–0.04 per marked script | Claude |
| 30 Nov 2026 | Cost saving through the school's own answer bank: bank first, AI only when nothing matches; teachers approve AI answers into the bank. No self-hosted model for the demo | Rakib / Claude |
| 30 Nov 2026 | AI marks are saved as "AI" and can always be changed by a teacher; AI never overwrites a teacher's marks; unreadable photos go to the teacher | Claude |
| 30 Nov 2026 | The site needs an Anthropic Console (API) account with prepaid credits; a claude.ai Pro plan cannot be used by the website | Claude |
