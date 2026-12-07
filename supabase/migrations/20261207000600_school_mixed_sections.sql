-- =============================================================================
-- School LMS: mixed sections in classes 9 and 10 (Rakib, 7 Dec).
--
-- A real school keeps one section ("বালক", "বালিকা", "ক") with science, business
-- and humanities students together. Bangla, English and maths are taught to the
-- whole section; for group subjects the students split up, each group with its
-- own teacher and room, at the same time.
--
--  * A class 9-12 section with no group of its own is a mixed section
--    ("মিশ্র (সব বিভাগ)"). Each student keeps their own group on the roster line.
--  * A routine period can be split by group: one line per group in the same cell.
--  * Homework on a group subject, and exam papers of a group, reach only that
--    group's students; their marks sheets list only them.
-- =============================================================================

alter table public.school_roster add column if not exists group_code text
  check (group_code is null or group_code in ('science', 'commerce', 'arts'));
alter table public.school_routine add column if not exists group_code text
  check (group_code is null or group_code in ('science', 'commerce', 'arts'));
alter table public.school_exam_papers add column if not exists group_code text
  check (group_code is null or group_code in ('science', 'commerce', 'arts'));
alter table public.homework add column if not exists group_code text
  check (group_code is null or group_code in ('science', 'commerce', 'arts'));

-- One whole-section line, or one line per group, in each cell of the routine.
alter table public.school_routine drop constraint if exists school_routine_section_id_weekday_period_id_key;
create unique index if not exists school_routine_cell_idx
  on public.school_routine (section_id, weekday, period_id, (coalesce(group_code, '')));

-- --------------------------------------------------------------- helpers ----
-- A student's group: the section's own group, else the roster line's, else the
-- group the student chose on Durshikkhon. Null when nobody has said.
create or replace function public.student_group(p_roster uuid, p_profile uuid default null)
returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(
    (select coalesce(c.group_code, r.group_code)
       from public.school_roster r join public.school_sections c on c.id = r.section_id where r.id = p_roster),
    (select p.group_code::text from public.profiles p
      where p.id = coalesce(p_profile, (select r.student_id from public.school_roster r where r.id = p_roster))))
$$;

-- Does something meant for p_group reach a student of p_student? A student whose
-- group nobody has given sees everything rather than nothing.
create or replace function public.group_fits(p_group text, p_student text)
returns boolean
language sql immutable set search_path = '' as $$
  select p_group is null or p_student is null or p_group = p_student
$$;

-- A group may be given to a line of a mixed section only (class 9-12, no group of its own).
create or replace function public.section_takes_groups(p_section uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.school_sections c where c.id = p_section and c.class_id >= 9 and c.group_code is null)
$$;

-- --------------------------------------------------------- roster groups ----
create or replace function public.set_roster_group(p_id uuid, p_group text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_group text := nullif(btrim(coalesce(p_group, '')), ''); v_section uuid;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  select section_id into v_section from public.school_roster where id = p_id and school_id = public.my_school_id();
  if v_section is null then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  if v_group is not null and (v_group not in ('science', 'commerce', 'arts') or not public.section_takes_groups(v_section)) then
    raise exception 'bad group' using errcode = '22023', hint = 'school.error.group';
  end if;
  update public.school_roster set group_code = v_group, updated_at = now() where id = p_id;
end $$;

create or replace function public.school_roster_list(p_section uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_admin boolean := public.is_school_admin(); v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'section_id', c.id, 'class_id', c.class_id, 'section', c.name, 'roll', r.roll, 'name', r.name,
           'school_code', r.school_code,
           -- guardian numbers are for SMS: only the school admin sees them
           'phones', case when v_admin then to_jsonb(r.guardian_phones) else '[]'::jsonb end,
           'student_id', r.student_id, 'student_name', p.full_name, 'student_code', p.student_code,
           'mixed', c.class_id >= 9 and c.group_code is null,
           'group_code', coalesce(c.group_code, r.group_code, p.group_code::text)
         ) order by c.class_id, c.sort, c.name, r.roll), '[]'::jsonb) into v
    from public.school_roster r
    join public.school_sections c on c.id = r.section_id
    join public.school_years y on y.id = c.year_id and y.is_current
    left join public.profiles p on p.id = r.student_id
   where r.school_id = v_school and (p_section is null or c.id = p_section);
  return v;
