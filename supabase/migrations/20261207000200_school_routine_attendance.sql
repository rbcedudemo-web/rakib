-- =============================================================================
-- School LMS part 2: the class routine and daily attendance.
--
-- Rakib, 7 Dec:
--  * routine per class-section from a dropdown, the whole day at once;
--  * periods are swapped by dragging, nothing is typed;
--  * the same teacher in two places at the same time turns the cell red;
--  * a monthly view that shows holidays;
--  * a one-day substitute teacher, picked from the teacher list, with the same alert;
--  * attendance is taken by the class teacher once a day, or by the last period's teacher;
--  * students see their own attendance and their class routine.
-- =============================================================================

-- Saturday to Thursday; Friday is the weekly holiday, so 0 (Sunday) to 6 (Saturday)
-- with 5 (Friday) left out of the routine.
create table if not exists public.school_periods (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  year_id     uuid not null references public.school_years(id) on delete cascade,
  number      smallint not null check (number between 1 and 12),
  starts_at   time not null,
  ends_at     time not null check (ends_at > starts_at),
  is_break    boolean not null default false,
  name        text check (name is null or char_length(btrim(name)) <= 30),
  unique (year_id, number)
);

create table if not exists public.school_routine (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  section_id  uuid not null references public.school_sections(id) on delete cascade,
  weekday     smallint not null check (weekday between 0 and 6),
  period_id   uuid not null references public.school_periods(id) on delete cascade,
  subject     text not null check (char_length(btrim(subject)) between 1 and 60),
  teacher_id  uuid references public.profiles(id) on delete set null,
  room        text check (room is null or char_length(btrim(room)) <= 20),
  updated_at  timestamptz not null default now(),
  unique (section_id, weekday, period_id)
);
create index if not exists school_routine_teacher_idx on public.school_routine (teacher_id, weekday);

-- A one-day change: another teacher takes the class, or the class is dropped.
create table if not exists public.routine_substitutes (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  routine_id  uuid not null references public.school_routine(id) on delete cascade,
  on_date     date not null,
  teacher_id  uuid references public.profiles(id) on delete set null,
  cancelled   boolean not null default false,
  note        text check (note is null or char_length(btrim(note)) <= 120),
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  unique (routine_id, on_date)
);

-- Holidays and other dated entries of the school calendar (part 2 uses the holidays).
create table if not exists public.school_calendar (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  year_id     uuid not null references public.school_years(id) on delete cascade,
  starts_on   date not null,
  ends_on     date not null,
  title       text not null check (char_length(btrim(title)) between 2 and 120),
  kind        text not null default 'holiday' check (kind in ('holiday', 'exam', 'event')),
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists school_calendar_idx on public.school_calendar (school_id, starts_on);

create table if not exists public.school_attendance (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  section_id  uuid not null references public.school_sections(id) on delete cascade,
  roster_id   uuid not null references public.school_roster(id) on delete cascade,
  on_date     date not null,
  status      text not null check (status in ('present', 'absent', 'late', 'leave')),
  taken_by    uuid references public.profiles(id) on delete set null,
  taken_at    timestamptz not null default now(),
  unique (roster_id, on_date)
);
create index if not exists school_attendance_day_idx on public.school_attendance (section_id, on_date);

alter table public.school_periods enable row level security;
alter table public.school_routine enable row level security;
alter table public.routine_substitutes enable row level security;
alter table public.school_calendar enable row level security;
alter table public.school_attendance enable row level security;
revoke all on public.school_periods, public.school_routine, public.routine_substitutes, public.school_calendar, public.school_attendance from anon, authenticated;
grant all on public.school_periods, public.school_routine, public.routine_substitutes, public.school_calendar, public.school_attendance to service_role;

-- --------------------------------------------------------------- helpers ----
-- Is this teacher already teaching at this weekday and period, somewhere else?
-- p_date given: that day's substitutes count too (a teacher who took someone
-- else's class is busy; a teacher whose class was handed over is free).
create or replace function public.routine_clash(p_teacher uuid, p_weekday smallint, p_period uuid, p_except uuid default null, p_date date default null)
returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.school_routine r
      left join public.routine_substitutes s on p_date is not null and s.routine_id = r.id and s.on_date = p_date
     where r.weekday = p_weekday and r.period_id = p_period
       and r.id is distinct from p_except
       and coalesce(s.cancelled, false) = false
       and coalesce(s.teacher_id, r.teacher_id) = p_teacher)
