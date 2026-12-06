# API Documentation

The web and Android apps talk to Supabase directly (PostgREST + RLS) with the publishable
key and the user's session. Privileged steps run on the server.

## Auth
| Flow | Where | Notes |
| --- | --- | --- |
| Student / teacher demo OTP | `apps/web/src/app/login/actions.ts` (server action) | Bangladesh number normalised to `8801XXXXXXXXX`; code `DEMO_OTP_CODE` (default 123456); 5 wrong codes per number per 10 min; new numbers become students; session created with the service key via `generateLink` + `verifyOtp`. Swap for a real SMS gateway later. |
| Admin | `/admin/login` server action | email + password; non-admins are signed out |
| Logout | `POST /logout` | |

## RPC (Postgres functions, called with `supabase.rpc`)
| Name | Args | Returns |
| --- | --- | --- |
| `enroll_student` | `p_full_name text, p_class_id smallint, p_version version_code, p_group group_code?` | profile row |
| `subject_lessons` | `p_subject_id uuid` | `id, sequence, title, chapter_id, duration_seconds, watched_percent, is_completed, is_unlocked` |
| `record_lesson_progress` | `p_lesson_id uuid, p_watched_seconds int` | progress row |
| `move_lesson` | `p_lesson_id uuid, p_direction int` (-1 up, 1 down) | void; staff of the subject only |
| `exam_status` | `p_lesson_id uuid` | jsonb: settings, questions in the bank, attempts used/limit today, best score, running attempt id, last 10 attempts |
| `start_exam` | `p_lesson_id uuid` | jsonb attempt view; resumes a running attempt; errors with hint `exam.error.dailyLimit` / `exam.error.noQuestions` |
| `exam_attempt_view` | `p_attempt_id uuid` | jsonb: questions with options in the shuffled order; after submission also `correct`, `is_correct`, marks, explanation, model answer; closes an attempt whose time is over |
| `save_exam_answer` | `p_attempt_id, p_question_id, p_selected int?` (shown position), `p_images text[]?` (`answer-sheets/<student>/<attempt>/…`) | void; hint `exam.error.timeUp` after the deadline (+30 s grace) |
| `submit_exam` | `p_attempt_id uuid` | jsonb attempt view with corrections; MCQs marked, written with photos set to `pending_teacher` |
| `marking_queue` | `p_status 'pending'\|'marked', p_lesson_id uuid?, p_limit int` | jsonb list of written answers with photos for the caller's subjects (staff only) |
| `marking_pending_count` | – | int, answers waiting for the caller |
| `mark_answer` | `p_answer_id, p_marks numeric, p_feedback text?, p_reason text?` | jsonb `{marks, max, attempt_score}`; hints `marking.error.*`; logs `mark_changes` |
| `my_report` | – | jsonb, the student's results per lesson |
| `results_overview` | `p_subject_id uuid?` | jsonb per lesson (staff) |
| `lesson_results` | `p_lesson_id uuid` | jsonb per student (staff of the subject) |

## Admin server actions (D2, `apps/web/src/app/admin/(panel)/lessons/actions.ts`)
| Action | What it does |
| --- | --- |
| `saveLesson({ id, isNew, input, files })` | Validates with `validateLesson` (shared), creates a chapter if asked, inserts/updates the lesson (new lessons go last), upserts `exam_settings`. Files are uploaded by the browser first; only the lesson's own paths are accepted. New transcript/note resets status to `draft` for D3. |
| `moveLesson(id, -1 \| 1)` | Calls `move_lesson` RPC. |
| `setLessonPublished(id, bool)` | Publishing needs a video and its length. |
| `deleteLesson(id)` | Deletes the lesson (cascade) and its storage files. |
| `setSubjectActive(id, bool)` | Shows/hides a subject for students. |

Storage paths: `lesson-media/<lesson id>/note.pdf`, `lesson-media/<lesson id>/video.mp4`,
`lesson-private/<lesson id>/transcript.txt`.

## Question bank server actions (D3, `apps/web/src/app/admin/(panel)/lessons/[id]/questions/actions.ts`)
| Action | What it does |
| --- | --- |
| `generateQuestions(lessonId)` | Admin only. Sets status `generating`, sends transcript + note PDF to Claude (`claude-opus-5-5`, structured JSON output, `fallbacks: "default"`), cleans the answer with `cleanGeneratedQuestions`, replaces old AI questions (unused deleted, used switched off), sets `ready` / `failed`, logs tokens and cost in `ai_usage_log`. Page `maxDuration` 300 s. Needs `ANTHROPIC_API_KEY`. |
| `saveQuestion(input)` | Add or edit one question (checked with `cleanQuestion`). |
| `setQuestionActive`, `deleteQuestion` | A question already used in an exam is switched off instead of deleted. |

## Student exam server actions (D4, `apps/web/src/app/learn/[subjectId]/[lessonId]/exam/actions.ts`)
`startExam`, `saveAnswer`, `submitExam` wrap the RPCs above and turn the hint into a text key.

## Marking and teachers (D5)
`markAnswer` (`apps/web/src/lib/marking/actions.ts`) wraps `mark_answer`. Admin teachers page
(`apps/web/src/app/admin/(panel)/teachers/actions.ts`): `addTeacher` (creates the login with the
service key, role teacher), `setTeacherSubjects`, `setTeacherActive`.