end $$;

-- ---------------------------------------------------- roster from Excel ----
-- As before, and each line keeps its own group. A section that receives students
-- of two different groups becomes a mixed section.
create or replace function public.import_school_roster(p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; v_yname text; v_prefix text;
        r jsonb; i int := 0; v_class int; v_sec text; v_roll int; v_name text; v_code text; v_group text; v_sgroup text;
        v_phones text[]; v_section uuid; v_existing public.school_roster;
        n_add int := 0; n_upd int := 0; n_sec int := 0; v_errors jsonb := '[]'::jsonb;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  select id, name into v_year, v_yname from public.school_years where school_id = v_school and is_current;
  if v_year is null then raise exception 'no year' using errcode = 'P0002', hint = 'school.error.noYear'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 3000 then
    raise exception 'too many rows' using errcode = '22023', hint = 'school.error.rosterSize';
  end if;
  select coalesce(code, 'SCH') into v_prefix from public.schools where id = v_school;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      v_class := (r ->> 'class')::int;
      v_sec   := btrim(coalesce(r ->> 'section', ''));
      v_roll  := (r ->> 'roll')::int;
      v_name  := btrim(coalesce(r ->> 'name', ''));
      v_group := nullif(btrim(coalesce(r ->> 'group', '')), '');
      v_phones := array(select distinct x from jsonb_array_elements_text(coalesce(r -> 'phones', '[]'::jsonb)) x where x <> '');
      if v_class is null or v_class not between 6 and 12 then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.class'); continue; end if;
      if char_length(v_sec) not between 1 and 20 then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.section'); continue; end if;
      if v_roll is null or v_roll not between 1 and 999 then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.roll'); continue; end if;
      if char_length(v_name) not between 1 and 120 then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.name'); continue; end if;
      if cardinality(v_phones) > 3 or exists (select 1 from unnest(v_phones) x where x !~ '^8801[3-9][0-9]{8}$') then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.phone'); continue; end if;
      if v_group is not null and (v_class < 9 or v_group not in ('science', 'commerce', 'arts')) then v_group := null; end if;

      v_section := null; v_sgroup := null;
      select id, group_code into v_section, v_sgroup from public.school_sections where year_id = v_year and class_id = v_class and lower(name) = lower(v_sec);
      if v_section is null then
        insert into public.school_sections (school_id, year_id, class_id, name, group_code)
        values (v_school, v_year, v_class, v_sec, v_group) returning id into v_section;
        n_sec := n_sec + 1;
      elsif v_group is not null and v_sgroup is not null and v_sgroup <> v_group then
        -- students of two groups in one section: it is a mixed section; the
        -- students already there keep the group the section had
        update public.school_roster set group_code = coalesce(group_code, v_sgroup) where section_id = v_section;
        update public.school_sections set group_code = null where id = v_section;
      end if;

      v_code := public.norm_school_code(r ->> 'code');
      if v_code = '' then
        v_code := v_prefix || '-' || right(regexp_replace(v_yname, '\D', '', 'g'), 2) || '-'
                  || lpad(v_class::text, 2, '0') || v_sec || '-' || v_roll::text;
        v_code := public.norm_school_code(v_code);
      end if;
      if char_length(v_code) not between 3 and 40 then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.code'); continue; end if;

      select * into v_existing from public.school_roster where section_id = v_section and roll = v_roll;
      if exists (select 1 from public.school_roster where school_id = v_school and school_code = v_code
                   and id is distinct from v_existing.id) then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.codeTaken'); continue; end if;
      if v_existing.id is null then
        insert into public.school_roster (school_id, section_id, roll, name, school_code, guardian_phones, group_code)
        values (v_school, v_section, v_roll, v_name, v_code, v_phones, v_group);
        n_add := n_add + 1;
      else
        update public.school_roster set name = v_name, school_code = v_code, guardian_phones = v_phones,
               group_code = coalesce(v_group, group_code), updated_at = now()
         where id = v_existing.id;
        n_upd := n_upd + 1;
      end if;
    exception when invalid_text_representation or numeric_value_out_of_range then
      v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.number');
    end;
  end loop;
  return jsonb_build_object('added', n_add, 'updated', n_upd, 'sections_added', n_sec, 'errors', v_errors);
end $$;

-- ---------------------------------------------------------------- routine ----
drop function if exists public.save_routine_cell(uuid, smallint, uuid, text, uuid, text);

-- One line of a cell. p_group null = the whole section (and the group lines of
-- that cell go); a group = that group's line of a split period (and the
-- whole-section line goes). Empty subject clears that line.
create or replace function public.save_routine_cell(p_section uuid, p_weekday smallint, p_period uuid, p_subject text,
  p_teacher uuid default null, p_room text default null, p_group text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_id uuid; v_subject text := nullif(btrim(coalesce(p_subject, '')), '');
        v_group text := nullif(btrim(coalesce(p_group, '')), '');
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  if p_weekday is null or p_weekday < 0 or p_weekday > 6 or p_weekday = 5 then
    raise exception 'bad day' using errcode = '22023', hint = 'school.error.weekday';
  end if;
  if not exists (select 1 from public.school_periods where id = p_period and school_id = v_school) then
    raise exception 'bad period' using errcode = '22023', hint = 'school.error.period';
  end if;
  if v_group is not null and (v_group not in ('science', 'commerce', 'arts') or not public.section_takes_groups(p_section)) then
    raise exception 'bad group' using errcode = '22023', hint = 'school.error.group';
  end if;
  if p_teacher is not null and not exists (select 1 from public.profiles where id = p_teacher and school_id = v_school
                                             and role::text in ('school_teacher', 'school_admin')) then
    raise exception 'not our teacher' using errcode = '22023', hint = 'school.error.teacher';
  end if;
  if v_subject is null then
    delete from public.school_routine where section_id = p_section and weekday = p_weekday and period_id = p_period
       and group_code is not distinct from v_group;
    return jsonb_build_object('cleared', true);
  end if;
  -- a cell is either the whole section or split by group, never both
  delete from public.school_routine where section_id = p_section and weekday = p_weekday and period_id = p_period
     and case when v_group is null then group_code is not null else group_code is null end;
  insert into public.school_routine (school_id, section_id, weekday, period_id, subject, teacher_id, room, group_code)
  values (v_school, p_section, p_weekday, p_period, v_subject, p_teacher, nullif(btrim(coalesce(p_room, '')), ''), v_group)
  on conflict (section_id, weekday, period_id, (coalesce(group_code, ''))) do update
    set subject = excluded.subject, teacher_id = excluded.teacher_id, room = excluded.room, updated_at = now()
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'clash', p_teacher is not null and public.routine_clash(p_teacher, p_weekday, p_period, v_id));
end $$;

