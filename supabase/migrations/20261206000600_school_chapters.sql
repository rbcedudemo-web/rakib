-- =============================================================================
-- D14b: chapters for school homework (Rakib, 6 Dec).
--   school_chapters(class, subject)   every chapter name of a subject from BOTH banks: the
--                                     RBC chapters and the chapters the school typed, with
--                                     how many questions each bank has in it
--   school_bank / school_rbc_bank     now filter by chapter NAME (picked from the list or
--                                     typed: part of the name is enough)
--   homework.chapter                  a typed chapter that is not an RBC chapter
-- A typed chapter with the same name as an RBC chapter is saved as that chapter.
-- Safe to run more than once.
-- =============================================================================

alter table public.homework add column if not exists chapter text check (chapter is null or char_length(chapter) <= 150);

drop function if exists public.school_bank(smallint, uuid, uuid, text);
drop function if exists public.school_rbc_bank(smallint, uuid, uuid, text);

-- Chapter name of a bank question (RBC chapter title or the typed name).
create or replace function public.school_chapter_name(p_chapter_id uuid, p_chapter text)
returns text
language sql stable security definer set search_path = '' as $$
  select coalesce((select c.title from public.chapters c where c.id = p_chapter_id), p_chapter)
$$;

-- Every chapter of the subject that either bank knows, RBC chapters first (in book order).
create or replace function public.school_chapters(p_class smallint, p_subject_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id();
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'own', x.own, 'rbc', x.rbc) order by x.rbc_sort nulls last, x.name), '[]'::jsonb) from (
    select n.name, min(n.rbc_sort) as rbc_sort,
           count(*) filter (where n.kind = 'own') as own,
           count(*) filter (where n.kind = 'rbc') as rbc
      from (
        -- RBC chapters (also when they have no questions yet)
        select btrim(c.title) as name, s.sort * 1000 + c.sort as rbc_sort, 'chapter' as kind
          from public.chapters c join public.subjects s on s.id = c.subject_id
         where s.class_id = p_class and (p_subject_id is null or s.id = p_subject_id)
        union all
        select btrim(c.title), s.sort * 1000 + c.sort, 'rbc'
          from public.questions q join public.lessons l on l.id = q.lesson_id
          join public.subjects s on s.id = l.subject_id join public.chapters c on c.id = l.chapter_id
         where q.is_active and s.class_id = p_class and (p_subject_id is null or s.id = p_subject_id)
        union all
        select btrim(public.school_chapter_name(q.chapter_id, q.chapter)), null, 'own'
          from public.school_questions q
         where q.school_id = v_school and q.class_id = p_class and (p_subject_id is null or q.subject_id = p_subject_id)
           and public.school_chapter_name(q.chapter_id, q.chapter) is not null
      ) n
     where n.name <> ''
     group by n.name) x);
end $$;

-- Filters are optional; p_chapter matches the chapter name (a part is enough), p_q the question
-- text. At most 300, in chapter order, then oldest first (the order they were written).
create or replace function public.school_bank(p_class smallint default null, p_subject_id uuid default null,
                                              p_chapter text default null, p_q text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := left(nullif(btrim(coalesce(p_q, '')), ''), 80); v_ch text := left(nullif(btrim(coalesce(p_chapter, '')), ''), 150);
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(public.school_question_json(q) order by x.chapter_name nulls last, q.created_at), '[]'::jsonb)
    from public.school_questions q join (
    select q.id, public.school_chapter_name(q.chapter_id, q.chapter) as chapter_name from public.school_questions q
     where q.school_id = public.my_school_id()
       and (p_class is null or q.class_id = p_class)
       and (p_subject_id is null or q.subject_id = p_subject_id)
       and (v_ch is null or public.school_chapter_name(q.chapter_id, q.chapter) ilike '%' || v_ch || '%')
       and (v_q is null or q.prompt ilike '%' || v_q || '%')
     order by 2 nulls last, q.created_at
     limit 300) x on x.id = q.id);
end $$;

