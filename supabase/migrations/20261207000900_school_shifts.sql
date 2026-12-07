-- =============================================================================
-- School LMS: two shifts (প্রভাতি / দিবা) with their own period times.
--
--  * every section may belong to a shift: 'morning' (প্রভাতি) or 'day' (দিবা);
--  * the period times may be kept per shift; a section uses its shift's periods
--    when the school has made them, otherwise the shared ones (a one-shift
--    school changes nothing);
--  * when a section moves to another set of periods, its routine moves with it
--    period by period (1st class period stays the 1st, and so on);
--  * the student list from Excel may carry a "শিফট" column that sets it.
-- =============================================================================

alter table public.school_sections add column if not exists shift text check (shift is null or shift in ('morning', 'day'));
alter table public.school_periods add column if not exists shift text check (shift is null or shift in ('morning', 'day'));
alter table public.school_periods drop constraint if exists school_periods_year_id_number_key;
create unique index if not exists school_periods_year_shift_number on public.school_periods (year_id, (coalesce(shift, '')), number);

-- The set of periods a section uses: its shift's when they exist, else the shared one (null).
create or replace function public.section_period_shift(p_section uuid)
returns text
language sql stable security definer set search_path = '' as $$
  select case when c.shift is not null and exists (select 1 from public.school_periods p where p.year_id = c.year_id and p.shift = c.shift)
              then c.shift end
    from public.school_sections c where c.id = p_section
$$;