-- Dragging one cell onto another swaps the two, with all their group lines.
create or replace function public.swap_routine_cells(p_section uuid, p_from_day smallint, p_from_period uuid, p_to_day smallint, p_to_period uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); n int;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  if p_from_day = 5 or p_to_day = 5 or p_from_day not between 0 and 6 or p_to_day not between 0 and 6 then
    raise exception 'bad day' using errcode = '22023', hint = 'school.error.weekday';
  end if;
  if p_from_day = p_to_day and p_from_period = p_to_period then return jsonb_build_object('swapped', false); end if;
  create temp table if not exists routine_swap (like public.school_routine) on commit drop;
  delete from routine_swap;
  insert into routine_swap
  select * from public.school_routine
   where section_id = p_section and ((weekday = p_from_day and period_id = p_from_period) or (weekday = p_to_day and period_id = p_to_period));
  get diagnostics n = row_count;
  if n = 0 then return jsonb_build_object('swapped', false); end if;
  delete from public.school_routine where id in (select id from routine_swap);
  insert into public.school_routine (school_id, section_id, weekday, period_id, subject, teacher_id, room, group_code)
  select v_school, p_section,
         case when weekday = p_from_day and period_id = p_from_period then p_to_day else p_from_day end,
         case when weekday = p_from_day and period_id = p_from_period then p_to_period else p_from_period end,
         subject, teacher_id, room, group_code
    from routine_swap;
  return jsonb_build_object('swapped', true);
end $$;

