# Test Report

## 6 Dec 2026 — D11 School LMS
| Check | Result |
| --- | --- |
| School database tests (`supabase/tests/school_test.sql`) | Passed: admin adds schools (no duplicates), everyone reads names, nobody else writes; school roles; students pick a listed school or "Others" and cannot edit the row; teacher sets homework (future due, class 6-12); student answers, edits until marked, photo path checked; other school's student and teacher are refused; RBC teacher is not school staff; photo access only for own school's students; marks within total; school admin sees all; retention of homework photos and old homework |
| All other database tests, unit tests, typecheck, production build | Passed |

## 6 Dec 2026 — D10 Reports
| Check | Result |
| --- | --- |
| Report database tests (`supabase/tests/report_test.sql`) | Passed: 365 / 30 days by default and follow the settings; a 40-day-old exam stays in the student report, download and staff lists; an exam past one year is left out and deleted; only photos older than 30 days are listed and forgotten, the answer keeps marks and feedback, fresh photos stay; re-running changes nothing; students and admin users cannot run the clean-up from the browser |
| CSV unit tests (`apps/web/src/lib/reports/csv.test.ts`) | Passed: BOM, quoting, formula guard |
| All other database tests, typecheck, production build | Passed |
| Real clean-up on Supabase storage and Vercel Cron | Not testable from the build machine; runs nightly after merge |

## 5 Dec 2026 — D9 Live classes
| Check | Result |
| --- | --- |
| Live database tests (`supabase/tests/live_test.sql`) | 23 / 23 passed: teachers see the whole schedule with names and their own classes marked; a teacher hosts only their own or unassigned classes; students cannot open the teachers' schedule; visitors and students see the schedule but not the room; visitors cannot join; no package, wrong package or other class is refused; a student enters 15 minutes early as `student` with a watermark; tomorrow's class is not open; a finished class cannot be opened (no recordings); staff join any time as `teacher`; students cannot add classes or list rooms; admin lists, adds, edits, deletes |
| LiveKit unit tests (`apps/web/src/lib/live/livekit.test.ts`) | Passed: room name per class, teacher/student identity, student token cannot publish, teacher token is room admin, mic gives microphone only |
| Real LiveKit room | Not testable from the build machine; Rakib tests with a laptop and a phone |
| Earlier database tests | RLS, exam, marking, AI, account: all passed |
| Typecheck, unit tests, production build | Passed |

## 5 Dec 2026 — D8 Login, packages, notices, class change
| Check | Result |
| --- | --- |
| Account database tests (`supabase/tests/account_test.sql`) | 28 / 28 passed: devices limited to self/admin and not writable by the browser; session check (ok / device / blocked); exams and AI Tutor refused without the package and opened by the demo payment; class change upward only, one pending request, warnings then 7-day block that also signs out devices; only admins decide; approval moves the student and ends old packages |
| Earlier database tests | RLS, exam, marking, AI: all passed (older tests run with `subjects_paid=false`) |
| Unit tests | shared 84 / 84, web 10 / 10 (login id parsing, password rule, device label, device decision) |
| Typecheck, production build | Passed |
| Login against the real Supabase project | Not run here (no access to supabase.co); Rakib tests on app.durshikkhon.com |

## 30 Nov 2026 — D6 AI Tutor + AI marking
| Check | Result |
| --- | --- |
| AI database tests (`supabase/tests/ai_test.sql`) | 24 / 24 passed: marking form must be an object; tutor refuses locked lessons, too short/long questions and the 3rd question over a limit of 2; one conversation per day; students cannot write tutor answers, read the bank or save AI marks; teachers of other subjects cannot see or add to a bank; teachers cannot fake AI entries; approving updates counts; AI cannot mark a running exam or above full marks; unreadable photo stays with the teacher; AI marks update the score and show to the student; AI never changes a teacher's marks |
| Earlier database tests | 50 RLS + 38 exam + 25 marking, all passed |
| Migration run twice, and D5 then D6 again | No errors (safe to re-run) |
| Unit tests | 81 shared (11 new: bank matching incl. "বিশেষ্য" vs "বিশেষণ", tutor JSON, marking form checks, AI marks kept per part) + 14 web, all passed |
| Typecheck, production build | Passed |
| Marking form and tutor panel | Checked with Playwright on mock data |
| Real AI calls | Not run here (no API key in this environment); Rakib tests after adding the key |