-- Moves a section's routine from one set of periods to another by number
-- (class periods only, breaks not counted). Lines with no matching period go.
create or replace function public.move_section_periods(p_section uuid, p_from text, p_to text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_year uuid;
begin
  if p_from is not distinct from p_to then return; end if;
  select year_id into v_year from public.school_sections where id = p_section;
  with a as (select id, row_number() over (order by number) k from public.school_periods
              where year_id = v_year and shift is not distinct from p_from and not is_break),
       b as (select id, row_number() over (order by number) k from public.school_periods
              where year_id = v_year and shift is not distinct from p_to and not is_break),
       m as (select a.id as old_id, b.id as new_id from a left join b using (k))
  delete from public.school_routine r using m where r.section_id = p_section and r.period_id = m.old_id and m.new_id is null;
  update public.school_routine r set period_id = m.new_id, updated_at = now()
    from (select a.id as old_id, b.id as new_id
            from (select id, row_number() over (order by number) k from public.school_periods
                   where year_id = v_year and shift is not distinct from p_from and not is_break) a
            join (select id, row_number() over (order by number) k from public.school_periods
                   where year_id = v_year and shift is not distinct from p_to and not is_break) b using (k)) m
   where r.section_id = p_section and r.period_id = m.old_id;
end $$;
revoke all on function public.move_section_periods(uuid, text, text) from public, anon, authenticated;

-- Sets one section's shift (null = none) and moves its routine if its periods change.
create or replace function public.set_section_shift(p_section uuid, p_shift text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_before text; v_shift text := nullif(p_shift, '');
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if v_shift is not null and v_shift not in ('morning', 'day') then
    raise exception 'bad shift' using errcode = '22023', hint = 'school.error.shift';
  end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = public.my_school_id()) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  v_before := public.section_period_shift(p_section);
  update public.school_sections set shift = v_shift where id = p_section;
  perform public.move_section_periods(p_section, v_before, public.section_period_shift(p_section));
end $$;

-- From the student Excel: [{class, section, shift}]; sections not found are skipped.
create or replace function public.set_section_shifts(p_rows jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_year uuid; r jsonb; v_section uuid; v_old text; n int := 0;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  v_year := public.school_current_year(public.my_school_id());
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'too many' using errcode = '22023', hint = 'school.import.tooMany';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    continue when coalesce(r ->> 'shift', '') not in ('morning', 'day');
    v_section := null;
    select id, shift into v_section, v_old from public.school_sections
     where year_id = v_year and class_id = (r ->> 'class')::int and lower(name) = lower(btrim(r ->> 'section'));
    continue when v_section is null or v_old is not distinct from (r ->> 'shift');
    perform public.set_section_shift(v_section, r ->> 'shift');
    n := n + 1;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------ the periods ----
drop function if exists public.save_school_periods(jsonb);
drop function if exists public.seed_school_periods();

-- p_rows: [{number, starts_at, ends_at, is_break, name}] — replaces the whole day plan
-- of one shift (null = the shared plan). The first time a shift gets its own
-- periods, the routine of that shift's sections moves onto them.
create or replace function public.save_school_periods(p_rows jsonb, p_shift text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; r jsonb; n int := 0; v_new boolean; c record;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if p_shift is not null and p_shift not in ('morning', 'day') then
    raise exception 'bad shift' using errcode = '22023', hint = 'school.error.shift';
  end if;
  v_year := public.school_current_year(v_school);
  if v_year is null then raise exception 'no year' using errcode = 'P0002', hint = 'school.error.noYear'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 12 then
    raise exception 'bad periods' using errcode = '22023', hint = 'school.error.periods';
  end if;
  v_new := p_shift is not null and not exists (select 1 from public.school_periods where year_id = v_year and shift = p_shift);
  delete from public.school_periods p where p.year_id = v_year and p.shift is not distinct from p_shift
    and p.number not in (select (x ->> 'number')::smallint from jsonb_array_elements(p_rows) x);
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.school_periods (school_id, year_id, shift, number, starts_at, ends_at, is_break, name)
    values (v_school, v_year, p_shift, (r ->> 'number')::smallint, (r ->> 'starts_at')::time, (r ->> 'ends_at')::time,
            coalesce((r ->> 'is_break')::boolean, false), nullif(btrim(coalesce(r ->> 'name', '')), ''))
    on conflict (year_id, (coalesce(shift, '')), number) do update
      set starts_at = excluded.starts_at, ends_at = excluded.ends_at, is_break = excluded.is_break, name = excluded.name;
    n := n + 1;
  end loop;
  if v_new then
    for c in select id from public.school_sections where year_id = v_year and shift = p_shift loop
      perform public.move_section_periods(c.id, null, p_shift);
    end loop;
  end if;
  return n;
end $$;

-- Puts the usual periods in, so a new school has a routine grid at once:
-- shared = 8 periods of 45 minutes from 10:00; প্রভাতি from 7:30 and দিবা from
-- 12:15, 6 class periods of 40 minutes with the tiffin after the 3rd.
create or replace function public.seed_school_periods(p_shift text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v jsonb := '[]'::jsonb; i int; t time; len interval; brk interval; n int; tiffin int := 4;
begin
  if p_shift is null then t := time '10:00'; len := interval '45 minutes'; brk := len; n := 8;
  elsif p_shift = 'morning' then t := time '07:30'; len := interval '40 minutes'; brk := interval '20 minutes'; n := 7;
  else t := time '12:15'; len := interval '40 minutes'; brk := interval '30 minutes'; n := 7;
  end if;
  for i in 1..n loop
    v := v || jsonb_build_object('number', i, 'starts_at', to_char(t, 'HH24:MI'),
                                 'ends_at', to_char(t + case when i = tiffin then brk else len end, 'HH24:MI'),
                                 'is_break', i = tiffin, 'name', case when i = tiffin then 'টিফিন' end);
    t := t + case when i = tiffin then brk else len end;
  end loop;
  return public.save_school_periods(v, p_shift);
end $$;

-- ------------------------------------------- the functions that read periods ----
create or replace function public.school_setup()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  select jsonb_build_object(
    'code', (select code from public.schools where id = v_school),
    'year', (select jsonb_build_object('id', y.id, 'name', y.name, 'starts_on', y.starts_on, 'ends_on', y.ends_on)
               from public.school_years y where y.id = v_year),
    'years', (select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'name', y.name, 'current', y.is_current) order by y.starts_on desc), '[]'::jsonb)
                from public.school_years y where y.school_id = v_school),
    'sections', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', c.id, 'class_id', c.class_id, 'name', c.name, 'group_code', c.group_code, 'shift', c.shift,
                    'class_teacher_id', c.class_teacher_id, 'class_teacher', t.full_name,
                    'roster', (select count(*) from public.school_roster r where r.section_id = c.id),
                    'matched', (select count(*) from public.school_roster r where r.section_id = c.id and r.student_id is not null)
                  ) order by c.class_id, c.sort, c.name), '[]'::jsonb)
                   from public.school_sections c left join public.profiles t on t.id = c.class_teacher_id
                  where c.year_id = v_year),
    'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name) order by p.full_name), '[]'::jsonb)
                   from public.profiles p where p.school_id = v_school and p.role::text in ('school_teacher', 'school_admin') and p.is_active),
    'period_shifts', (select coalesce(jsonb_agg(distinct p.shift) filter (where p.shift is not null), '[]'::jsonb)
                        from public.school_periods p where p.year_id = v_year),
    'pending', (select count(*) from public.school_join_requests j where j.school_id = v_school and j.status = 'pending')
  ) into v;
  return v;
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
                         'group_code', c.group_code, 'mixed', c.class_id >= 9 and c.group_code is null,
                         'shift', c.shift, 'period_shift', public.section_period_shift(c.id))
                  from public.school_sections c where c.id = p_section),
    'periods', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'number', p.number, 'starts_at', p.starts_at,
                         'ends_at', p.ends_at, 'is_break', p.is_break, 'name', p.name) order by p.number), '[]'::jsonb)
                  from public.school_periods p
                 where p.year_id = v_year and p.shift is not distinct from public.section_period_shift(p_section)),
    'all_periods', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'shift', p.shift, 'number', p.number, 'starts_at', p.starts_at,
                         'ends_at', p.ends_at, 'is_break', p.is_break, 'name', p.name) order by p.shift nulls first, p.number), '[]'::jsonb)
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
    'sections', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'class_id', c.class_id, 'name', c.name, 'shift', c.shift)
                           order by c.class_id, c.sort, c.name), '[]'::jsonb)
                   from public.school_sections c where c.year_id = v_year)
  ) into v;
  return v;