create or replace function public.school_routine_week(p_section uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  select jsonb_build_object(
    'section', (select jsonb_build_object('id', c.id, 'class_id', c.class_id, 'name', c.name, 'class_teacher_id', c.class_teacher_id,
                         'group_code', c.group_code, 'mixed', c.class_id >= 9 and c.group_code is null)
                  from public.school_sections c where c.id = p_section),
    'periods', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'number', p.number, 'starts_at', p.starts_at,
                         'ends_at', p.ends_at, 'is_break', p.is_break, 'name', p.name) order by p.number), '[]'::jsonb)
                  from public.school_periods p where p.year_id = v_year),
    'cells', (select coalesce(jsonb_agg(jsonb_build_object(
                       'id', r.id, 'weekday', r.weekday, 'period_id', r.period_id, 'subject', r.subject,
                       'teacher_id', r.teacher_id, 'teacher', t.full_name, 'room', r.room, 'group_code', r.group_code,
                       'clash', r.teacher_id is not null and public.routine_clash(r.teacher_id, r.weekday, r.period_id, r.id))
                     order by array_position(array['science', 'commerce', 'arts'], r.group_code)), '[]'::jsonb)
                 from public.school_routine r left join public.profiles t on t.id = r.teacher_id
                where r.section_id = p_section),
    'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name) order by p.full_name), '[]'::jsonb)
                   from public.profiles p where p.school_id = v_school and p.role::text in ('school_teacher', 'school_admin') and p.is_active),
    'sections', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'class_id', c.class_id, 'name', c.name)
                           order by c.class_id, c.sort, c.name), '[]'::jsonb)
                   from public.school_sections c where c.year_id = v_year)
  ) into v;
  return v;
end $$;

create or replace function public.school_day_routine(p_date date default null, p_section uuid default null, p_mine boolean default false)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_day date := coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date);
        v_weekday smallint := extract(dow from v_day)::smallint; v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select jsonb_build_object(
    'date', v_day, 'weekday', v_weekday, 'holiday', public.school_is_holiday(v_school, v_day),
    'rows', (select coalesce(jsonb_agg(x.j order by x.number, x.class_id, x.section, x.g), '[]'::jsonb) from (
      select p.number, c.class_id, c.name as section, array_position(array['science', 'commerce', 'arts'], r.group_code) as g, jsonb_build_object(
        'id', r.id, 'section_id', c.id, 'class_id', c.class_id, 'section', c.name, 'group_code', r.group_code,
        'period', p.number, 'starts_at', p.starts_at, 'ends_at', p.ends_at,
        'subject', r.subject, 'room', r.room,
        'teacher_id', coalesce(s.teacher_id, r.teacher_id), 'teacher', coalesce(st.full_name, t.full_name),
        'original_teacher', case when s.id is not null then t.full_name end,
        'substitute', s.id is not null and not s.cancelled, 'cancelled', coalesce(s.cancelled, false), 'note', s.note,
        'clash', coalesce(s.teacher_id, r.teacher_id) is not null
                 and public.routine_clash(coalesce(s.teacher_id, r.teacher_id), r.weekday, r.period_id, r.id, v_day)
      ) as j
        from public.school_routine r
        join public.school_sections c on c.id = r.section_id
        join public.school_years y on y.id = c.year_id and y.is_current
        join public.school_periods p on p.id = r.period_id
        left join public.routine_substitutes s on s.routine_id = r.id and s.on_date = v_day
        left join public.profiles t on t.id = r.teacher_id
        left join public.profiles st on st.id = s.teacher_id
       where r.school_id = v_school and r.weekday = v_weekday
         and (p_section is null or c.id = p_section)
         and (not p_mine or coalesce(s.teacher_id, r.teacher_id) = auth.uid())
    ) x)
  ) into v;
  return v;
end $$;

