-- =============================================================================
-- D6: AI Tutor and AI marking of written answers.
--
--   questions.marking_params    the "নম্বর দেওয়ার নিয়ম" form for a written
--                               question: parts with marks, part marks on/off,
--                               marks for language, strictness, notes
--   attempt_answers.ai_details  what AI gave for each part (teachers see it)
--   lesson_qa                   the lesson's own question-answer bank: answers a
--                               teacher wrote or approved, and earlier AI answers.
--                               The tutor answers from here first, for free.
--   tutor_start(lesson, text)   a student asks the tutor: checks the lesson is
--                               open and the daily limit, saves the question
--   save_ai_mark(...)           the server saves AI marks (never over a teacher's)
--   tutor_bank_counts()         staff: per lesson, bank size and answers to check
--
-- Safe to run more than once.
-- =============================================================================

alter table public.questions add column if not exists marking_params jsonb;
do $$ begin
  alter table public.questions add constraint marking_params_object
    check (marking_params is null or jsonb_typeof(marking_params) = 'object');
exception when duplicate_object then null; end $$;

alter table public.attempt_answers add column if not exists ai_details jsonb;
alter table public.attempt_answers add column if not exists ai_marked_at timestamptz;

-- ------------------------------------------------------------ lesson_qa ----
create table if not exists public.lesson_qa (
  id           uuid primary key default gen_random_uuid(),
  lesson_id    uuid not null references public.lessons(id) on delete cascade,
  question     text not null check (char_length(btrim(question)) between 2 and 1000),
  answer       text not null check (char_length(btrim(answer)) between 1 and 6000),
  source       text not null default 'teacher' check (source in ('teacher', 'ai')),
  approved     boolean not null default false,
  hits         integer not null default 0,
  created_by   uuid references public.profiles(id) on delete set null,
  approved_by  uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists lesson_qa_lesson_idx on public.lesson_qa (lesson_id, approved);
drop trigger if exists lesson_qa_updated_at on public.lesson_qa;
create trigger lesson_qa_updated_at before update on public.lesson_qa
  for each row execute function public.set_updated_at();

alter table public.lesson_qa enable row level security;
-- Staff of the lesson's subject read and manage the bank. Students never read it
-- directly: the tutor answers them from it on the server.
drop policy if exists "staff: read" on public.lesson_qa;
drop policy if exists "staff: insert" on public.lesson_qa;
drop policy if exists "staff: update" on public.lesson_qa;
drop policy if exists "staff: delete" on public.lesson_qa;
create policy "staff: read" on public.lesson_qa for select
  using (public.is_staff() and public.teaches_lesson(lesson_id));
create policy "staff: insert" on public.lesson_qa for insert
  with check (public.is_staff() and public.teaches_lesson(lesson_id) and source = 'teacher' and hits = 0);
create policy "staff: update" on public.lesson_qa for update
  using (public.is_staff() and public.teaches_lesson(lesson_id))
  with check (public.is_staff() and public.teaches_lesson(lesson_id));
create policy "staff: delete" on public.lesson_qa for delete
  using (public.is_staff() and public.teaches_lesson(lesson_id));

grant select, insert, update, delete on public.lesson_qa to authenticated, service_role;

create index if not exists tutor_messages_role_day_idx on public.tutor_messages (conversation_id, role, created_at);
create index if not exists tutor_conversations_lesson_idx on public.tutor_conversations (user_id, lesson_id, created_at desc);

-- ---------------------------------------------------------- tutor_start ----
-- Returns {conversation_id, message_id, used, limit}. Staff may try any lesson
-- they teach, without a daily limit.
create or replace function public.tutor_start(p_lesson_id uuid, p_question text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_staff boolean;
  v_text text := btrim(coalesce(p_question, ''));
  v_limit integer := public.setting_int('tutor_daily_limit', 30);
  v_used integer;
  v_conv uuid;
  v_msg uuid;
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if v_uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if char_length(v_text) < 2 or char_length(v_text) > 500 then
    raise exception 'question must be 2 to 500 letters' using errcode = '22023', hint = 'tutor.error.length';
  end if;
  v_staff := public.is_staff() and public.teaches_lesson(p_lesson_id);
  if not v_staff then
    if public.current_user_role() is distinct from 'student'
       or not exists (select 1 from public.lessons l where l.id = p_lesson_id and l.is_published)
       or not public.lesson_is_unlocked(p_lesson_id) then
      raise exception 'lesson is not open' using errcode = '42501', hint = 'tutor.error.locked';
    end if;
  end if;

  select count(*)::int into v_used
    from public.tutor_messages m
    join public.tutor_conversations c on c.id = m.conversation_id
   where c.user_id = v_uid and m.role = 'user'
     and (m.created_at at time zone 'Asia/Dhaka')::date = v_today;
  if not v_staff and v_used >= v_limit then
    raise exception 'daily tutor limit reached' using errcode = '22023', hint = 'tutor.error.limit';
  end if;

  -- One conversation per student, lesson and day (Dhaka).
  select c.id into v_conv from public.tutor_conversations c
   where c.user_id = v_uid and c.lesson_id = p_lesson_id
     and (c.created_at at time zone 'Asia/Dhaka')::date = v_today
   order by c.created_at desc limit 1;
  if v_conv is null then
    insert into public.tutor_conversations (user_id, lesson_id) values (v_uid, p_lesson_id) returning id into v_conv;
  end if;
  insert into public.tutor_messages (conversation_id, role, content)
  values (v_conv, 'user', v_text) returning id into v_msg;

  return jsonb_build_object('conversation_id', v_conv, 'message_id', v_msg, 'used', v_used + 1,
                            'limit', case when v_staff then null else v_limit end);
end $$;

-- Today's chat for this lesson, oldest first (what the tutor panel shows).
create or replace function public.tutor_today(p_lesson_id uuid)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'limit', case when public.is_staff() then null else public.setting_int('tutor_daily_limit', 30) end,
    'used', (select count(*) from public.tutor_messages m join public.tutor_conversations c on c.id = m.conversation_id
              where c.user_id = auth.uid() and m.role = 'user'
                and (m.created_at at time zone 'Asia/Dhaka')::date = (now() at time zone 'Asia/Dhaka')::date),
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'role', m.role, 'content', m.content,
                                          'source', m.attachments->>'source', 'created_at', m.created_at)
                       order by m.created_at, m.role)
        from public.tutor_messages m
        join public.tutor_conversations c on c.id = m.conversation_id
       where c.user_id = auth.uid() and c.lesson_id = p_lesson_id
         and (c.created_at at time zone 'Asia/Dhaka')::date = (now() at time zone 'Asia/Dhaka')::date
    ), '[]'::jsonb))