end $$;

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
    'section', (select jsonb_build_object('class_id', c.class_id, 'name', c.name, 'group_code', v_group, 'shift', c.shift) from public.school_sections c where c.id = v_section),
    'periods', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'number', p.number, 'starts_at', p.starts_at, 'ends_at', p.ends_at,
                         'is_break', p.is_break, 'name', p.name) order by p.number), '[]'::jsonb)
                  from public.school_periods p join public.school_years y on y.id = p.year_id and y.is_current
                 where p.school_id = me.school_id and p.shift is not distinct from public.section_period_shift(v_section)),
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
       and p.shift is not distinct from public.section_period_shift(v_section)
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

-- Today's classes of the whole school: with two shifts, in order of the clock.
create or replace function public.school_day_routine(p_date date default null, p_section uuid default null, p_mine boolean default false)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_day date := coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date);
        v_weekday smallint := extract(dow from v_day)::smallint; v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select jsonb_build_object(
    'date', v_day, 'weekday', v_weekday, 'holiday', public.school_is_holiday(v_school, v_day),
    'rows', (select coalesce(jsonb_agg(x.j order by x.starts_at, x.number, x.class_id, x.section, x.g), '[]'::jsonb) from (
      select p.starts_at, p.number, c.class_id, c.name as section, array_position(array['science', 'commerce', 'arts'], r.group_code) as g, jsonb_build_object(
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

do $$
declare f text;
begin
  foreach f in array array[
    'public.section_period_shift(uuid)', 'public.set_section_shift(uuid, text)', 'public.set_section_shifts(jsonb)',
    'public.save_school_periods(jsonb, text)', 'public.seed_school_periods(text)', 'public.school_setup()',
    'public.school_routine_week(uuid)', 'public.school_day_routine(date, uuid, boolean)', 'public.my_school_routine()', 'public.import_school_routine(jsonb)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