-- A split period is still one period of the day.
create or replace function public.school_routine_month(p_section uuid, p_month date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_first date := date_trunc('month', coalesce(p_month, (now() at time zone 'Asia/Dhaka')::date))::date; v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select jsonb_build_object('first', v_first, 'days', coalesce(jsonb_agg(jsonb_build_object(
           'date', d.day, 'weekday', extract(dow from d.day)::smallint,
           'holiday', public.school_is_holiday(v_school, d.day),
           'periods', (select count(distinct r.period_id) from public.school_routine r
                        where r.section_id = p_section and r.weekday = extract(dow from d.day)::smallint),
           'changes', (select count(*) from public.routine_substitutes s join public.school_routine r on r.id = s.routine_id
                        where r.section_id = p_section and s.on_date = d.day)
         ) order by d.day), '[]'::jsonb)) into v
    from (select ts::date as day from generate_series(v_first, (v_first + interval '1 month - 1 day')::date, interval '1 day') ts) d;
  return v;
end $$;

-- The student's routine: the whole-section periods and their own group's lines.
create or replace function public.my_school_routine()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; v_section uuid; v_group text; v jsonb;
begin
  select * into me from public.profiles where id = auth.uid() and is_active;
  if not found or me.role::text <> 'student' or me.school_id is null then return '{}'::jsonb; end if;
  select r.section_id into v_section from public.school_roster r where r.id = me.roster_id;
  v_group := public.student_group(me.roster_id, me.id);
  select jsonb_build_object(
    'section', (select jsonb_build_object('class_id', c.class_id, 'name', c.name, 'group_code', v_group) from public.school_sections c where c.id = v_section),
    'periods', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'number', p.number, 'starts_at', p.starts_at, 'ends_at', p.ends_at,
                         'is_break', p.is_break, 'name', p.name) order by p.number), '[]'::jsonb)
                  from public.school_periods p join public.school_years y on y.id = p.year_id and y.is_current
                 where p.school_id = me.school_id),
    'cells', (select coalesce(jsonb_agg(jsonb_build_object('weekday', r.weekday, 'period_id', r.period_id,
                       'subject', r.subject, 'teacher', t.full_name, 'room', r.room, 'group_code', r.group_code)
                       order by array_position(array['science', 'commerce', 'arts'], r.group_code)), '[]'::jsonb)
                from public.school_routine r left join public.profiles t on t.id = r.teacher_id
               where r.section_id = v_section and public.group_fits(r.group_code, v_group)),
    'attendance', (select coalesce(jsonb_agg(jsonb_build_object('date', a.on_date, 'status', a.status) order by a.on_date desc), '[]'::jsonb)
                     from public.school_attendance a
                    where a.roster_id = me.roster_id and a.on_date >= (now() at time zone 'Asia/Dhaka')::date - 30),
    'holidays', (select coalesce(jsonb_agg(jsonb_build_object('starts_on', k.starts_on, 'ends_on', k.ends_on, 'title', k.title) order by k.starts_on), '[]'::jsonb)
                   from public.school_calendar k join public.school_years y on y.id = k.year_id and y.is_current
                  where k.school_id = me.school_id and k.kind = 'holiday' and k.ends_on >= (now() at time zone 'Asia/Dhaka')::date)
  ) into v;
  return v;
end $$;

-- --------------------------------------------------------------- homework ----
-- Homework on a group subject (physics, accounting, history...) is for that group only.
create or replace function public.homework_group_from_subject()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.subject_id is not null then
    select s.group_code::text into new.group_code from public.subjects s where s.id = new.subject_id;
  end if;
  return new;
end $$;
drop trigger if exists homework_group on public.homework;
create trigger homework_group before insert or update of subject_id on public.homework
  for each row execute function public.homework_group_from_subject();
update public.homework h set group_code = s.group_code::text from public.subjects s where s.id = h.subject_id and h.group_code is null;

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
     and public.group_fits(h.group_code, public.student_group(p.roster_id, p.id))
$$;