$$;

create or replace function public.school_is_holiday(p_school uuid, p_day date)
returns text
language sql stable security definer set search_path = '' as $$
  select title from public.school_calendar
   where school_id = p_school and kind = 'holiday' and p_day between starts_on and ends_on
   order by starts_on limit 1
$$;

-- ----------------------------------------------------------- the periods ----
-- p_rows: [{number, starts_at, ends_at, is_break, name}] — replaces the whole day plan.
create or replace function public.save_school_periods(p_rows jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; r jsonb; n int := 0;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  if v_year is null then raise exception 'no year' using errcode = 'P0002', hint = 'school.error.noYear'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 12 then
    raise exception 'bad periods' using errcode = '22023', hint = 'school.error.periods';
  end if;
  delete from public.school_periods p where p.year_id = v_year
    and p.number not in (select (x ->> 'number')::smallint from jsonb_array_elements(p_rows) x);
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.school_periods (school_id, year_id, number, starts_at, ends_at, is_break, name)
    values (v_school, v_year, (r ->> 'number')::smallint, (r ->> 'starts_at')::time, (r ->> 'ends_at')::time,
            coalesce((r ->> 'is_break')::boolean, false), nullif(btrim(coalesce(r ->> 'name', '')), ''))
    on conflict (year_id, number) do update
      set starts_at = excluded.starts_at, ends_at = excluded.ends_at, is_break = excluded.is_break, name = excluded.name;
    n := n + 1;
  end loop;
  return n;
end $$;

-- Puts the usual 8 periods in, so a new school has a routine grid at once.
create or replace function public.seed_school_periods()
returns integer
language plpgsql security definer set search_path = '' as $$
declare v jsonb := '[]'::jsonb; i int; t time := time '10:00';
begin
  for i in 1..8 loop
    v := v || jsonb_build_object('number', i, 'starts_at', to_char(t, 'HH24:MI'),
                                 'ends_at', to_char(t + interval '45 minutes', 'HH24:MI'),
                                 'is_break', i = 4, 'name', case when i = 4 then 'টিফিন' end);
    t := t + interval '45 minutes';
  end loop;
  return public.save_school_periods(v);
end $$;

-- ----------------------------------------------------------- the routine ----
-- The whole week of one section, with the periods, the teacher list and clash marks.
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
    'section', (select jsonb_build_object('id', c.id, 'class_id', c.class_id, 'name', c.name, 'class_teacher_id', c.class_teacher_id)
                  from public.school_sections c where c.id = p_section),
    'periods', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'number', p.number, 'starts_at', p.starts_at,
                         'ends_at', p.ends_at, 'is_break', p.is_break, 'name', p.name) order by p.number), '[]'::jsonb)
                  from public.school_periods p where p.year_id = v_year),
    'cells', (select coalesce(jsonb_agg(jsonb_build_object(
                       'id', r.id, 'weekday', r.weekday, 'period_id', r.period_id, 'subject', r.subject,
                       'teacher_id', r.teacher_id, 'teacher', t.full_name, 'room', r.room,
                       'clash', r.teacher_id is not null and public.routine_clash(r.teacher_id, r.weekday, r.period_id, r.id))), '[]'::jsonb)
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

-- Put a subject and teacher in one cell (empty subject clears it). Clashes are
-- allowed to be saved, and shown in red: the routine is often built step by step.
create or replace function public.save_routine_cell(p_section uuid, p_weekday smallint, p_period uuid, p_subject text, p_teacher uuid default null, p_room text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_id uuid; v_subject text := nullif(btrim(coalesce(p_subject, '')), '');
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
  if p_teacher is not null and not exists (select 1 from public.profiles where id = p_teacher and school_id = v_school
                                             and role::text in ('school_teacher', 'school_admin')) then
    raise exception 'not our teacher' using errcode = '22023', hint = 'school.error.teacher';
  end if;
  if v_subject is null then
    delete from public.school_routine where section_id = p_section and weekday = p_weekday and period_id = p_period;
    return jsonb_build_object('cleared', true);
  end if;
  insert into public.school_routine (school_id, section_id, weekday, period_id, subject, teacher_id, room)
  values (v_school, p_section, p_weekday, p_period, v_subject, p_teacher, nullif(btrim(coalesce(p_room, '')), ''))
  on conflict (section_id, weekday, period_id) do update
    set subject = excluded.subject, teacher_id = excluded.teacher_id, room = excluded.room, updated_at = now()
  returning id into v_id;
  return jsonb_build_object('id', v_id, 'clash', p_teacher is not null and public.routine_clash(p_teacher, p_weekday, p_period, v_id));
end $$;

-- Dragging one cell onto another swaps the two (nothing is typed).
create or replace function public.swap_routine_cells(p_section uuid, p_from_day smallint, p_from_period uuid, p_to_day smallint, p_to_period uuid)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); a public.school_routine; b public.school_routine;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  if p_from_day = 5 or p_to_day = 5 or p_from_day not between 0 and 6 or p_to_day not between 0 and 6 then
    raise exception 'bad day' using errcode = '22023', hint = 'school.error.weekday';
  end if;
  select * into a from public.school_routine where section_id = p_section and weekday = p_from_day and period_id = p_from_period;
  select * into b from public.school_routine where section_id = p_section and weekday = p_to_day and period_id = p_to_period;
  if a.id is null and b.id is null then return jsonb_build_object('swapped', false); end if;
  -- (section, weekday, period) is unique, so both rows go out and come back swapped
  delete from public.school_routine where id in (coalesce(a.id, b.id), coalesce(b.id, a.id));
  if a.id is not null then
    insert into public.school_routine (school_id, section_id, weekday, period_id, subject, teacher_id, room)
    values (v_school, p_section, p_to_day, p_to_period, a.subject, a.teacher_id, a.room);
  end if;
  if b.id is not null then
    insert into public.school_routine (school_id, section_id, weekday, period_id, subject, teacher_id, room)
    values (v_school, p_section, p_from_day, p_from_period, b.subject, b.teacher_id, b.room);
  end if;
  return jsonb_build_object('swapped', true);
end $$;

-- One day for every section: today's routine on the dashboard, and the teachers' own day.
-- p_mine: only the periods this teacher takes (substitutes counted).
create or replace function public.school_day_routine(p_date date default null, p_section uuid default null, p_mine boolean default false)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_day date := coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date);
        v_weekday smallint := extract(dow from v_day)::smallint; v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select jsonb_build_object(
    'date', v_day, 'weekday', v_weekday, 'holiday', public.school_is_holiday(v_school, v_day),
    'rows', (select coalesce(jsonb_agg(x.j order by x.number, x.class_id, x.section), '[]'::jsonb) from (
      select p.number, c.class_id, c.name as section, jsonb_build_object(
        'id', r.id, 'section_id', c.id, 'class_id', c.class_id, 'section', c.name,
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

-- Which teachers are free at this period on this day (the substitute list).
create or replace function public.free_teachers(p_routine uuid, p_date date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); r public.school_routine; v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into r from public.school_routine where id = p_routine and school_id = v_school;
  if r.id is null then raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name,
           'busy', public.routine_clash(p.id, r.weekday, r.period_id, r.id, p_date)) order by p.full_name), '[]'::jsonb) into v
    from public.profiles p
   where p.school_id = v_school and p.role::text in ('school_teacher', 'school_admin') and p.is_active and p.id <> coalesce(r.teacher_id, '00000000-0000-0000-0000-000000000000');
  return v;
end $$;

-- A substitute for one day; p_teacher null with p_cancel true drops the class; both null removes the change.
create or replace function public.set_substitute(p_routine uuid, p_date date, p_teacher uuid default null, p_cancel boolean default false, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); r public.school_routine;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into r from public.school_routine where id = p_routine and school_id = v_school;
  if r.id is null then raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  if p_date is null or p_date < (now() at time zone 'Asia/Dhaka')::date - 7 then
    raise exception 'bad date' using errcode = '22023', hint = 'school.error.substDate';
  end if;
  if extract(dow from p_date)::smallint <> r.weekday then
    raise exception 'other weekday' using errcode = '22023', hint = 'school.error.substDay';
  end if;
  if p_teacher is null and not p_cancel then
    delete from public.routine_substitutes where routine_id = p_routine and on_date = p_date;
    return jsonb_build_object('removed', true);
  end if;
  if p_teacher is not null and not exists (select 1 from public.profiles where id = p_teacher and school_id = v_school
                                             and role::text in ('school_teacher', 'school_admin') and is_active) then
    raise exception 'not our teacher' using errcode = '22023', hint = 'school.error.teacher';
  end if;
  insert into public.routine_substitutes (school_id, routine_id, on_date, teacher_id, cancelled, note, created_by)
  values (v_school, p_routine, p_date, p_teacher, coalesce(p_cancel, false), nullif(btrim(coalesce(p_note, '')), ''), auth.uid())
  on conflict (routine_id, on_date) do update
    set teacher_id = excluded.teacher_id, cancelled = excluded.cancelled, note = excluded.note, created_by = auth.uid(), created_at = now();
  return jsonb_build_object('clash', p_teacher is not null and public.routine_clash(p_teacher, r.weekday, r.period_id, r.id, p_date));
end $$;

-- The month: every day with its weekday, holiday and how many periods each section has.
create or replace function public.school_routine_month(p_section uuid, p_month date)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_first date := date_trunc('month', coalesce(p_month, (now() at time zone 'Asia/Dhaka')::date))::date; v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select jsonb_build_object('first', v_first, 'days', coalesce(jsonb_agg(jsonb_build_object(
           'date', d.day, 'weekday', extract(dow from d.day)::smallint,
           'holiday', public.school_is_holiday(v_school, d.day),
           'periods', (select count(*) from public.school_routine r
                        where r.section_id = p_section and r.weekday = extract(dow from d.day)::smallint),
           'changes', (select count(*) from public.routine_substitutes s join public.school_routine r on r.id = s.routine_id
                        where r.section_id = p_section and s.on_date = d.day)
         ) order by d.day), '[]'::jsonb)) into v
    from (select ts::date as day from generate_series(v_first, (v_first + interval '1 month - 1 day')::date, interval '1 day') ts) d;
  return v;
end $$;

-- ------------------------------------------------------------ attendance ----
-- Who may take attendance for this section today: the class teacher, the teacher
-- of the last period of the day, or the school admin.
create or replace function public.may_take_attendance(p_section uuid, p_day date)
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_school_admin() or exists (
    select 1 from public.school_sections c where c.id = p_section and c.class_teacher_id = auth.uid()
  ) or exists (
    select 1 from public.school_routine r
      join public.school_periods p on p.id = r.period_id
      left join public.routine_substitutes s on s.routine_id = r.id and s.on_date = p_day
     where r.section_id = p_section and r.weekday = extract(dow from p_day)::smallint
       and coalesce(s.teacher_id, r.teacher_id) = auth.uid()
     order by p.number desc limit 1
  )
$$;

-- The section's students for one day with what is already marked.
create or replace function public.school_attendance_day(p_section uuid, p_date date default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_day date := coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date); v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  select jsonb_build_object(
    'date', v_day, 'may_take', public.may_take_attendance(p_section, v_day),
    'holiday', public.school_is_holiday(v_school, v_day),
    'taken_by', (select p.full_name from public.school_attendance a left join public.profiles p on p.id = a.taken_by
                  where a.section_id = p_section and a.on_date = v_day order by a.taken_at desc limit 1),
    'students', (select coalesce(jsonb_agg(jsonb_build_object(
                   'roster_id', r.id, 'roll', r.roll, 'name', r.name, 'student_id', r.student_id,
                   'status', a.status) order by r.roll), '[]'::jsonb)
                   from public.school_roster r
                   left join public.school_attendance a on a.roster_id = r.id and a.on_date = v_day
                  where r.section_id = p_section)
  ) into v;
  return v;
end $$;

-- p_marks: [{roster_id, status}]. Saving again changes the day's marks.
create or replace function public.save_attendance(p_section uuid, p_date date, p_marks jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_day date := coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date);
        m jsonb; n int := 0;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  if not public.may_take_attendance(p_section, v_day) then
    raise exception 'not allowed' using errcode = '42501', hint = 'school.error.attendanceWho';
  end if;
  if v_day > (now() at time zone 'Asia/Dhaka')::date or v_day < (now() at time zone 'Asia/Dhaka')::date - 30 then
    raise exception 'bad date' using errcode = '22023', hint = 'school.error.attendanceDate';
  end if;
  for m in select * from jsonb_array_elements(coalesce(p_marks, '[]'::jsonb)) loop
    if not exists (select 1 from public.school_roster where id = (m ->> 'roster_id')::uuid and section_id = p_section) then
      continue;
    end if;
    insert into public.school_attendance (school_id, section_id, roster_id, on_date, status, taken_by)
    values (v_school, p_section, (m ->> 'roster_id')::uuid, v_day, m ->> 'status', auth.uid())
    on conflict (roster_id, on_date) do update set status = excluded.status, taken_by = auth.uid(), taken_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- Today's attendance for the dashboard: present and total per class, section and group.
create or replace function public.school_attendance_today(p_date date default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_day date := coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date); v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select jsonb_build_object('date', v_day, 'holiday', public.school_is_holiday(v_school, v_day),
    'sections', coalesce(jsonb_agg(jsonb_build_object(
      'section_id', c.id, 'class_id', c.class_id, 'section', c.name, 'group_code', c.group_code,
      'students', (select count(*) from public.school_roster r where r.section_id = c.id),
      'present', (select count(*) from public.school_attendance a join public.school_roster r on r.id = a.roster_id
                   where r.section_id = c.id and a.on_date = v_day and a.status in ('present', 'late')),
      'marked', (select count(*) from public.school_attendance a join public.school_roster r on r.id = a.roster_id
                   where r.section_id = c.id and a.on_date = v_day)
    ) order by c.class_id, c.sort, c.name), '[]'::jsonb)) into v
    from public.school_sections c join public.school_years y on y.id = c.year_id and y.is_current
   where c.school_id = v_school;
  return v;
end $$;

-- ---------------------------------------------------- student: my school ----
-- The student's own routine for the week and their attendance of the last 30 days.
create or replace function public.my_school_routine()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; v_section uuid; v jsonb;
begin
  select * into me from public.profiles where id = auth.uid() and is_active;
  if not found or me.role::text <> 'student' or me.school_id is null then return '{}'::jsonb; end if;
  select r.section_id into v_section from public.school_roster r where r.id = me.roster_id;
  select jsonb_build_object(
    'section', (select jsonb_build_object('class_id', c.class_id, 'name', c.name) from public.school_sections c where c.id = v_section),
    'periods', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'number', p.number, 'starts_at', p.starts_at, 'ends_at', p.ends_at,
                         'is_break', p.is_break, 'name', p.name) order by p.number), '[]'::jsonb)
                  from public.school_periods p join public.school_years y on y.id = p.year_id and y.is_current
                 where p.school_id = me.school_id),
    'cells', (select coalesce(jsonb_agg(jsonb_build_object('weekday', r.weekday, 'period_id', r.period_id,
                       'subject', r.subject, 'teacher', t.full_name, 'room', r.room)), '[]'::jsonb)
                from public.school_routine r left join public.profiles t on t.id = r.teacher_id
               where r.section_id = v_section),
    'attendance', (select coalesce(jsonb_agg(jsonb_build_object('date', a.on_date, 'status', a.status) order by a.on_date desc), '[]'::jsonb)
                     from public.school_attendance a
                    where a.roster_id = me.roster_id and a.on_date >= (now() at time zone 'Asia/Dhaka')::date - 30),
    'holidays', (select coalesce(jsonb_agg(jsonb_build_object('starts_on', k.starts_on, 'ends_on', k.ends_on, 'title', k.title) order by k.starts_on), '[]'::jsonb)
                   from public.school_calendar k join public.school_years y on y.id = k.year_id and y.is_current
                  where k.school_id = me.school_id and k.kind = 'holiday' and k.ends_on >= (now() at time zone 'Asia/Dhaka')::date)
  ) into v;
  return v;
