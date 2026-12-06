# Project Progress

## 6 Dec 2026 — D13 Community, Terms, Contact, Search
Done
- Admin `/admin/site` (ওয়েবসাইটের লেখা): terms text ("# " lines = headings), contact phone, WhatsApp, email,
  address, office hours, Facebook/WhatsApp/Telegram group link for everyone and optional per class, group rules.
  Stored in `site_content` (everyone reads; admin writes through `admin_save_site_content`, links checked).
- `/terms`, `/contact`, `/community` show those texts ("coming soon" while empty). Community = link to the real
  group (student sees their own class's group first).
- Contact form (visitors need a mobile number; max 5 a day per number/account) -> `/admin/messages`
  (read/unread); messages older than a year go with the nightly clean-up.
- `/search`: lessons by title or chapter (database shows only what the person may see), subjects (a student's
  own class and group), upcoming live classes, notices.
## 6 Dec 2026 — D12 Admin: students and settings
Done
- `/admin/students`: every student, newest first; filter by class, search by name, ID, mobile (Bangla digits
  work) or school; class, version, group, school, packages with end dates, joined, exams, devices; switch an
  account off/on (off also signs out of every device); "log out of all devices" for a lost phone; Excel/PDF
  download of the filtered list (`/reports/download?students=1&class=..&q=..`).
- `/admin/settings`: package lock on/off, package prices (আমার দূরশিক্ষণ, Live, SSC/HSC prep), daily limits
  (exam attempts, AI Tutor questions, devices), lesson/exam defaults, class-change rule, keep days. Every value
  is checked against its range in the database (`setting_rules()`); one wrong value saves nothing.
- Texts that showed fixed numbers ("3 times a day", "2 devices", "50%", "7 days") now read the settings.
## 6 Dec 2026 — D11 School LMS demo (আমার স্কুল)
Done
- RBC admin `/admin/schools`: add/edit schools (on the LMS or not), add a school admin by name and mobile.
- School portal `/school` (roles `school_admin`, `school_teacher`; none of RBC's staff rights): dashboard,
  homework (give, edit, delete), one homework with every student of the class, answers and photos, marks and
  comment; AI marking shown as a paid add-on with tickable points (off); students and results with Excel/PDF;
  school admin adds teachers and sees the weekly guardian SMS text (demo, nothing is sent).
- Student: settings pick the school from the LMS list or "Others"; home card আমার স্কুল opens `/me/school`
  (homework, answer with text and up to 4 photos until the due time, marks and comment); Reports আমার স্কুল part
  shows homework marks with Excel/PDF.
- Retention: homework photos 30 days, homework 365 days (same clean-up as D10).
Not yet: question bank for schools, guardian phone numbers, real SMS, school signup dropdown on the first form.

## 6 Dec 2026 — D10 Reports
Done
- `/reports` has two parts side by side: আমার দূরশিক্ষণ (My Durshikkhon: exam results) and আমার স্কুল
  (My School: says "unregistered" until the school LMS is built).
- Answer-sheet photos are deleted after 30 days (marks and feedback stay); results stay 365 days for
  students, teachers and admin, then the exam is deleted (Rakib, 6 Dec). Both numbers are settings
  (`photo_keep_days`, `report_keep_days`). Daily clean-up: Vercel Cron `/api/cron/purge-reports`, 3 AM Dhaka.
- Download for everyone: Excel (CSV with BOM, Bangla safe) and PDF (print page, "Save as PDF"):
  student's own exams, staff overview of all lessons, staff list of one lesson.

## 5 Dec 2026 — D9 Live classes and SSC/HSC preparation
Done
- `/live` and `/live/prep`: today's classes, then the coming days, for the student's own class
  (visitors see all); join button 15 minutes before the start. No recordings for students (Rakib).
- `/live/watch/[id]`: Zoom/Meet-style class room on LiveKit Cloud free plan (100ms and Daily needed a credit card). Teacher: camera, mic, screen share, end
  class, raised hands, give/take the microphone. Students: chat, raise hand, speak when given the mic.
  Student ID drifts over the video as a watermark; picture-in-picture and right-click are off.
  Screen recording cannot be blocked in a web browser; the Android app will block it (FLAG_SECURE).
- Admin `/admin/live`: add, edit, delete classes (type, class or all, name, Dhaka time, minutes),
  "teach the class" link. Recording for RBC is off for now (not needed for the demo).
- Admin picks the teacher of each class. Teachers' portal `/teacher/live`: "my live classes" with
  "teach the class", and the full schedule of every teacher (today + 7 days), updated from admin.
  A teacher hosts only their own classes (or classes with no teacher yet).
- The room id is hidden from the browser (column grants) and given only through `live_join()`.
- Admin subjects page: add, rename, delete (no lessons), reorder; classes 6–12 in admin pages.

## 5 Dec 2026 — D8 Password login, home cards, notices, class change
Done
- Login with mobile number or email + password (Rakib, 2 Dec). New account or forgotten password:
  6-digit code (demo 123456) then a new password. Admin login unchanged.
- At most 2 devices per student (setting `max_devices`). A 3rd login lists the 2 devices and lets the
  student sign out the oldest; the signed-out device is sent to the login page on its next click.
- Student home: 4 cards (Live, SSC/HSC prep, "আমার দূরশিক্ষণ", "আমার স্কুল" shown as
  unregistered). Videos and notes stay free; exams and AI Tutor need the "আমার দূরশিক্ষণ" package
  (setting `subjects_paid`, ৳200 default). Demo payment page `/me/subscription` (no real money).
- Settings page `/me/settings`: school/college, class change request, devices, change password.
- Class change: upward only, admin approves (`/admin/class-requests`); a lower class gives a
  warning, the 3rd try pauses the account for 7 days. Approval ends the old class's packages.
- Notices: 🔔 bell in the header pops up a new notice once; `/notice` lists them; admin writes,
  hides and deletes them at `/admin/notices`.
- "এটি AI, মানুষ নয়" label on the AI Tutor (Anthropic guidance for services used by minors).
- Onboarding asks for the school/college (optional).

Pending
- Rakib runs `d8-login-update.sql` in Supabase, then tests on app.durshikkhon.com.

## 30 Nov 2026 — D6 AI Tutor and AI marking of written answers
Done
- AI Tutor on every lesson page (replaces "coming soon"). Answers only about that lesson: Claude
  Haiku 5.5 reads the lesson transcript, note PDF and the teachers' approved answers, and politely
  refuses other topics. One chat per student, lesson and day; 30 questions a day (setting
  `tutor_daily_limit`); teachers can try it with no limit.
- Own answer bank (`lesson_qa`) to cut cost: every question is first matched against the lesson's
  bank (approved answers: close match; unchecked AI answers: exact match only). A match costs
  nothing. New standalone AI answers are added unchecked; teachers approve, edit, delete or add
  their own under Admin/Teacher → AI Tutor answers.
- Marking rules form ("নম্বর দেওয়ার নিয়ম") per written question in the question bank: parts with
  marks (creative questions start as ক 1, খ 2, গ 3, ঘ 4), part marks on/off, marks for language,
  strictness, extra notes. Must add up to the exam's written marks.
- AI marking: right after a student submits, Claude Sonnet 5.5 reads the answer photos and marks
  each part by the form; the student sees marks and a comment within seconds (the result page
  refreshes itself). Unreadable photos stay with the teacher. Teachers see AI's marks per part,
  can change them (AI never overwrites a teacher), and can press "AI দিয়ে দেখাও" for waiting scripts.
- Everything AI is off until `ANTHROPIC_API_KEY` is set in Vercel; without it the site works as before.

Pending
- Rakib: run `d6-ai-update.sql`, create an Anthropic Console account with credits and put the key in Vercel.

## 29 Nov 2026 — One Word file with MCQ and creative (সৃজনশীল) questions
- Bulk import reads written/creative questions from the same file after a heading ("সৃজনশীল প্রশ্ন",
  "লিখিত প্রশ্ন", "Written questions"); "বহুনির্বাচনি প্রশ্ন"/"MCQ" switches back. Everything up to
  "উত্তর:" is the question (stimulus + ক খ গ ঘ parts), then the model answer and an optional
  "নম্বর দেওয়ার নিয়ম:". Preview shows both kinds; both are saved together. New template
  `প্রশ্ন-লেখার-নমুনা-MCQ-ও-সৃজনশীল.docx`. Question text limit raised to 3000 characters.
## 25 Nov 2026 — D5 (free part) Teacher review of written answers, and reports
Done
- Review scripts (Admin → Review scripts, Teacher → Review scripts): written answers with photos,
  the model answer and marking guide beside them, quick mark buttons (halves allowed), a comment
  for the student. Marks can be changed later; every change is kept in `mark_changes` with the
  reason. The attempt score updates at once and the student sees the marks and comment in the result.
- Teachers (Admin → Teachers): add a teacher by name and mobile number, give subjects, switch off.
  Teachers sign in on the normal login page and see only their own subjects.
- Reports: students see their own results per lesson (best score, attempts, waiting marks) under
  Reports; admins and teachers see per-lesson results (students, attempts, average best score,
  scripts waiting) and a per-student list with a link to each script.
- Android app (D7) built early on request and parked: PR #7, to be finished last.

Pending
- AI marking of written answers and AI Tutor (needs Rakib's Anthropic key).


## 25 Nov 2026 — D3 + D4 Lesson page, AI question bank, exams with instant results
Done
- Student lesson page: ordered lesson list (✓ / 🔒), YouTube or MP4 player with watch tracking,
  next lesson opens at 50% watched, note PDF below, exam and AI Tutor panel on the right.
- AI question bank (Admin → lesson → Question bank): Claude (`claude-opus-5-5`) reads the transcript
  and note PDF and writes 30–40 questions with explanations (MCQ) or model answer + marking guide
  (written). Output is JSON checked against a schema and cleaned again before saving. Cost goes
  to `ai_usage_log`. Server-side refusal fallback is on. Staff can edit, switch off, delete or add questions.
- Bulk import (Question bank → "Add many questions at once"): free fixed-format text or Word (.docx,
  read in the browser) with a preview that marks problems in red; or a PDF read by Claude Sonnet 5.5
  (copies only, about $0.10–0.20 per PDF). Template Word file for teachers.
- Exams: random questions per attempt, options shuffled, server timer with automatic submission,
  3 attempts a day (reset at midnight Dhaka time), highest score counts, answers saved as they
  are chosen, written answers as photos (shrunk on the phone before upload).
- Instant result: score, %, right/wrong/skipped, and corrections for every question (right option,
  the student's choice, explanation, model answer). Earlier attempts listed with links.

Pending
- Rakib runs `supabase/migrations/20261125000100_exams.sql` once in the SQL Editor.
- Rakib adds `ANTHROPIC_API_KEY` in Vercel (guide part জ) before the AI button works.
- Written answers wait for marking (AI marking and teacher review are D5).

## 24 Nov 2026 — D2 Admin: lessons and Video Upload
Done
- Admin area with its own menu (dashboard, Video Upload & Lessons, Subjects; later pages listed as coming).
- Video Upload form: class → version → subject, chapter (pick or create), title, description,
  YouTube link (Unlisted) or small MP4, video length filled in automatically from the player,
  transcript (type, paste, or .txt/.srt/.vtt converted to plain text), note PDF, exam settings
  (MCQ, written, minutes, marks; defaults from Settings), publish switch.
- Files go straight from the browser to Supabase Storage under `<lesson id>/…` (no size limit from
  the website host); transcripts stay in the private bucket for staff and the AI only.
- Lesson list per subject with file checklist, status, move up/down, publish/hide, two-step delete.
- Subjects page with lesson counts and on/off switch.
- Database: `move_lesson` function (swap order safely); 6 new security checks (50 in total).
- Live site fix: explicit API grants (PR #3) after the hosted project refused table access.

Pending
- Rakib runs `supabase/migrations/20261124000100_lesson_admin.sql` once in the SQL Editor (adds `move_lesson`).
- Rakib uploads one sample lesson to check the whole flow on the live site.


## 23 Nov 2026 — D1 Database and Login
Done
- 22 tables with keys, checks and indexes; 3 migrations; seed with classes, groups, versions,
  96 class 9–10 subjects, settings, sample packages, notice and live schedule.
- Row Level Security on every table and storage bucket; 42 automated security checks pass.
- Enrolment function with student ID; ordered lesson unlocking at 50% watched (database side).
- Demo OTP login (mobile + 123456), admin email login, logout, route protection.
- First-login enrolment form (class, group from class 9, version).
- Header shows the signed-in user; student home with own subjects, progress bars and locked
  Live / SSC–HSC buttons; teacher and admin home pages with live database counts.

Pending
- Rakib runs `supabase/deploy/setup.sql` in the SQL Editor and creates his admin user.
- End-to-end login against the real project needs the site online (secret key in hosting settings).


## 23 Nov 2026 — D0 Preparation
Done
- Monorepo created (`apps/web`, `apps/mobile` placeholder, `packages/shared`, `supabase`, `docs`).
- Design tokens (colours, font, radii, touch size) shared by web and app; `/design` preview page.
- Sticky header with the approved menu order, Live Classes sub-menu, search box, EN | বাংলা
  toggle, Login button, and student/teacher profile dropdowns; mobile ☰ menu.
- Public home page in Bangla and English; placeholder "coming soon" pages for every menu.
- Shared rules: class levels, versions, groups, group needed from class 9, SSC/HSC mapping.
- CI on GitHub Actions: tests, typecheck, build.

Pending
- Supabase account from Rakib (needed for D1).
- Sample lesson files (D2), answer-sheet photos (D5), terms and contact text.

Next: D1 Database and Login.
