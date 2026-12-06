-- =============================================================================
-- D14: School homework from question banks.
--   school_questions        a school's own question bank (MCQ and written / সৃজনশীল), by
--                           class, subject and chapter; every staff member of the school
--                           uses it, the writer or the school admin changes it
--   homework.subject_id / chapter_id   the subject and chapter picked in the form
--   homework_items          the questions of one homework, copied when it is given (from the
--                           school bank, from the RBC bank, or typed), so later edits do not
--                           change homework already given
--   homework_answers        a student's answer to each question: MCQ marked at once, written
--                           marked by AI (status 'ai') and always changeable by the teacher
-- Students never see correct answers before the due time, and never see model answers.
-- Everything goes through the functions below; service_role reads the tables for AI marking.
-- Safe to run more than once.
-- =============================================================================

create table if not exists public.school_questions (
  id             uuid primary key default gen_random_uuid(),
  school_id      uuid not null references public.schools(id) on delete cascade,
  created_by     uuid references public.profiles(id) on delete set null,
  class_id       smallint not null check (class_id between 6 and 12),
  subject_id     uuid not null references public.subjects(id) on delete cascade,
  chapter_id     uuid references public.chapters(id) on delete set null,
  chapter        text check (chapter is null or char_length(chapter) <= 150),
  type           text not null check (type in ('mcq', 'written')),
  prompt         text not null check (char_length(btrim(prompt)) between 1 and 3000),
  options        jsonb,
  correct_index  smallint,
  explanation    text check (explanation is null or char_length(explanation) <= 4000),
  model_answer   text check (model_answer is null or char_length(model_answer) <= 4000),
  rubric         text check (rubric is null or char_length(rubric) <= 4000),
  marks          numeric(4,1) not null default 1 check (marks > 0 and marks <= 100),
  language       text not null default 'bn' check (language in ('bn', 'en')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  constraint school_q_mcq check (type <> 'mcq' or (
    jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 6
    and correct_index is not null and correct_index >= 0 and correct_index < jsonb_array_length(options))),
  constraint school_q_written check (type <> 'written' or model_answer is not null)
);
create index if not exists school_questions_lookup_idx on public.school_questions (school_id, class_id, subject_id, chapter_id);
alter table public.school_questions enable row level security;
revoke all on public.school_questions from anon, authenticated;
grant all on public.school_questions to service_role;

alter table public.homework add column if not exists subject_id uuid references public.subjects(id) on delete set null;
alter table public.homework add column if not exists chapter_id uuid references public.chapters(id) on delete set null;

create table if not exists public.homework_items (
  id              uuid primary key default gen_random_uuid(),
  homework_id     uuid not null references public.homework(id) on delete cascade,
  sort            smallint not null default 0,
  source          text not null check (source in ('own', 'rbc', 'new')),
  source_id       uuid,
  type            text not null check (type in ('mcq', 'written')),
  prompt          text not null,
  options         jsonb,
  correct_index   smallint,
  explanation     text,
  model_answer    text,
  rubric          text,
  marking_params  jsonb,
  marks           numeric(4,1) not null check (marks > 0 and marks <= 100),
  language        text not null default 'bn'
);
create index if not exists homework_items_hw_idx on public.homework_items (homework_id, sort);

create table if not exists public.homework_answers (
  id             uuid primary key default gen_random_uuid(),
  submission_id  uuid not null references public.homework_submissions(id) on delete cascade,
  item_id        uuid not null references public.homework_items(id) on delete cascade,
  choice         smallint,
  answer_text    text check (answer_text is null or char_length(answer_text) <= 5000),
  image_paths    text[] not null default '{}' check (cardinality(image_paths) <= 4),
  marks          numeric(5,1),
  feedback       text check (feedback is null or char_length(feedback) <= 2000),
  status         text not null default 'pending' check (status in ('auto', 'pending', 'ai', 'teacher')),
  details        jsonb,
  marked_by      uuid references public.profiles(id) on delete set null,
  marked_at      timestamptz,
  unique (submission_id, item_id)
);
alter table public.homework_items enable row level security;
alter table public.homework_answers enable row level security;
revoke all on public.homework_items, public.homework_answers from anon, authenticated;
grant all on public.homework_items, public.homework_answers to service_role;
grant select on public.homework, public.homework_submissions to service_role;

-- --------------------------------------------------------------- helpers ----
-- May the signed-in staff member see / change this homework? (school admin: all of the school)
create or replace function public.my_homework_row(p_id uuid)
returns public.homework
language plpgsql stable security definer set search_path = '' as $$
declare h public.homework;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into h from public.homework where id = p_id and school_id = public.my_school_id();
  if not found or not (public.is_school_admin() or h.teacher_id = auth.uid()) then
    raise exception 'not yours' using errcode = '42501', hint = 'school.error.notYours';
  end if;
  return h;
end $$;

-- Adds up a submission: marks only once no written answer waits (AI or teacher).
create or replace function public.refresh_homework_total(p_submission_id uuid)
returns void
language sql security definer set search_path = '' as $$
  update public.homework_submissions x
     set marks = case when exists (select 1 from public.homework_answers a where a.submission_id = x.id and a.status = 'pending')
                      then null
                      else (select coalesce(sum(a.marks), 0) from public.homework_answers a where a.submission_id = x.id) end,
         marked_at = case when exists (select 1 from public.homework_answers a where a.submission_id = x.id and a.status = 'pending')
                          then null else now() end
   where x.id = p_submission_id
     and exists (select 1 from public.homework_items i where i.homework_id = x.homework_id)
$$;

-- A question as JSON for a teacher (answers included).
create or replace function public.school_question_json(q public.school_questions)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', q.id, 'class_id', q.class_id, 'subject_id', q.subject_id, 'chapter_id', q.chapter_id,
    'chapter', coalesce((select c.title from public.chapters c where c.id = q.chapter_id), q.chapter),
    'subject', (select s.name_bn from public.subjects s where s.id = q.subject_id),
    'type', q.type, 'prompt', q.prompt, 'options', q.options, 'correct_index', q.correct_index,
    'explanation', q.explanation, 'model_answer', q.model_answer, 'rubric', q.rubric, 'marks', q.marks,
    'language', q.language, 'created_by', q.created_by,
    'writer', (select p.full_name from public.profiles p where p.id = q.created_by),
    'can_edit', q.created_by = auth.uid() or public.is_school_admin(),
    'created_at', q.created_at)