create or replace function public.homework_view(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare h public.homework := public.my_homework_row(p_id); v jsonb;
begin
  select jsonb_build_object(
    'homework', jsonb_build_object('id', h.id, 'class_id', h.class_id, 'subject', h.subject, 'title', h.title,
                  'instructions', h.instructions, 'total_marks', h.total_marks, 'due_at', h.due_at, 'group_code', h.group_code,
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
                   and p.enrolled_at is not null and p.is_active
                   and (x.id is not null or public.group_fits(h.group_code, public.student_group(p.roster_id, p.id)))), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- ------------------------------------------------------------------ exams ----
alter table public.school_exam_papers drop constraint if exists school_exam_papers_exam_id_section_id_subject_key;
create unique index if not exists school_exam_papers_key
  on public.school_exam_papers (exam_id, section_id, subject, (coalesce(group_code, '')));

drop function if exists public.save_exam_paper(uuid, uuid, uuid, text, smallint, smallint, date, time, text);
create or replace function public.save_exam_paper(p_id uuid, p_exam uuid, p_section uuid, p_subject text,
  p_full smallint default 100, p_pass smallint default 33, p_date date default null, p_time time default null, p_room text default null,
  p_group text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_id uuid; v_subject text := btrim(coalesce(p_subject, ''));
        v_group text := nullif(btrim(coalesce(p_group, '')), '');
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if char_length(v_subject) < 1 or char_length(v_subject) > 60 then
    raise exception 'bad subject' using errcode = '22023', hint = 'school.error.subject';
  end if;
  if coalesce(p_full, 100) < 1 or coalesce(p_pass, 33) > coalesce(p_full, 100) then
    raise exception 'bad marks' using errcode = '22023', hint = 'school.error.fullMarks';
  end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school)
     or not exists (select 1 from public.school_exams where id = p_exam and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  if v_group is not null and (v_group not in ('science', 'commerce', 'arts') or not public.section_takes_groups(p_section)) then
    raise exception 'bad group' using errcode = '22023', hint = 'school.error.group';
  end if;
  if p_id is null then
    insert into public.school_exam_papers (school_id, exam_id, section_id, subject, full_marks, pass_marks, on_date, starts_at, room, group_code)
    values (v_school, p_exam, p_section, v_subject, coalesce(p_full, 100), coalesce(p_pass, 33), p_date, p_time,
            nullif(btrim(coalesce(p_room, '')), ''), v_group)
    on conflict (exam_id, section_id, subject, (coalesce(group_code, ''))) do update
      set full_marks = excluded.full_marks, pass_marks = excluded.pass_marks, on_date = excluded.on_date,
          starts_at = excluded.starts_at, room = excluded.room
    returning id into v_id;
  else
    update public.school_exam_papers set subject = v_subject, full_marks = coalesce(p_full, 100), pass_marks = coalesce(p_pass, 33),
           on_date = p_date, starts_at = p_time, room = nullif(btrim(coalesce(p_room, '')), ''), group_code = v_group
     where id = p_id and school_id = v_school returning id into v_id;
    if v_id is null then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.school_exam_papers_list(p_exam uuid, p_section uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id();
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'id', p.id, 'section_id', c.id, 'class_id', c.class_id, 'section', c.name, 'subject', p.subject, 'group_code', p.group_code,
            'full_marks', p.full_marks, 'pass_marks', p.pass_marks, 'on_date', p.on_date, 'starts_at', p.starts_at, 'room', p.room,
            'students', (select count(*) from public.school_roster r where r.section_id = c.id
                            and public.group_fits(p.group_code, public.student_group(r.id))),
            'marked', (select count(*) from public.school_exam_marks m where m.paper_id = p.id)
          ) order by p.on_date nulls last, p.starts_at nulls last, c.class_id, c.name, p.sort,
                     array_position(array['science', 'commerce', 'arts'], p.group_code)), '[]'::jsonb)
            from public.school_exam_papers p join public.school_sections c on c.id = p.section_id
           where p.exam_id = p_exam and p.school_id = v_school and (p_section is null or c.id = p_section));
end $$;

create or replace function public.exam_paper_marks(p_paper uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); p public.school_exam_papers;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into p from public.school_exam_papers where id = p_paper and school_id = v_school;
  if p.id is null then raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  return jsonb_build_object(
    'paper', jsonb_build_object('id', p.id, 'subject', p.subject, 'full_marks', p.full_marks, 'pass_marks', p.pass_marks,
               'group_code', p.group_code,
               'section', (select jsonb_build_object('id', c.id, 'class_id', c.class_id, 'name', c.name) from public.school_sections c where c.id = p.section_id),
               'exam', (select e.name from public.school_exams e where e.id = p.exam_id)),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('roster_id', r.id, 'roll', r.roll, 'name', r.name,
                   'marks', m.marks, 'absent', coalesce(m.absent, false)) order by r.roll), '[]'::jsonb)
                   from public.school_roster r left join public.school_exam_marks m on m.roster_id = r.id and m.paper_id = p.id
                  where r.section_id = p.section_id and public.group_fits(p.group_code, public.student_group(r.id))));
end $$;