end $$;

-- ---------------------------------------------------------------- grants ----
revoke all on function public.routine_clash(uuid, smallint, uuid, uuid, date) from public, anon;
grant execute on function public.routine_clash(uuid, smallint, uuid, uuid, date) to authenticated, service_role;
revoke all on function public.school_is_holiday(uuid, date) from public, anon;
grant execute on function public.school_is_holiday(uuid, date) to authenticated, service_role;
revoke all on function public.may_take_attendance(uuid, date) from public, anon;
grant execute on function public.may_take_attendance(uuid, date) to authenticated, service_role;
do $$
declare f text;
begin
  foreach f in array array[
    'public.save_school_periods(jsonb)', 'public.seed_school_periods()', 'public.school_routine_week(uuid)',
    'public.save_routine_cell(uuid, smallint, uuid, text, uuid, text)',
    'public.swap_routine_cells(uuid, smallint, uuid, smallint, uuid)',
    'public.school_day_routine(date, uuid, boolean)', 'public.free_teachers(uuid, date)',
    'public.set_substitute(uuid, date, uuid, boolean, text)', 'public.school_routine_month(uuid, date)',
    'public.school_attendance_day(uuid, date)', 'public.save_attendance(uuid, date, jsonb)',
    'public.school_attendance_today(date)', 'public.my_school_routine()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