## AI Tutor and AI marking (D6)
RPC: `tutor_start(lesson, question)` (checks lesson open, 2–500 letters, daily limit; saves the
question; hints `tutor.error.*`), `tutor_today(lesson)` (today's chat), `tutor_bank_counts()` (staff),
`save_ai_mark(answer, marks|null, feedback, details)` (service role only; never over a teacher's mark).
Table `lesson_qa` (staff of the subject read/write through RLS). Columns `questions.marking_params`,
`attempt_answers.ai_details`, `ai_marked_at`.
Server actions: `askTutor` (`apps/web/src/lib/tutor/actions.ts`: bank first, then Claude Haiku 5.5),
bank editing in `apps/web/src/lib/tutor/bankActions.ts`, `saveMarkingParams` (question bank actions),
`aiMarkNow` (`apps/web/src/lib/marking/actions.ts`). `submitExam` runs AI marking after the response
with `after()`. AI cost goes to `ai_usage_log` (tasks `tutor`, `marking`).

## Login, packages, notices, class change (D8)
RPC: `session_check(device)` ('ok' | 'device' | 'blocked', called by the middleware on every page),
`my_packages()`, `demo_buy(kind)` (hints `pay.error.*`), `request_class_change(class, version, group)`
(status pending | same | warning | blocked; hints `class.error.*`), `my_class_status()`,
`class_requests(status)`, `class_requests_pending_count()`, `decide_class_change(id, approve, note)`
(admin). Tables `user_devices`, `student_blocks`, `subject_passes`, `class_change_requests`,
`class_down_attempts`; columns `profiles.school_name`, `notices.is_active`. Exams raise
`exam.error.noPackage`, `tutor_start` raises `tutor.error.noPackage` when the package is needed.
Server actions: `loginAction` (`apps/web/src/app/login/actions.ts`), `demoBuy`, `requestClassChange`,
`saveSchool`, `changePassword`, `removeDevice` (`apps/web/src/lib/account/actions.ts`), `addNotice`,
`setNoticeActive`, `deleteNotice` (admin notices), `decideClassRequest` (admin class requests).

## Live classes (D9)
Video rooms are LiveKit Cloud (Build plan: free, no card; 5,000 minutes a month). Env (server only): `LIVEKIT_URL`,
`LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`.
RPC: `live_join(id)` returns room name, role (`teacher` for staff, `student`), name and watermark text;
students only from 15 min before the start to 30 min after the end, with the package for that class
(hints `live.error.notFound`, `live.error.locked`, `live.error.notOpen`, `live.error.ended`).
`live_admin_list()` (admin, with teacher), `live_staff_schedule()` (staff: today + 7 days, teacher name,
`mine`), `live_allowed(kind, class)`. A teacher may host only their own or unassigned classes (`live.error.notYourClass`).
`live_classes.room_name` is not readable by `anon`/`authenticated` (column grants).
Server (`apps/web/src/lib/live/actions.ts`, `livekit.ts`): `joinLive(id)` returns a LiveKit access token for room
`live-<id>` (LiveKit makes the room when the first person enters; token lasts until 1 h after the end).
Identity `t-<user id>` (teacher: publish, `roomAdmin`) or `s-<user id>` (student: subscribe, chat data, own attributes,
no publishing). Host-only actions, re-checked through `live_join`: `setMic(id, identity, on)` (student may publish
the microphone only, hand put down), `dismissHand(id, identity)`, `endLive(id)` (deletes the room, everyone is put out).
Chat is reliable data on topic `chat`; a raised hand is the participant attribute `hand = "1"`.
Admin actions: `saveLiveClass`, `deleteLiveClass`. No recordings for now.

## Reports (D10)
Settings: `photo_keep_days` (30), `report_keep_days` (365). RPCs: `report_keep_days()`, `photo_keep_days()`,
`report_cutoff()`, `my_report_attempts()` (student's exams in the window). `my_report`, `results_overview`,
`lesson_results` show only the window. Server only (service role): `old_report_photos()`,
`clear_old_report_photos(paths)`, `purge_old_reports()`.
Web: `GET /reports/download` (CSV) and `/reports/print` (PDF via print), each with no query (own results),
`?all=1` (staff overview) or `?lesson=<id>` (staff, one lesson). `GET /api/cron/purge-reports` (Vercel Cron, daily
21:00 UTC; checks `CRON_SECRET` when set): removes old photos from storage, then deletes exams past the year.

## School LMS (D11)
Roles `school_admin`, `school_teacher` with `profiles.school_id`. Tables `schools` (public names), `homework`,
`homework_submissions` (no direct grants). RPCs: student `set_my_school(id, name)`, `my_school()`, `my_homework()`,
`submit_homework(id, text, paths)`; RBC admin `admin_schools()`, `save_school(id, name, district, registered)`;
school staff `school_overview()`, `school_students()`, `school_homework()`, `save_homework(...)`,
`delete_homework(id)`, `homework_view(id)`, `mark_homework(submission, marks, comment)`; storage policy
`school_staff_sees(folder)`. Server actions `apps/web/src/lib/school/actions.ts` (accounts via service role).
Downloads: `?school=1` (school staff), `?part=school` (student's homework marks).

## Planned
Android app (PR #7) last.