-- p_marks: [{roster_id, marks, absent}]; lines of other groups are skipped.
create or replace function public.save_exam_marks(p_paper uuid, p_marks jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); p public.school_exam_papers; m jsonb; v numeric; n int := 0;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into p from public.school_exam_papers where id = p_paper and school_id = v_school;
  if p.id is null then raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  for m in select * from jsonb_array_elements(coalesce(p_marks, '[]'::jsonb)) loop
    if not exists (select 1 from public.school_roster r where r.id = (m ->> 'roster_id')::uuid and r.section_id = p.section_id
                     and public.group_fits(p.group_code, public.student_group(r.id))) then
      continue;
    end if;
    v := nullif(m ->> 'marks', '')::numeric;
    if v is not null and (v < 0 or v > p.full_marks) then
      raise exception 'marks out of range' using errcode = '22023', hint = 'school.error.markRange';
    end if;
    insert into public.school_exam_marks (paper_id, roster_id, marks, absent, given_by)
    values (p.id, (m ->> 'roster_id')::uuid, v, coalesce((m ->> 'absent')::boolean, false), auth.uid())
    on conflict (paper_id, roster_id) do update set marks = excluded.marks, absent = excluded.absent, given_by = auth.uid(), given_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- The result sheet: each student counts the whole-section papers and their own group's.
create or replace function public.school_exam_result(p_exam uuid, p_section uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  with papers as (
    select * from public.school_exam_papers where exam_id = p_exam and section_id = p_section
  ), students as (
    select r.id, r.roll, r.name, public.student_group(r.id) as g from public.school_roster r where r.section_id = p_section
  ), sheet as (
    select r.id as roster_id, r.roll, r.name, r.g,
           sum(coalesce(m.marks, 0)) as got,
           sum(p.full_marks) as out_of,
           bool_or(coalesce(m.marks, 0) < p.pass_marks or coalesce(m.absent, false)) as failed,
           count(m.id) as marked,
           jsonb_agg(jsonb_build_object('subject', p.subject, 'marks', m.marks, 'full', p.full_marks,
             'absent', coalesce(m.absent, false), 'group_code', p.group_code,
             'pass', coalesce(m.marks, 0) >= p.pass_marks and not coalesce(m.absent, false),
             'grade', public.grade_of(v_school, case when coalesce(m.absent, false) then 0 else round(100 * coalesce(m.marks, 0) / p.full_marks, 2) end))
             order by p.sort, p.subject) as subjects
      from students r
      join papers p on public.group_fits(p.group_code, r.g)
      left join public.school_exam_marks m on m.paper_id = p.id and m.roster_id = r.id
     group by r.id, r.roll, r.name, r.g
  ), placed as (
    -- a failed subject means no GPA, the usual rule here, and the failed go last
    select s.*,
           case when s.out_of > 0 then round(100 * s.got / s.out_of, 2) end as percent,
           case when s.failed then 0 else (select round(avg((public.grade_of(v_school,
               case when (e ->> 'absent')::boolean then 0 else round(100 * coalesce((e ->> 'marks')::numeric, 0) / (e ->> 'full')::numeric, 2) end)
               ->> 'point')::numeric), 2) from jsonb_array_elements(s.subjects) e) end as gpa,
           case when s.failed then 'F' else (public.grade_of(v_school,
               case when s.out_of > 0 then round(100 * s.got / s.out_of, 2) else 0 end) ->> 'letter') end as letter,
           rank() over (order by case when s.failed then 1 else 0 end, s.got desc) as place
      from sheet s
  )
  select jsonb_build_object(
    'exam', (select jsonb_build_object('id', e.id, 'name', e.name, 'published', e.published) from public.school_exams e where e.id = p_exam),
    'section', (select jsonb_build_object('id', c.id, 'class_id', c.class_id, 'name', c.name) from public.school_sections c where c.id = p_section),
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'roster_id', x.roster_id, 'roll', x.roll, 'name', x.name, 'subjects', x.subjects, 'group_code', x.g,
      'got', x.got, 'full', x.out_of, 'marked', x.marked, 'percent', x.percent,
      'failed', x.failed, 'gpa', x.gpa, 'grade', x.letter, 'place', x.place
    ) order by x.place, x.roll), '[]'::jsonb)
  ) into v from placed x;
  return v;
end $$;

