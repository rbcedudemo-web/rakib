-- =============================================================================
-- School LMS: both ways for every list (Rakib, 7 Dec): by hand one at a time,
-- or many at once from Excel in the layout of the sample files.
--  * one student added or changed by hand;
--  * the class routine, the academic calendar, an exam routine and an exam's
--    marks from Excel. Each import reports what it could not place.
-- =============================================================================

-- --------------------------------------------------- one student by hand ----
-- p_id null adds; otherwise changes that line (section, roll, name, group, numbers).
create or replace function public.save_roster_row(p_id uuid, p_section uuid, p_roll integer, p_name text,
  p_group text default null, p_phones text[] default '{}')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_id uuid; v_name text := btrim(coalesce(p_name, ''));
        v_group text := nullif(btrim(coalesce(p_group, '')), ''); v_phones text[]; c public.school_sections;
        v_yname text; v_prefix text; v_code text;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  select * into c from public.school_sections where id = p_section and school_id = v_school;
  if c.id is null then raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  if p_roll is null or p_roll not between 1 and 999 then raise exception 'roll' using errcode = '22023', hint = 'school.roster.err.roll'; end if;
  if char_length(v_name) not between 1 and 120 then raise exception 'name' using errcode = '22023', hint = 'school.roster.err.name'; end if;
  v_phones := array(select distinct x from unnest(coalesce(p_phones, '{}')) x where btrim(x) <> '');
  if cardinality(v_phones) > 3 or exists (select 1 from unnest(v_phones) x where x !~ '^8801[3-9][0-9]{8}$') then
    raise exception 'phone' using errcode = '22023', hint = 'school.roster.err.phone';
  end if;
  if v_group is not null and (v_group not in ('science', 'commerce', 'arts') or not public.section_takes_groups(p_section)) then
    raise exception 'bad group' using errcode = '22023', hint = 'school.error.group';
  end if;
  if exists (select 1 from public.school_roster where section_id = p_section and roll = p_roll and id is distinct from p_id) then
    raise exception 'roll taken' using errcode = '23505', hint = 'school.roster.err.rollTaken';
  end if;
  if p_id is null then
    select y.name into v_yname from public.school_years y where y.id = c.year_id;
    select coalesce(code, 'SCH') into v_prefix from public.schools where id = v_school;
    v_code := public.norm_school_code(v_prefix || '-' || right(regexp_replace(v_yname, '\D', '', 'g'), 2) || '-'
              || lpad(c.class_id::text, 2, '0') || c.name || '-' || p_roll::text);
    if exists (select 1 from public.school_roster where school_id = v_school and school_code = v_code) then
      raise exception 'code taken' using errcode = '23505', hint = 'school.roster.err.codeTaken';
    end if;
    insert into public.school_roster (school_id, section_id, roll, name, school_code, guardian_phones, group_code)
    values (v_school, p_section, p_roll, v_name, v_code, v_phones, v_group) returning id into v_id;
  else
    update public.school_roster set section_id = p_section, roll = p_roll, name = v_name, guardian_phones = v_phones,
           group_code = v_group, updated_at = now()
     where id = p_id and school_id = v_school returning id into v_id;
    if v_id is null then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  end if;
  return v_id;
end $$;

-- ------------------------------------------------------ routine from Excel ----
-- How a teacher's name is compared: case, spaces and dots do not matter.
create or replace function public.norm_person_name(p text)
returns text
language sql immutable set search_path = '' as $$
  select lower(regexp_replace(regexp_replace(btrim(coalesce(p, '')), '[.,]', '', 'g'), '\s+', ' ', 'g'))
$$;