## 25 Nov 2026 — D5 teacher review + reports
| Check | Result |
| --- | --- |
| Marking + report tests (`supabase/tests/marking_test.sql`) | 25 / 25 passed: students and other-subject teachers cannot see or mark, marks only 0–max in halves, score updates, marked list shows who marked, every change logged, staff results and per-lesson list, student sees teacher marks and comment, student report updates, other students see nothing, an unused student login can be turned into a teacher by the website server but a student cannot promote self |
| Earlier database tests | 50 RLS + 38 exam, all passed |
| Unit tests, typecheck, production build | 67 shared passed; build passed |
| Mark form and Add-teacher form on a phone (390 px) | Checked with Playwright on mock data, no sideways scroll |
| Against the live database | Not run here (supabase.co unreachable); Rakib checks after running `d5-marking-update.sql` |


## 25 Nov 2026 — D3 + D4
| Check | Result |
| --- | --- |
| Database security tests (unchanged D1/D2 file) | 50 / 50 passed |
| Exam tests (`supabase/tests/exam_test.sql`) | 36 / 36 passed: status counts, locked lesson refused, no direct writes, question count and full marks from settings, answers hidden until submit, switched-off questions never asked, server timer, resume without using an attempt, photo path must be the student's own, another student cannot open/submit, instant MCQ marking with corrections, no changes after submit, 4th attempt refused, best score, teacher view, internal function not callable, midnight reset, timeout auto-submit, used question cannot be deleted, lesson delete removes attempts |
| Unit tests: question cleaning (bad/duplicate options, wrong index, missing model answer), bank size targets, question language, AI cost, exam clock with server offset | 61 shared + 14 web passed |
| Typecheck, production build (22 routes) | Passed |
| Exam screen on a phone (390 px) | Checked with Playwright on mock data |
| Bulk import: parser (Bangla/English formats, inline options, lost Word numbering, missing answer, wrong letter, same options) | 5 unit tests passed; real .docx read in the browser with Playwright (3 good, 1 marked red as expected) |
| Real AI call | Not run: needs Rakib's API key in Vercel; the build environment cannot reach the API with his key |

## 24 Nov 2026 — D2
| Check | Result |
| --- | --- |
| Database security tests, now run with hosted-style privileges (no automatic grants) | 50 / 50 passed: adds website server access, lesson reorder (swap, first/last unchanged), Math teacher cannot reorder Bangla lessons, admin creates chapter + draft lesson + exam settings, no publishing without a video |
| Unit tests: YouTube link formats, video length parse/format (Bangla digits), .srt/.vtt to text, Video Upload validation | 61 / 61 passed (47 shared + 14 web) |
| Typecheck, production build (20 routes) | Passed |
| Screens: Video Upload form desktop and phone, error messages | Checked with Playwright on a mock catalogue |
| Live login (student + admin) on rakib-azure.vercel.app | Passed (checked by Rakib, 23 Nov) |
| Upload to real storage, YouTube length auto-fill | Not run here (supabase.co and YouTube unreachable from the build environment); Rakib checks with the sample lesson |


## 23 Nov 2026 — D1
| Check | Result |
| --- | --- |
| Database security tests (`npm run db:test`, Postgres 17 Supabase image): enrolment rules, student ID, profile guard, subject visibility by class/version/group, question bank hidden from students, ordered unlocking at 50%, storage folders, teacher scope, admin access, visitor access | 42 / 42 passed |
| Seed runs twice without errors | Passed |
| Unit tests: phone numbers (BD formats, Bangla digits), translations, demo OTP, wrong-code limiter, login action branches (new student, enrolled student, phone-only teacher, disabled account, server error) | 38 / 38 passed |
| Typecheck, production build | Passed |
| Screens: login (mobile), enrolment form, `/me` redirects to login when signed out | Checked |
| Login against the real Supabase project | Not run: this build environment cannot reach supabase.co; runs once the site is online |

## 23 Nov 2026 — D0
| Check | Result |
| --- | --- |
| Unit tests (`npm test`): i18n completeness, menu order, academic rules | 7 / 7 passed |
| Typecheck (shared + web) | Passed |
| Production build (`next build`) | Passed, 12 routes |
| Visual check (Playwright screenshots): home BN/EN, mobile menu, design page, profile dropdown | Passed after fixing dropdown overlap on `/design` and logo |

## Issue register
| # | Issue | Status |
| --- | --- | --- |
| 1 | Student dropdown hidden behind second header on `/design` | Fixed |
| 2 | Live site: login failed with 42501 "permission denied for table profiles"; new hosted Supabase projects give API roles no automatic table grants | Fixed: migration `20261123000400_api_grants.sql`, test harness now reproduces hosted defaults |