-- Active questions of the RBC lessons of a class, for school teachers (model answers included:
-- school staff only, students never reach it). At most 300, in book order.
create or replace function public.school_rbc_bank(p_class smallint, p_subject_id uuid default null,
                                                  p_chapter text default null, p_q text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_q text := left(nullif(btrim(coalesce(p_q, '')), ''), 80); v_ch text := left(nullif(btrim(coalesce(p_chapter, '')), ''), 150);
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(x.j order by x.sort1, x.sort2, x.sort3, x.created_at), '[]'::jsonb) from (
    select s.sort as sort1, coalesce(c.sort, 32000) as sort2, l.sequence as sort3, q.created_at, jsonb_build_object(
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
       and (v_ch is null or c.title ilike '%' || v_ch || '%')
       and (v_q is null or q.prompt ilike '%' || v_q || '%' or l.title ilike '%' || v_q || '%')
     order by s.sort, coalesce(c.sort, 32000), l.sequence, q.created_at
     limit 300) x);
end $$;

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
  -- a typed chapter with the same name as an RBC chapter of the subject becomes that chapter
  if q.chapter is not null then
    select c.id into q.chapter_id from public.chapters c where c.subject_id = s.id and lower(btrim(c.title)) = lower(q.chapter) limit 1;
    if q.chapter_id is not null then q.chapter := null; end if;
  end if;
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

create or replace function public.give_homework(p jsonb)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_school uuid := public.my_school_id();
  v_class smallint; v_subject text; v_subject_id uuid; v_chapter_id uuid; v_title text; v_due timestamptz; v_chapter text;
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
  v_chapter := left(nullif(btrim(coalesce(p ->> 'chapter', '')), ''), 150);
  if v_chapter_id is null and v_chapter is not null and v_subject_id is not null then
    select c.id into v_chapter_id from public.chapters c where c.subject_id = v_subject_id and lower(btrim(c.title)) = lower(v_chapter) limit 1;
  end if;
  if v_chapter_id is not null then v_chapter := null; end if;
  v_title := btrim(coalesce(p ->> 'title', ''));
  if char_length(v_title) not between 1 and 150 then raise exception 'title' using errcode = '22023', hint = 'school.error.title'; end if;
  if v_due is null or v_due <= now() then raise exception 'due' using errcode = '22023', hint = 'school.error.due'; end if;
  if jsonb_typeof(coalesce(p -> 'items', '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p -> 'items', '[]'::jsonb)) > 50 then
    raise exception 'items' using errcode = '22023', hint = 'school.bank.error.tooMany';
  end if;
  if jsonb_array_length(coalesce(p -> 'items', '[]'::jsonb)) = 0 and (v_total is null or v_total <= 0 or v_total > 200) then
    raise exception 'marks' using errcode = '22023', hint = 'school.error.total';
  end if;

  insert into public.homework (school_id, teacher_id, class_id, subject, subject_id, chapter_id, chapter, title, instructions, total_marks, due_at)
  values (v_school, auth.uid(), v_class, v_subject, v_subject_id, v_chapter_id, v_chapter, v_title,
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

create or replace function public.my_homework()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', h.id, 'subject', h.subject, 'title', h.title, 'instructions', h.instructions,
           'total_marks', h.total_marks, 'due_at', h.due_at, 'created_at', h.created_at,
           'teacher_name', t.full_name, 'open', h.due_at > now(),
           'chapter', coalesce((select c.title from public.chapters c where c.id = h.chapter_id), h.chapter),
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

create or replace function public.homework_view(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare h public.homework := public.my_homework_row(p_id); v jsonb;
begin
  select jsonb_build_object(
    'homework', jsonb_build_object('id', h.id, 'class_id', h.class_id, 'subject', h.subject, 'title', h.title,
                  'instructions', h.instructions, 'total_marks', h.total_marks, 'due_at', h.due_at,
                  'chapter', coalesce((select c.title from public.chapters c where c.id = h.chapter_id), h.chapter),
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

do $$
declare f text;
begin
  foreach f in array array[
    'public.school_chapters(smallint, uuid)', 'public.school_bank(smallint, uuid, text, text)',
    'public.school_rbc_bank(smallint, uuid, text, text)', 'public.give_homework(jsonb)',
    'public.my_homework()', 'public.homework_view(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach f in array array['public.school_chapter_name(uuid, text)', 'public.check_school_question(jsonb)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