$$;

-- Staff: per lesson they teach, how big the bank is and how many AI answers wait for a check.
create or replace function public.tutor_bank_counts()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(x.j order by x.class_id, x.subject_bn, x.sequence), '[]'::jsonb) into v from (
    select s.class_id, s.name_bn as subject_bn, l.sequence,
           jsonb_build_object(
             'lesson_id', l.id, 'lesson_title', l.title, 'sequence', l.sequence,
             'subject_bn', s.name_bn, 'subject_en', s.name_en, 'class_id', s.class_id,
             'approved', count(q.id) filter (where q.approved),
             'to_check', count(q.id) filter (where not q.approved),
             'hits', coalesce(sum(q.hits), 0)
           ) as j
      from public.lessons l
      join public.subjects s on s.id = l.subject_id
      left join public.lesson_qa q on q.lesson_id = l.id
     where public.teaches_subject(s.id)
     group by l.id, s.id
  ) x;
  return v;
end $$;

-- --------------------------------------------------------- save_ai_mark ----
-- Server only (service role). Leaves an answer alone once a teacher marked it.
-- p_marks null = AI could not read the photo: the answer stays with the teacher.
create or replace function public.save_ai_mark(p_answer_id uuid, p_marks numeric, p_feedback text, p_details jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  aa public.attempt_answers;
  a public.exam_attempts;
  v_max numeric;
  v_score numeric;
begin
  select * into aa from public.attempt_answers where id = p_answer_id for update;
  if not found then raise exception 'answer not found' using errcode = 'P0002'; end if;
  select * into a from public.exam_attempts where id = aa.attempt_id for update;
  if a.status = 'in_progress' then
    raise exception 'exam is still running' using errcode = '22023', hint = 'marking.error.running';
  end if;
  if aa.marking_status = 'teacher' then
    return jsonb_build_object('answer_id', aa.id, 'skipped', 'teacher');
  end if;
  if aa.marking_status not in ('pending_teacher', 'ai') or cardinality(aa.image_paths) = 0 then
    raise exception 'only written answers with photos' using errcode = '22023', hint = 'marking.error.notWritten';
  end if;
  v_max := public.answer_max_marks(p_answer_id);

  if p_marks is null then
    update public.attempt_answers
       set ai_details = p_details, ai_marked_at = now(), marking_status = 'pending_teacher'
     where id = aa.id;
    return jsonb_build_object('answer_id', aa.id, 'skipped', 'unreadable');
  end if;
  if p_marks < 0 or p_marks > v_max or (p_marks * 2) <> trunc(p_marks * 2) then
    raise exception 'marks must be between 0 and %, in steps of 0.5', v_max using errcode = '22023', hint = 'marking.error.marks';
  end if;

  update public.attempt_answers
     set marks_awarded  = p_marks,
         is_correct     = (p_marks >= v_max),
         marking_status = 'ai',
         ai_feedback    = nullif(btrim(coalesce(p_feedback, '')), ''),
         ai_details     = p_details,
         ai_marked_at   = now()
   where id = aa.id;

  update public.exam_attempts x
     set score = (select coalesce(sum(y.marks_awarded), 0) from public.attempt_answers y where y.attempt_id = x.id)
   where x.id = a.id
  returning x.score into v_score;

  return jsonb_build_object('answer_id', aa.id, 'marks', p_marks, 'max', v_max, 'attempt_score', v_score);
end $$;

-- ------------------------------------------------------ marking_queue ----
-- Same as before, plus the marking form and what AI gave for each part.
create or replace function public.marking_queue(p_status text default 'pending', p_lesson_id uuid default null, p_limit integer default 50)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(x.j order by x.sort_at), '[]'::jsonb) into v from (
    select jsonb_build_object(
             'answer_id',      aa.id,
             'attempt_id',     a.id,
             'lesson_id',      l.id,
             'subject_id',     s.id,
             'lesson_title',   l.title,
             'subject_bn',     s.name_bn,
             'subject_en',     s.name_en,
             'class_id',       s.class_id,
             'student_name',   p.full_name,
             'student_code',   p.student_code,
             'submitted_at',   a.submitted_at,
             'prompt',         q.prompt,
             'model_answer',   q.model_answer,
             'rubric',         q.rubric,
             'marking_params', q.marking_params,
             'images',         to_jsonb(aa.image_paths),
             'max_marks',      coalesce(es.written_marks, 5),
             'marks_awarded',  aa.marks_awarded,
             'marking_status', aa.marking_status,
             'feedback',       coalesce(aa.teacher_feedback, aa.ai_feedback),
             'ai_details',     aa.ai_details,
             'ai_marked_at',   aa.ai_marked_at,
             'marked_at',      aa.marked_at,
             'marked_by_name', mb.full_name
           ) as j,
           case when p_status = 'marked' then -extract(epoch from coalesce(aa.marked_at, aa.ai_marked_at, aa.updated_at))
                else extract(epoch from a.submitted_at) end as sort_at
      from public.attempt_answers aa
      join public.exam_attempts a on a.id = aa.attempt_id and a.status <> 'in_progress'
      join public.questions q on q.id = aa.question_id and q.type = 'written'
      join public.lessons l on l.id = a.lesson_id
      join public.subjects s on s.id = l.subject_id
      join public.profiles p on p.id = a.student_id
      left join public.exam_settings es on es.lesson_id = a.lesson_id
      left join public.profiles mb on mb.id = aa.marked_by
     where cardinality(aa.image_paths) > 0
       and public.teaches_subject(s.id)
       and (p_lesson_id is null or a.lesson_id = p_lesson_id)
       and case when p_status = 'marked' then aa.marking_status in ('ai', 'teacher')
                else aa.marking_status = 'pending_teacher' end
     order by sort_at
     limit least(greatest(coalesce(p_limit, 50), 1), 200)
  ) x;
  return v;
end $$;

-- ------------------------------------------------------------- grants ----
revoke all on function public.tutor_start(uuid, text) from public, anon;
revoke all on function public.tutor_today(uuid) from public, anon;
revoke all on function public.tutor_bank_counts() from public, anon;
revoke all on function public.save_ai_mark(uuid, numeric, text, jsonb) from public, anon, authenticated;
revoke all on function public.marking_queue(text, uuid, integer) from public, anon;

grant execute on function public.tutor_start(uuid, text) to authenticated, service_role;
grant execute on function public.tutor_today(uuid) to authenticated, service_role;
grant execute on function public.tutor_bank_counts() to authenticated, service_role;
grant execute on function public.save_ai_mark(uuid, numeric, text, jsonb) to service_role;
grant execute on function public.marking_queue(text, uuid, integer) to authenticated, service_role;