$$;

-- ---------------------------------------------- school's own question bank ----
-- Filters are optional; p_q searches the question text. At most 200, newest first.
create or replace function public.school_bank(p_class smallint default null, p_subject_id uuid default null,
                                              p_chapter_id uuid default null, p_q text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := left(nullif(btrim(coalesce(p_q, '')), ''), 80);
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(public.school_question_json(q) order by q.created_at desc), '[]'::jsonb) from (
    select * from public.school_questions q
     where q.school_id = public.my_school_id()
       and (p_class is null or q.class_id = p_class)
       and (p_subject_id is null or q.subject_id = p_subject_id)
       and (p_chapter_id is null or q.chapter_id = p_chapter_id)
       and (v_q is null or q.prompt ilike '%' || v_q || '%' or q.chapter ilike '%' || v_q || '%')
     order by q.created_at desc limit 200) q);
end $$;

-- p: {class_id, subject_id, chapter_id?, chapter?, type, prompt, options?, correct_index?,
--     explanation?, model_answer?, rubric?, marks?, language?}
create or replace function public.check_school_question(p jsonb)
returns public.school_questions
language plpgsql stable security definer set search_path = '' as $$
declare q public.school_questions; s public.subjects;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'bad' using errcode = '22023', hint = 'school.bank.error.bad'; end if;
  q.class_id := (p ->> 'class_id')::smallint;
  select * into s from public.subjects where id = nullif(p ->> 'subject_id', '')::uuid;
  if not found or s.class_id is distinct from q.class_id then
    raise exception 'subject' using errcode = '22023', hint = 'school.error.subject';
  end if;
  q.subject_id := s.id;
  q.chapter_id := nullif(p ->> 'chapter_id', '')::uuid;
  if q.chapter_id is not null and not exists (select 1 from public.chapters c where c.id = q.chapter_id and c.subject_id = s.id) then
    raise exception 'chapter' using errcode = '22023', hint = 'school.bank.error.chapter';
  end if;
  q.chapter := case when q.chapter_id is null then left(nullif(btrim(coalesce(p ->> 'chapter', '')), ''), 150) end;
  q.type := p ->> 'type';
  q.prompt := btrim(coalesce(p ->> 'prompt', ''));
  q.language := case when p ->> 'language' = 'en' then 'en' else 'bn' end;
  q.explanation := left(nullif(btrim(coalesce(p ->> 'explanation', '')), ''), 4000);
  if q.type not in ('mcq', 'written') or q.prompt = '' or char_length(q.prompt) > 3000 then
    raise exception 'bad' using errcode = '22023', hint = 'school.bank.error.bad';
  end if;
  if q.type = 'mcq' then
    if jsonb_typeof(p -> 'options') is distinct from 'array' or jsonb_array_length(p -> 'options') not between 2 and 6
       or exists (select 1 from jsonb_array_elements(p -> 'options') o where jsonb_typeof(o) <> 'string' or btrim(o #>> '{}') = '' or char_length(o #>> '{}') > 300)
       or jsonb_typeof(p -> 'correct_index') is distinct from 'number'
       or (p ->> 'correct_index')::numeric not between 0 and jsonb_array_length(p -> 'options') - 1 then
      raise exception 'bad mcq' using errcode = '22023', hint = 'school.bank.error.mcq';
    end if;
    q.options := (select jsonb_agg(btrim(o #>> '{}')) from jsonb_array_elements(p -> 'options') o);
    q.correct_index := (p ->> 'correct_index')::smallint;
    q.marks := 1;
  else
    q.model_answer := left(nullif(btrim(coalesce(p ->> 'model_answer', '')), ''), 4000);
    if q.model_answer is null then raise exception 'model answer' using errcode = '22023', hint = 'school.bank.error.modelAnswer'; end if;
    q.rubric := left(nullif(btrim(coalesce(p ->> 'rubric', '')), ''), 4000);
    q.marks := coalesce(nullif(p ->> 'marks', '')::numeric, 10);
    if q.marks <= 0 or q.marks > 100 then raise exception 'marks' using errcode = '22023', hint = 'school.error.marks'; end if;
  end if;
  return q;
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'bad' using errcode = '22023', hint = 'school.bank.error.bad';
end $$;

create or replace function public.save_school_question(p_id uuid, p jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare q public.school_questions; old public.school_questions;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  q := public.check_school_question(p);
  if p_id is null then
    insert into public.school_questions (school_id, created_by, class_id, subject_id, chapter_id, chapter, type, prompt,
                                         options, correct_index, explanation, model_answer, rubric, marks, language)
    values (public.my_school_id(), auth.uid(), q.class_id, q.subject_id, q.chapter_id, q.chapter, q.type, q.prompt,
            q.options, q.correct_index, q.explanation, q.model_answer, q.rubric, q.marks, q.language)
    returning id into q.id;
    return q.id;
  end if;
  select * into old from public.school_questions where id = p_id and school_id = public.my_school_id();
  if not found or not (public.is_school_admin() or old.created_by = auth.uid()) then
    raise exception 'not yours' using errcode = '42501', hint = 'school.error.notYours';
  end if;
  update public.school_questions set class_id = q.class_id, subject_id = q.subject_id, chapter_id = q.chapter_id, chapter = q.chapter,
         type = q.type, prompt = q.prompt, options = q.options, correct_index = q.correct_index, explanation = q.explanation,
         model_answer = q.model_answer, rubric = q.rubric, marks = q.marks, language = q.language, updated_at = now()
   where id = p_id;
  return p_id;
end $$;

-- Many questions at once (Word / pasted text, read in the browser). p_common: class_id,
-- subject_id, chapter_id?, chapter?, language?; p_items: [{type, prompt, options, ...}]. All or nothing.
create or replace function public.import_school_questions(p_common jsonb, p_items jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare it jsonb; q public.school_questions; n integer := 0;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 200 then
    raise exception 'bad' using errcode = '22023', hint = 'school.bank.error.bad';
  end if;
  for it in select * from jsonb_array_elements(p_items) loop
    q := public.check_school_question(coalesce(p_common, '{}'::jsonb) || coalesce(it, '{}'::jsonb));
    insert into public.school_questions (school_id, created_by, class_id, subject_id, chapter_id, chapter, type, prompt,
                                         options, correct_index, explanation, model_answer, rubric, marks, language)
    values (public.my_school_id(), auth.uid(), q.class_id, q.subject_id, q.chapter_id, q.chapter, q.type, q.prompt,
            q.options, q.correct_index, q.explanation, q.model_answer, q.rubric, q.marks, q.language);
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.delete_school_question(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare old public.school_questions;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into old from public.school_questions where id = p_id and school_id = public.my_school_id();
  if not found or not (public.is_school_admin() or old.created_by = auth.uid()) then
    raise exception 'not yours' using errcode = '42501', hint = 'school.error.notYours';
  end if;
  delete from public.school_questions where id = p_id;
end $$;

-- ---------------------------------------------------- RBC bank for schools ----
-- Active questions of the RBC lessons of a class, for school teachers (model answers included:
-- this function is for school staff only, students never reach it). At most 200.
create or replace function public.school_rbc_bank(p_class smallint, p_subject_id uuid default null,
                                                  p_chapter_id uuid default null, p_q text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := left(nullif(btrim(coalesce(p_q, '')), ''), 80);
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(x.j order by x.sort1, x.sort2, x.created_at), '[]'::jsonb) from (
    select s.sort as sort1, l.sequence as sort2, q.created_at, jsonb_build_object(
             'id', q.id, 'type', q.type, 'prompt', q.prompt, 'options', q.options, 'correct_index', q.correct_index,
             'explanation', q.explanation, 'model_answer', q.model_answer, 'rubric', q.rubric,
             'marks', case when q.type = 'written' then coalesce((select sum((pt ->> 'marks')::numeric) + coalesce((q.marking_params ->> 'language_marks')::numeric, 0)
                                                                    from jsonb_array_elements(q.marking_params -> 'points') pt), 10)
                           else 1 end,
             'language', q.language, 'subject_id', s.id, 'subject', s.name_bn, 'chapter_id', l.chapter_id,
             'chapter', c.title, 'lesson', l.title) as j
      from public.questions q
      join public.lessons l on l.id = q.lesson_id
      join public.subjects s on s.id = l.subject_id
      left join public.chapters c on c.id = l.chapter_id
     where q.is_active and s.class_id = p_class
       and (p_subject_id is null or s.id = p_subject_id)
       and (p_chapter_id is null or l.chapter_id = p_chapter_id)
       and (v_q is null or q.prompt ilike '%' || v_q || '%' or l.title ilike '%' || v_q || '%' or c.title ilike '%' || v_q || '%')
     order by s.sort, l.sequence, q.created_at
     limit 200) x);
end $$;

-- ------------------------------------------------------ give homework (v2) ----
-- p: {class_id, subject_id?, subject?, chapter_id?, title, instructions?, total?, due_at,
--     items: [{source: 'own'|'rbc', id, marks?} | {source: 'new', type: 'written', prompt, model_answer?, marks}]}
-- With questions, full marks = the sum of their marks; without, p.total (as before).
create or replace function public.give_homework(p jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public.my_school_id();
  v_class smallint; v_subject text; v_subject_id uuid; v_chapter_id uuid; v_title text; v_due timestamptz;
  v_total numeric; v_id uuid; it jsonb; n smallint := 0; v_marks numeric;
  sq public.school_questions; rq public.questions;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'bad' using errcode = '22023', hint = 'school.bank.error.bad'; end if;
  begin
    v_class := (p ->> 'class_id')::smallint;
    v_subject_id := nullif(p ->> 'subject_id', '')::uuid;
    v_chapter_id := nullif(p ->> 'chapter_id', '')::uuid;
    v_due := (p ->> 'due_at')::timestamptz;
    v_total := nullif(p ->> 'total', '')::numeric;
  exception when others then
    raise exception 'bad' using errcode = '22023', hint = 'school.bank.error.bad';
  end;
  if v_class is null or v_class not between 6 and 12 then raise exception 'class' using errcode = '22023', hint = 'school.error.class'; end if;
  if v_subject_id is not null then
    select coalesce(s.name_bn, '') into v_subject from public.subjects s where s.id = v_subject_id and s.class_id = v_class;
    if v_subject is null then raise exception 'subject' using errcode = '22023', hint = 'school.error.subject'; end if;
  else
    v_subject := btrim(coalesce(p ->> 'subject', ''));
  end if;
  if char_length(v_subject) not between 1 and 80 then raise exception 'subject' using errcode = '22023', hint = 'school.error.subject'; end if;
  if v_chapter_id is not null and not exists (select 1 from public.chapters c where c.id = v_chapter_id and c.subject_id = v_subject_id) then
    raise exception 'chapter' using errcode = '22023', hint = 'school.bank.error.chapter';
  end if;
  v_title := btrim(coalesce(p ->> 'title', ''));
  if char_length(v_title) not between 1 and 150 then raise exception 'title' using errcode = '22023', hint = 'school.error.title'; end if;
  if v_due is null or v_due <= now() then raise exception 'due' using errcode = '22023', hint = 'school.error.due'; end if;
  if jsonb_typeof(coalesce(p -> 'items', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p -> 'items', '[]'::jsonb)) > 50 then
    raise exception 'items' using errcode = '22023', hint = 'school.bank.error.tooMany';
  end if;
  if jsonb_array_length(coalesce(p -> 'items', '[]'::jsonb)) = 0 and (v_total is null or v_total <= 0 or v_total > 200) then
    raise exception 'marks' using errcode = '22023', hint = 'school.error.total';
  end if;

  insert into public.homework (school_id, teacher_id, class_id, subject, subject_id, chapter_id, title, instructions, total_marks, due_at)
  values (v_school, auth.uid(), v_class, v_subject, v_subject_id, v_chapter_id, v_title,
          left(nullif(btrim(coalesce(p ->> 'instructions', '')), ''), 4000), coalesce(v_total, 10), v_due)
  returning id into v_id;

  for it in select * from jsonb_array_elements(coalesce(p -> 'items', '[]'::jsonb)) loop
    n := n + 1;
    begin
      v_marks := nullif(it ->> 'marks', '')::numeric;
    exception when others then
      raise exception 'marks' using errcode = '22023', hint = 'school.error.marks';
    end;
    if v_marks is not null and (v_marks <= 0 or v_marks > 100) then raise exception 'marks' using errcode = '22023', hint = 'school.error.marks'; end if;
    if it ->> 'source' = 'own' then
      select * into sq from public.school_questions where id = nullif(it ->> 'id', '')::uuid and school_id = v_school;
      if not found then raise exception 'question' using errcode = '22023', hint = 'school.bank.error.missing'; end if;
      insert into public.homework_items (homework_id, sort, source, source_id, type, prompt, options, correct_index, explanation,
                                         model_answer, rubric, marks, language)
      values (v_id, n, 'own', sq.id, sq.type, sq.prompt, sq.options, sq.correct_index, sq.explanation, sq.model_answer, sq.rubric,
              case when sq.type = 'mcq' then coalesce(v_marks, 1) else coalesce(v_marks, sq.marks) end, sq.language);
    elsif it ->> 'source' = 'rbc' then
      select q.* into rq from public.questions q join public.lessons l on l.id = q.lesson_id join public.subjects s on s.id = l.subject_id
       where q.id = nullif(it ->> 'id', '')::uuid and q.is_active and s.class_id = v_class;
      if not found then raise exception 'question' using errcode = '22023', hint = 'school.bank.error.missing'; end if;
      insert into public.homework_items (homework_id, sort, source, source_id, type, prompt, options, correct_index, explanation,
                                         model_answer, rubric, marking_params, marks, language)
      values (v_id, n, 'rbc', rq.id, rq.type::text, rq.prompt, rq.options, rq.correct_index, rq.explanation, rq.model_answer, rq.rubric,
              rq.marking_params, case when rq.type::text = 'mcq' then coalesce(v_marks, 1) else coalesce(v_marks, 10) end, rq.language);
    elsif it ->> 'source' = 'new' then
      if char_length(btrim(coalesce(it ->> 'prompt', ''))) not between 1 and 3000 then
        raise exception 'bad' using errcode = '22023', hint = 'school.bank.error.bad';
      end if;
      insert into public.homework_items (homework_id, sort, source, type, prompt, model_answer, rubric, marks)
      values (v_id, n, 'new', 'written', btrim(it ->> 'prompt'),
              left(nullif(btrim(coalesce(it ->> 'model_answer', '')), ''), 4000),
              left(nullif(btrim(coalesce(it ->> 'rubric', '')), ''), 4000), coalesce(v_marks, 10));
    else
      raise exception 'bad' using errcode = '22023', hint = 'school.bank.error.bad';
    end if;
  end loop;
  if n > 0 then
    update public.homework set total_marks = (select sum(marks) from public.homework_items where homework_id = v_id) where id = v_id;
    if (select total_marks from public.homework where id = v_id) > 200 then
      raise exception 'total' using errcode = '22023', hint = 'school.error.total';
    end if;
  end if;
  return v_id;
end $$;

-- ------------------------------------------------------------- students ----
-- The questions of a homework for the student, with their answers. Correct answers and
-- explanations only after the due time; model answers never.
create or replace function public.student_homework_items(p_homework_id uuid, p_submission_id uuid, p_show boolean)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', i.id, 'type', i.type, 'prompt', i.prompt, 'options', i.options, 'marks', i.marks, 'language', i.language,
           'correct_index', case when p_show then i.correct_index end,
           'explanation', case when p_show then i.explanation end,
           'choice', a.choice, 'answer_text', a.answer_text, 'image_paths', coalesce(to_jsonb(a.image_paths), '[]'::jsonb),
           'got', case when a.status <> 'pending' then a.marks end, 'feedback', a.feedback, 'status', a.status,
           'points', case when a.status in ('ai', 'teacher') then a.details -> 'points' end
         ) order by i.sort), '[]'::jsonb)
    from public.homework_items i
    left join public.homework_answers a on a.item_id = i.id and a.submission_id = p_submission_id
   where i.homework_id = p_homework_id
$$;

create or replace function public.my_homework()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', h.id, 'subject', h.subject, 'title', h.title, 'instructions', h.instructions,
           'total_marks', h.total_marks, 'due_at', h.due_at, 'created_at', h.created_at,
           'teacher_name', t.full_name, 'open', h.due_at > now(),
           'chapter', (select c.title from public.chapters c where c.id = h.chapter_id),
           'submitted_at', x.submitted_at, 'answer_text', x.answer_text, 'image_paths', coalesce(to_jsonb(x.image_paths), '[]'::jsonb),
           'marks', x.marks, 'feedback', x.feedback, 'marked_at', x.marked_at,
           'items', public.student_homework_items(h.id, x.id, h.due_at <= now())
         ) order by h.due_at desc), '[]'::jsonb)
    from public.profiles p
    join public.schools s on s.id = p.school_id and s.is_registered
    join public.homework h on h.school_id = p.school_id and h.class_id = p.class_id
    left join public.profiles t on t.id = h.teacher_id
    left join public.homework_submissions x on x.homework_id = h.id and x.student_id = p.id
   where p.id = auth.uid() and public.current_user_role()::text = 'student'
     and h.created_at >= public.report_cutoff()
$$;

-- Answers to a homework with questions, sent once. p_answers: [{item_id, choice?, text?, paths?}].
-- MCQs are marked here; written answers wait for AI (or the teacher). Returns the submission id
-- and how many written answers wait.
create or replace function public.submit_homework_answers(p_homework_id uuid, p_answers jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  h public.homework; p public.profiles; x public.homework_submissions; i public.homework_items;
  a jsonb; v_choice smallint; v_text text; v_paths text[]; v_path text; v_any boolean := false; v_wait integer := 0;
begin
  select * into p from public.profiles where id = auth.uid() and is_active;
  if not found or p.role::text <> 'student' then raise exception 'students only' using errcode = '42501'; end if;
  select * into h from public.homework where id = p_homework_id;
  if not found or h.school_id is distinct from p.school_id or h.class_id is distinct from p.class_id
     or not exists (select 1 from public.schools s where s.id = h.school_id and s.is_registered) then
    raise exception 'not your homework' using errcode = '42501', hint = 'school.error.notYours';
  end if;
  if h.due_at <= now() then raise exception 'closed' using errcode = '22023', hint = 'school.error.closed'; end if;
  if not exists (select 1 from public.homework_items where homework_id = h.id) then
    raise exception 'no questions' using errcode = '22023', hint = 'school.error.notYours';
  end if;
  if exists (select 1 from public.homework_submissions where homework_id = h.id and student_id = p.id) then
    raise exception 'already sent' using errcode = '22023', hint = 'school.error.sentOnce';
  end if;
  if jsonb_typeof(p_answers) is distinct from 'array' then raise exception 'empty' using errcode = '22023', hint = 'school.error.empty'; end if;

  insert into public.homework_submissions (homework_id, student_id) values (h.id, p.id) returning * into x;
  for i in select * from public.homework_items where homework_id = h.id order by sort loop
    select e into a from jsonb_array_elements(p_answers) e where e ->> 'item_id' = i.id::text limit 1;
    v_choice := null; v_text := null; v_paths := '{}';
    if a is not null then
      begin
        v_choice := case when jsonb_typeof(a -> 'choice') = 'number' then (a ->> 'choice')::smallint end;
        v_text := left(nullif(btrim(coalesce(a ->> 'text', '')), ''), 5000);
        v_paths := case when jsonb_typeof(a -> 'paths') = 'array' then array(select jsonb_array_elements_text(a -> 'paths')) else '{}' end;
      exception when others then
        raise exception 'bad answer' using errcode = '22023', hint = 'school.error.empty';
      end;
    end if;
    if cardinality(v_paths) > 4 then raise exception 'too many photos' using errcode = '22023', hint = 'exam.error.tooManyPhotos'; end if;
    foreach v_path in array v_paths loop
      if v_path not like p.id::text || '/hw-' || h.id::text || '/%' or v_path like '%..%' then
        raise exception 'bad photo path' using errcode = '22023';
      end if;
    end loop;
    if i.type = 'mcq' then
      if v_choice is not null and (v_choice < 0 or v_choice >= jsonb_array_length(i.options)) then v_choice := null; end if;
      v_any := v_any or v_choice is not null;
      insert into public.homework_answers (submission_id, item_id, choice, marks, status, marked_at)
      values (x.id, i.id, v_choice, case when v_choice = i.correct_index then i.marks else 0 end, 'auto', now());
    else
      v_any := v_any or v_text is not null or cardinality(v_paths) > 0;
      if v_text is null and cardinality(v_paths) = 0 then
        insert into public.homework_answers (submission_id, item_id, marks, status, marked_at) values (x.id, i.id, 0, 'auto', now());
      else
        insert into public.homework_answers (submission_id, item_id, answer_text, image_paths, status)
        values (x.id, i.id, v_text, v_paths, 'pending');
        v_wait := v_wait + 1;
      end if;
    end if;
  end loop;
  if not v_any then raise exception 'empty' using errcode = '22023', hint = 'school.error.empty'; end if;
  perform public.refresh_homework_total(x.id);
  return jsonb_build_object('id', x.id, 'waiting', v_wait);
end $$;

-- The old one-box answer stays for homework without questions.
create or replace function public.submit_homework(p_homework_id uuid, p_text text, p_paths text[])
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h public.homework; p public.profiles; x public.homework_submissions;
        v_text text := nullif(btrim(coalesce(p_text, '')), ''); v_paths text[] := coalesce(p_paths, '{}'); v_path text;
begin
  select * into p from public.profiles where id = auth.uid() and is_active;
  if not found or p.role::text <> 'student' then raise exception 'students only' using errcode = '42501'; end if;
  select * into h from public.homework where id = p_homework_id;
  if not found or h.school_id is distinct from p.school_id or h.class_id is distinct from p.class_id
     or not exists (select 1 from public.schools s where s.id = h.school_id and s.is_registered) then
    raise exception 'not your homework' using errcode = '42501', hint = 'school.error.notYours';
  end if;
  if exists (select 1 from public.homework_items where homework_id = h.id) then
    raise exception 'has questions' using errcode = '22023', hint = 'school.error.notYours';
  end if;
  if h.due_at <= now() then raise exception 'closed' using errcode = '22023', hint = 'school.error.closed'; end if;
  if v_text is null and cardinality(v_paths) = 0 then raise exception 'empty' using errcode = '22023', hint = 'school.error.empty'; end if;
  if cardinality(v_paths) > 4 then raise exception 'too many photos' using errcode = '22023', hint = 'exam.error.tooManyPhotos'; end if;
  if v_text is not null and char_length(v_text) > 5000 then raise exception 'too long' using errcode = '22023', hint = 'school.error.tooLong'; end if;
  foreach v_path in array v_paths loop
    if v_path not like p.id::text || '/hw-' || h.id::text || '/%' or v_path like '%..%' then
      raise exception 'bad photo path' using errcode = '22023';
    end if;
  end loop;
  select * into x from public.homework_submissions where homework_id = h.id and student_id = p.id;
  if found and x.marks is not null then raise exception 'already marked' using errcode = '22023', hint = 'school.error.marked'; end if;
  insert into public.homework_submissions as s (homework_id, student_id, answer_text, image_paths, submitted_at)
  values (h.id, p.id, v_text, v_paths, now())
  on conflict (homework_id, student_id) do update
    set answer_text = excluded.answer_text, image_paths = excluded.image_paths, submitted_at = now()
  returning * into x;
  return jsonb_build_object('id', x.id, 'submitted_at', x.submitted_at);
end $$;

-- ------------------------------------------------------------- teachers ----
create or replace function public.homework_view(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare h public.homework := public.my_homework_row(p_id); v jsonb;
begin
  select jsonb_build_object(
    'homework', jsonb_build_object('id', h.id, 'class_id', h.class_id, 'subject', h.subject, 'title', h.title,
                  'instructions', h.instructions, 'total_marks', h.total_marks, 'due_at', h.due_at,
                  'chapter', (select c.title from public.chapters c where c.id = h.chapter_id),
                  'teacher_name', (select full_name from public.profiles where id = h.teacher_id)),
    'items', coalesce((select jsonb_agg(jsonb_build_object(
                  'id', i.id, 'sort', i.sort, 'source', i.source, 'type', i.type, 'prompt', i.prompt, 'options', i.options,
                  'correct_index', i.correct_index, 'model_answer', i.model_answer, 'rubric', i.rubric, 'marks', i.marks,
                  'language', i.language) order by i.sort)
                  from public.homework_items i where i.homework_id = h.id), '[]'::jsonb),
    'students', coalesce((select jsonb_agg(jsonb_build_object(
                  'student_id', p.id, 'name', p.full_name, 'code', p.student_code,
                  'submission_id', x.id, 'submitted_at', x.submitted_at, 'answer_text', x.answer_text,
                  'image_paths', coalesce(to_jsonb(x.image_paths), '[]'::jsonb), 'marks', x.marks, 'feedback', x.feedback,
                  'answers', coalesce((select jsonb_agg(jsonb_build_object(
                                'id', a.id, 'item_id', a.item_id, 'choice', a.choice, 'answer_text', a.answer_text,
                                'image_paths', to_jsonb(a.image_paths), 'marks', a.marks, 'feedback', a.feedback,
                                'status', a.status, 'details', a.details))
                              from public.homework_answers a where a.submission_id = x.id), '[]'::jsonb)
                ) order by (x.id is null), x.marks is not null, p.full_name)
                  from public.profiles p
                  left join public.homework_submissions x on x.homework_id = h.id and x.student_id = p.id
                 where p.school_id = h.school_id and p.class_id = h.class_id and p.role::text = 'student'
                   and p.enrolled_at is not null and p.is_active), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- Homework without questions: marks and a comment. With questions: only the comment
-- (the marks come from the questions).
create or replace function public.mark_homework(p_submission_id uuid, p_marks numeric, p_feedback text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare h public.homework; x public.homework_submissions;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into x from public.homework_submissions where id = p_submission_id;
  if x.id is null then raise exception 'not yours' using errcode = '42501', hint = 'school.error.notYours'; end if;
  h := public.my_homework_row(x.homework_id);
  if exists (select 1 from public.homework_items where homework_id = h.id) then
    update public.homework_submissions set feedback = left(nullif(btrim(coalesce(p_feedback, '')), ''), 2000), marked_by = auth.uid()
     where id = x.id;
    return;
  end if;
  if p_marks is null or p_marks < 0 or p_marks > h.total_marks then
    raise exception 'marks' using errcode = '22023', hint = 'school.error.marks';
  end if;
  update public.homework_submissions
     set marks = p_marks, feedback = nullif(btrim(coalesce(p_feedback, '')), ''), marked_by = auth.uid(), marked_at = now()
   where id = x.id;
end $$;

-- The teacher's marks and advice for one answer; always wins over AI, can be changed any time.
create or replace function public.mark_homework_answer(p_answer_id uuid, p_marks numeric, p_feedback text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare a public.homework_answers; i public.homework_items; x public.homework_submissions;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into a from public.homework_answers where id = p_answer_id;
  if a.id is null then raise exception 'not yours' using errcode = '42501', hint = 'school.error.notYours'; end if;
  select * into x from public.homework_submissions where id = a.submission_id;
  perform public.my_homework_row(x.homework_id);
  select * into i from public.homework_items where id = a.item_id;
  if p_marks is null or p_marks < 0 or p_marks > i.marks or p_marks * 2 <> trunc(p_marks * 2) then
    raise exception 'marks' using errcode = '22023', hint = 'school.error.marks';
  end if;
  update public.homework_answers
     set marks = p_marks, feedback = left(nullif(btrim(coalesce(p_feedback, '')), ''), 2000), status = 'teacher',
         marked_by = auth.uid(), marked_at = now()
   where id = a.id;
  perform public.refresh_homework_total(a.submission_id);
end $$;

-- AI's marks (service role, from the web server). Never over a teacher's marks.
create or replace function public.save_homework_ai_mark(p_answer_id uuid, p_marks numeric, p_feedback text, p_details jsonb)
returns boolean
language plpgsql security definer set search_path = '' as $$
declare a public.homework_answers; i public.homework_items;
begin
  select * into a from public.homework_answers where id = p_answer_id;
  if not found or a.status = 'teacher' then return false; end if;
  select * into i from public.homework_items where id = a.item_id;
  if p_marks is not null and (p_marks < 0 or p_marks > i.marks) then raise exception 'marks' using errcode = '22023'; end if;
  -- an unreadable answer (marks null) stays for the teacher, with AI's note
  update public.homework_answers
     set marks = p_marks, feedback = left(nullif(btrim(coalesce(p_feedback, '')), ''), 2000),
         status = case when p_marks is null then 'pending' else 'ai' end,
         details = p_details, marked_at = case when p_marks is null then null else now() end
   where id = a.id;
  perform public.refresh_homework_total(a.submission_id);
  return true;
end $$;

-- ------------------------------------------------ retention (see D10/D11) ----
create or replace function public.old_report_photos()
returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(t.path), '{}') from (
    select p.path
      from public.exam_attempts a
      join public.attempt_answers aa on aa.attempt_id = a.id
      cross join lateral unnest(aa.image_paths) as p(path)
     where coalesce(a.submitted_at, a.started_at) < now() - make_interval(days => public.photo_keep_days())
    union all
    select p.path
      from public.homework_submissions x
      cross join lateral unnest(x.image_paths) as p(path)
     where x.submitted_at < now() - make_interval(days => public.photo_keep_days())
    union all
    select p.path
      from public.homework_submissions x
      join public.homework_answers ha on ha.submission_id = x.id
      cross join lateral unnest(ha.image_paths) as p(path)
     where x.submitted_at < now() - make_interval(days => public.photo_keep_days())
  ) t
$$;

create or replace function public.clear_old_report_photos(p_paths text[])
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer; v_m integer; v_k integer;
begin
  update public.attempt_answers set image_paths = '{}' where image_paths && p_paths;
  get diagnostics v_n = row_count;
  update public.homework_submissions set image_paths = '{}' where image_paths && p_paths;
  get diagnostics v_m = row_count;
  update public.homework_answers set image_paths = '{}' where image_paths && p_paths;
  get diagnostics v_k = row_count;
  return v_n + v_m + v_k;
end $$;

-- ---------------------------------------------------------------- grants ----
do $$
declare f text;
begin
  foreach f in array array[
    'public.school_bank(smallint, uuid, uuid, text)', 'public.save_school_question(uuid, jsonb)',
    'public.import_school_questions(jsonb, jsonb)', 'public.delete_school_question(uuid)',
    'public.school_rbc_bank(smallint, uuid, uuid, text)', 'public.give_homework(jsonb)',
    'public.my_homework()', 'public.submit_homework_answers(uuid, jsonb)', 'public.submit_homework(uuid, text, text[])',
    'public.homework_view(uuid)', 'public.mark_homework(uuid, numeric, text)', 'public.mark_homework_answer(uuid, numeric, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach f in array array[
    'public.my_homework_row(uuid)', 'public.refresh_homework_total(uuid)', 'public.school_question_json(public.school_questions)',
    'public.check_school_question(jsonb)', 'public.student_homework_items(uuid, uuid, boolean)',
    'public.save_homework_ai_mark(uuid, numeric, text, jsonb)',
    'public.old_report_photos()', 'public.clear_old_report_photos(text[])'
  ] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