create or replace function public.my_exam_results()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; v_section uuid; v_group text;
begin
  select * into me from public.profiles where id = auth.uid() and is_active;
  if not found or me.role::text <> 'student' or me.roster_id is null then return '[]'::jsonb; end if;
  select section_id into v_section from public.school_roster where id = me.roster_id;
  v_group := public.student_group(me.roster_id, me.id);
  return (select coalesce(jsonb_agg(x.j order by x.starts_on desc), '[]'::jsonb) from (
    select e.starts_on, jsonb_build_object(
      'exam', e.name, 'starts_on', e.starts_on,
      'subjects', (select coalesce(jsonb_agg(jsonb_build_object('subject', p.subject, 'marks', m.marks, 'full', p.full_marks,
                      'absent', coalesce(m.absent, false), 'pass', coalesce(m.marks, 0) >= p.pass_marks and not coalesce(m.absent, false),
                      'grade', public.grade_of(me.school_id, case when coalesce(m.absent, false) then 0 else round(100 * coalesce(m.marks, 0) / p.full_marks, 2) end))
                      order by p.sort, p.subject), '[]'::jsonb)
                     from public.school_exam_papers p
                     left join public.school_exam_marks m on m.paper_id = p.id and m.roster_id = me.roster_id
                    where p.exam_id = e.id and p.section_id = v_section and public.group_fits(p.group_code, v_group)),
      'routine', (select coalesce(jsonb_agg(jsonb_build_object('subject', p.subject, 'on_date', p.on_date, 'starts_at', p.starts_at, 'room', p.room)
                      order by p.on_date nulls last, p.starts_at nulls last), '[]'::jsonb)
                     from public.school_exam_papers p where p.exam_id = e.id and p.section_id = v_section and p.on_date is not null
                      and public.group_fits(p.group_code, v_group))
    ) as j
      from public.school_exams e
     where e.school_id = me.school_id and e.published
       and exists (select 1 from public.school_exam_papers p where p.exam_id = e.id and p.section_id = v_section)
  ) x);
end $$;

create or replace function public.my_exam_routine()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; v_section uuid; v_group text;
begin
  select * into me from public.profiles where id = auth.uid() and is_active;
  if not found or me.role::text <> 'student' or me.roster_id is null then return '[]'::jsonb; end if;
  select section_id into v_section from public.school_roster where id = me.roster_id;
  v_group := public.student_group(me.roster_id, me.id);
  return (select coalesce(jsonb_agg(jsonb_build_object('exam', e.name, 'subject', p.subject, 'on_date', p.on_date,
            'starts_at', p.starts_at, 'room', p.room, 'full_marks', p.full_marks)
            order by p.on_date, p.starts_at), '[]'::jsonb)
            from public.school_exam_papers p join public.school_exams e on e.id = p.exam_id
           where p.section_id = v_section and p.on_date >= (now() at time zone 'Asia/Dhaka')::date
             and public.group_fits(p.group_code, v_group));
end $$;

-- ---------------------------------------------------------------- grants ----
revoke all on function public.student_group(uuid, uuid) from public, anon;
grant execute on function public.student_group(uuid, uuid) to authenticated, service_role;
revoke all on function public.group_fits(text, text) from public, anon;
grant execute on function public.group_fits(text, text) to authenticated, service_role;
revoke all on function public.section_takes_groups(uuid) from public, anon;
grant execute on function public.section_takes_groups(uuid) to authenticated, service_role;
revoke all on function public.homework_group_from_subject() from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array[
    'public.set_roster_group(uuid, text)', 'public.school_roster_list(uuid)', 'public.import_school_roster(jsonb)',
    'public.save_routine_cell(uuid, smallint, uuid, text, uuid, text, text)',
    'public.swap_routine_cells(uuid, smallint, uuid, smallint, uuid)', 'public.school_routine_week(uuid)',
    'public.school_day_routine(date, uuid, boolean)', 'public.school_routine_month(uuid, date)', 'public.my_school_routine()',
    'public.my_homework()', 'public.homework_view(uuid)',
    'public.save_exam_paper(uuid, uuid, uuid, text, smallint, smallint, date, time, text, text)',
    'public.school_exam_papers_list(uuid, uuid)', 'public.exam_paper_marks(uuid)', 'public.save_exam_marks(uuid, jsonb)',
    'public.school_exam_result(uuid, uuid)', 'public.my_exam_results()', 'public.my_exam_routine()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