-- p_rows: [{class, section, weekday, period (1 = first class period, breaks not counted),
-- subject, teacher (name), room, group}]. Each section in the file gets its whole
-- week replaced. Teachers are matched by name; an unknown name leaves the class without one.
create or replace function public.import_school_routine(p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; r jsonb; v_section uuid; v_period uuid; v_teacher uuid;
        v_group text; v_tname text; n int := 0; v_sections uuid[] := '{}';
        v_missing text[] := '{}'; v_unknown text[] := '{}'; v_noperiod int := 0;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  if v_year is null then raise exception 'no year' using errcode = 'P0002', hint = 'school.error.noYear'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 3000 then
    raise exception 'too many' using errcode = '22023', hint = 'school.import.tooMany';
  end if;
  if not exists (select 1 from public.school_periods where year_id = v_year) then
    raise exception 'no periods' using errcode = 'P0002', hint = 'school.import.noPeriods';
  end if;
  -- first pass: which sections are in the file; clear their week
  for r in select * from jsonb_array_elements(p_rows) loop
    select id into v_section from public.school_sections
     where year_id = v_year and class_id = (r ->> 'class')::int and lower(name) = lower(btrim(r ->> 'section'));
    if v_section is null then
      if not ((r ->> 'class') || '-' || (r ->> 'section')) = any(v_missing) then v_missing := v_missing || ((r ->> 'class') || '-' || (r ->> 'section')); end if;
    elsif not v_section = any(v_sections) then
      v_sections := v_sections || v_section;
    end if;
  end loop;
  delete from public.school_routine where section_id = any(v_sections);
  for r in select * from jsonb_array_elements(p_rows) loop
    select id into v_section from public.school_sections
     where year_id = v_year and class_id = (r ->> 'class')::int and lower(name) = lower(btrim(r ->> 'section'));
    continue when v_section is null;
    if coalesce((r ->> 'weekday')::int, -1) not in (0, 1, 2, 3, 4, 6) or char_length(btrim(coalesce(r ->> 'subject', ''))) not between 1 and 60 then
      continue;
    end if;
    select p.id into v_period from public.school_periods p where p.year_id = v_year and not p.is_break
     order by p.number offset greatest(coalesce((r ->> 'period')::int, 0) - 1, 0) limit 1;
    if v_period is null or coalesce((r ->> 'period')::int, 0) < 1 then v_noperiod := v_noperiod + 1; continue; end if;
    v_tname := nullif(btrim(coalesce(r ->> 'teacher', '')), '');
    v_teacher := null;
    if v_tname is not null then
      select p.id into v_teacher from public.profiles p
       where p.school_id = v_school and p.role::text in ('school_teacher', 'school_admin')
         and public.norm_person_name(p.full_name) = public.norm_person_name(v_tname)
       order by p.is_active desc limit 1;
      if v_teacher is null and not v_tname = any(v_unknown) then v_unknown := v_unknown || v_tname; end if;
    end if;
    v_group := nullif(r ->> 'group', '');
    if v_group is not null and (v_group not in ('science', 'commerce', 'arts') or not public.section_takes_groups(v_section)) then
      v_group := null;
    end if;
    -- a cell is either the whole section or split, never both: the later line wins
    delete from public.school_routine where section_id = v_section and weekday = (r ->> 'weekday')::smallint and period_id = v_period
       and case when v_group is null then group_code is not null else group_code is null end;
    insert into public.school_routine (school_id, section_id, weekday, period_id, subject, teacher_id, room, group_code)
    values (v_school, v_section, (r ->> 'weekday')::smallint, v_period, btrim(r ->> 'subject'), v_teacher,
            left(nullif(btrim(coalesce(r ->> 'room', '')), ''), 20), v_group)
    on conflict (section_id, weekday, period_id, (coalesce(group_code, ''))) do update
      set subject = excluded.subject, teacher_id = excluded.teacher_id, room = excluded.room, updated_at = now();
    n := n + 1;
  end loop;
  return jsonb_build_object('sections', cardinality(v_sections), 'cells', n, 'missing_sections', to_jsonb(v_missing),
                            'unknown_teachers', to_jsonb(v_unknown), 'no_period', v_noperiod);
end $$;

-- ---------------------------------------------------- calendar from Excel ----
-- p_rows: [{title, starts, ends, kind}]; the same title on the same day is not added twice.
create or replace function public.import_school_calendar(p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; r jsonb; v_title text; v_kind text; v_s date; v_e date;
        n int := 0; v_same int := 0; v_bad int := 0;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  if v_year is null then raise exception 'no year' using errcode = 'P0002', hint = 'school.error.noYear'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'too many' using errcode = '22023', hint = 'school.import.tooMany';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      v_title := btrim(coalesce(r ->> 'title', '')); v_kind := coalesce(nullif(r ->> 'kind', ''), 'holiday');
      v_s := (r ->> 'starts')::date; v_e := coalesce(nullif(r ->> 'ends', '')::date, v_s);
    exception when others then v_bad := v_bad + 1; continue;
    end;
    if char_length(v_title) not between 2 and 120 or v_s is null or v_e < v_s or v_kind not in ('holiday', 'exam', 'event') then
      v_bad := v_bad + 1; continue;
    end if;
    if exists (select 1 from public.school_calendar where school_id = v_school and starts_on = v_s and lower(title) = lower(v_title)) then
      v_same := v_same + 1; continue;
    end if;
    insert into public.school_calendar (school_id, year_id, starts_on, ends_on, title, kind) values (v_school, v_year, v_s, v_e, v_title, v_kind);
    n := n + 1;
  end loop;
  return jsonb_build_object('added', n, 'already', v_same, 'bad', v_bad);
end $$;

-- ------------------------------------------------ exam routine from Excel ----
-- p_rows: [{class, section, subject, full, pass, date, time, room, group}] for one exam.
create or replace function public.import_exam_papers(p_exam uuid, p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; r jsonb; v_section uuid; v_group text; v_full int; v_pass int;
        n int := 0; v_bad int := 0; v_missing text[] := '{}';
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if not exists (select 1 from public.school_exams where id = p_exam and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  v_year := public.school_current_year(v_school);
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 1500 then
    raise exception 'too many' using errcode = '22023', hint = 'school.import.tooMany';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    begin
      select id into v_section from public.school_sections
       where year_id = v_year and class_id = (r ->> 'class')::int and lower(name) = lower(btrim(r ->> 'section'));
      if v_section is null then
        if not ((r ->> 'class') || '-' || (r ->> 'section')) = any(v_missing) then v_missing := v_missing || ((r ->> 'class') || '-' || (r ->> 'section')); end if;
        continue;
      end if;
      v_full := coalesce(nullif(r ->> 'full', '')::int, 100); v_pass := coalesce(nullif(r ->> 'pass', '')::int, 33);
      v_group := nullif(r ->> 'group', '');
      if v_group is not null and (v_group not in ('science', 'commerce', 'arts') or not public.section_takes_groups(v_section)) then v_group := null; end if;
      if char_length(btrim(coalesce(r ->> 'subject', ''))) not between 1 and 60 or v_full not between 1 and 200 or v_pass not between 0 and v_full then
        v_bad := v_bad + 1; continue;
      end if;
      insert into public.school_exam_papers (school_id, exam_id, section_id, subject, full_marks, pass_marks, on_date, starts_at, room, group_code)
      values (v_school, p_exam, v_section, btrim(r ->> 'subject'), v_full, v_pass, nullif(r ->> 'date', '')::date,
              nullif(r ->> 'time', '')::time, left(nullif(btrim(coalesce(r ->> 'room', '')), ''), 20), v_group)
      on conflict (exam_id, section_id, subject, (coalesce(group_code, ''))) do update
        set full_marks = excluded.full_marks, pass_marks = excluded.pass_marks, on_date = excluded.on_date,
            starts_at = excluded.starts_at, room = excluded.room;
      n := n + 1;
    exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or numeric_value_out_of_range then
      v_bad := v_bad + 1;
    end;
  end loop;
  return jsonb_build_object('added', n, 'bad', v_bad, 'missing_sections', to_jsonb(v_missing));
end $$;

-- ------------------------------------------------------- marks from Excel ----
-- p_rows: [{roll, subject, marks, absent}] for one exam and section. The subject
-- column names the paper; in a mixed section the student's own group's paper is used.
create or replace function public.import_exam_marks(p_exam uuid, p_section uuid, p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); r jsonb; v_roster uuid; v_paper public.school_exam_papers; v numeric;
        n int := 0; v_range int := 0; v_subjects text[] := '{}'; v_rolls int[] := '{}';
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school)
     or not exists (select 1 from public.school_exams where id = p_exam and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 5000 then
    raise exception 'too many' using errcode = '22023', hint = 'school.import.tooMany';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    select id into v_roster from public.school_roster where section_id = p_section and roll = (r ->> 'roll')::int;
    if v_roster is null then
      if not (r ->> 'roll')::int = any(v_rolls) then v_rolls := v_rolls || (r ->> 'roll')::int; end if;
      continue;
    end if;
    select p.* into v_paper from public.school_exam_papers p
     where p.exam_id = p_exam and p.section_id = p_section and lower(btrim(p.subject)) = lower(btrim(r ->> 'subject'))
       and public.group_fits(p.group_code, public.student_group(v_roster))
     order by (p.group_code is null) limit 1;
    if v_paper.id is null then
      if not exists (select 1 from public.school_exam_papers p where p.exam_id = p_exam and p.section_id = p_section
                       and lower(btrim(p.subject)) = lower(btrim(r ->> 'subject')))
         and not (r ->> 'subject') = any(v_subjects) then
        v_subjects := v_subjects || (r ->> 'subject');
      end if;
      continue;
    end if;
    v := nullif(r ->> 'marks', '')::numeric;
    if v is not null and (v < 0 or v > v_paper.full_marks) then v_range := v_range + 1; continue; end if;
    insert into public.school_exam_marks (paper_id, roster_id, marks, absent, given_by)
    values (v_paper.id, v_roster, v, coalesce((r ->> 'absent')::boolean, false), auth.uid())
    on conflict (paper_id, roster_id) do update set marks = excluded.marks, absent = excluded.absent, given_by = auth.uid(), given_at = now();
    n := n + 1;
  end loop;
  return jsonb_build_object('saved', n, 'out_of_range', v_range, 'unknown_subjects', to_jsonb(v_subjects), 'unknown_rolls', to_jsonb(v_rolls));
end $$;

-- ---------------------------------------------------------------- grants ----
revoke all on function public.norm_person_name(text) from public, anon;
grant execute on function public.norm_person_name(text) to authenticated, service_role;
do $$
declare f text;
begin
  foreach f in array array[
    'public.save_roster_row(uuid, uuid, integer, text, text, text[])', 'public.import_school_routine(jsonb)',
    'public.import_school_calendar(jsonb)', 'public.import_exam_papers(uuid, jsonb)', 'public.import_exam_marks(uuid, uuid, jsonb)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
