-- =============================================================================
-- School LMS part 4: the academic calendar, school notices, syllabus progress,
-- and the teachers' own attendance and leave.
--
-- All six extras Rakib approved on 7 Dec; the printing, promotion and change
-- log of that list are in part 5.
-- =============================================================================

-- ------------------------------------------------------- academic calendar ----
-- The table itself came with part 2 (holidays already colour the routine).
create or replace function public.school_calendar_list(p_from date default null, p_to date default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  return (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'starts_on', c.starts_on, 'ends_on', c.ends_on,
            'title', c.title, 'kind', c.kind,
            'days', (c.ends_on - c.starts_on) + 1) order by c.starts_on), '[]'::jsonb)
            from public.school_calendar c
           where c.school_id = v_school and (v_year is null or c.year_id = v_year)
             and (p_from is null or c.ends_on >= p_from) and (p_to is null or c.starts_on <= p_to));
end $$;

create or replace function public.save_school_calendar(p_id uuid, p_title text, p_starts date, p_ends date, p_kind text default 'holiday')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; v_id uuid;
        v_title text := btrim(coalesce(p_title, '')); v_kind text := coalesce(nullif(btrim(p_kind), ''), 'holiday');
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  if v_year is null then raise exception 'no year' using errcode = 'P0002', hint = 'school.error.noYear'; end if;
  if char_length(v_title) < 2 or char_length(v_title) > 120 or p_starts is null or p_ends is null or p_ends < p_starts
     or v_kind not in ('holiday', 'exam', 'event') then
    raise exception 'bad entry' using errcode = '22023', hint = 'school.error.calendar';
  end if;
  if p_id is null then
    insert into public.school_calendar (school_id, year_id, starts_on, ends_on, title, kind)
    values (v_school, v_year, p_starts, p_ends, v_title, v_kind) returning id into v_id;
  else
    update public.school_calendar set title = v_title, starts_on = p_starts, ends_on = p_ends, kind = v_kind
     where id = p_id and school_id = v_school returning id into v_id;
    if v_id is null then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.delete_school_calendar(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  delete from public.school_calendar where id = p_id and school_id = public.my_school_id();
  if not found then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
end $$;

-- ---------------------------------------------------------- school notices ----
-- A notice goes to the whole school, to one class, or to one section.
create table if not exists public.school_notices (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 2 and 120),
  body        text not null check (char_length(btrim(body)) between 1 and 4000),
  class_id    smallint check (class_id is null or class_id between 6 and 12),
  section_id  uuid references public.school_sections(id) on delete cascade,
  for_staff   boolean not null default false,  -- a notice for the teachers only
  pinned      boolean not null default false,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists school_notices_idx on public.school_notices (school_id, created_at desc);
alter table public.school_notices enable row level security;
revoke all on public.school_notices from anon, authenticated;
grant all on public.school_notices to service_role;

create or replace function public.school_notices_list()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id();
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body,
            'class_id', n.class_id, 'section_id', n.section_id, 'for_staff', n.for_staff, 'pinned', n.pinned,
            'section', (select c.name from public.school_sections c where c.id = n.section_id),
            'by', p.full_name, 'created_at', n.created_at)
            order by n.pinned desc, n.created_at desc), '[]'::jsonb)
            from public.school_notices n left join public.profiles p on p.id = n.created_by
           where n.school_id = v_school);
end $$;

create or replace function public.save_school_notice(p_id uuid, p_title text, p_body text,
  p_class smallint default null, p_section uuid default null, p_staff boolean default false, p_pinned boolean default false)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_id uuid;
        v_title text := btrim(coalesce(p_title, '')); v_body text := btrim(coalesce(p_body, ''));
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  if char_length(v_title) < 2 or char_length(v_title) > 120 or char_length(v_body) < 1 or char_length(v_body) > 4000 then
    raise exception 'bad notice' using errcode = '22023', hint = 'school.error.notice';
  end if;
  if p_section is not null and not exists (select 1 from public.school_sections where id = p_section and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  if p_id is null then
    insert into public.school_notices (school_id, title, body, class_id, section_id, for_staff, pinned, created_by)
    values (v_school, v_title, v_body, p_class, p_section, coalesce(p_staff, false), coalesce(p_pinned, false), auth.uid())
    returning id into v_id;
  else
    update public.school_notices set title = v_title, body = v_body, class_id = p_class, section_id = p_section,
           for_staff = coalesce(p_staff, false), pinned = coalesce(p_pinned, false)
     where id = p_id and school_id = v_school returning id into v_id;
    if v_id is null then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.delete_school_notice(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  delete from public.school_notices where id = p_id and school_id = public.my_school_id();
  if not found then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
end $$;

-- What a student sees: notices of their school meant for them, and the coming holidays.
create or replace function public.my_school_notices()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; v_section uuid;
begin
  select * into me from public.profiles where id = auth.uid() and is_active;
  if not found or me.school_id is null then return jsonb_build_object('notices', '[]'::jsonb, 'calendar', '[]'::jsonb); end if;
  select section_id into v_section from public.school_roster where id = me.roster_id;
  return jsonb_build_object(
    'notices', (select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'title', n.title, 'body', n.body,
                   'pinned', n.pinned, 'created_at', n.created_at) order by n.pinned desc, n.created_at desc), '[]'::jsonb)
                  from public.school_notices n
                 where n.school_id = me.school_id and not n.for_staff
                   and (n.class_id is null or n.class_id = me.class_id)
                   and (n.section_id is null or n.section_id = v_section)),
    'calendar', (select coalesce(jsonb_agg(jsonb_build_object('starts_on', c.starts_on, 'ends_on', c.ends_on,
                    'title', c.title, 'kind', c.kind) order by c.starts_on), '[]'::jsonb)
                   from public.school_calendar c
                  where c.school_id = me.school_id and c.ends_on >= (now() at time zone 'Asia/Dhaka')::date));
end $$;

-- -------------------------------------------------------- syllabus progress ----
-- One line per chapter of a subject in a section: planned, and when it was finished.
create table if not exists public.school_syllabus (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools(id) on delete cascade,
  section_id   uuid not null references public.school_sections(id) on delete cascade,
  subject      text not null check (char_length(btrim(subject)) between 1 and 60),
  chapter      text not null check (char_length(btrim(chapter)) between 1 and 120),
  planned_on   date,
  done_on      date,
  teacher_id   uuid references public.profiles(id) on delete set null,
  note         text check (note is null or char_length(note) <= 300),
  sort         integer not null default 0,
  unique (section_id, subject, chapter)
);
create index if not exists school_syllabus_idx on public.school_syllabus (school_id, section_id);
alter table public.school_syllabus enable row level security;
revoke all on public.school_syllabus from anon, authenticated;
grant all on public.school_syllabus to service_role;

create or replace function public.school_syllabus_list(p_section uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id();
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('subject', x.subject,
            'done', x.done, 'total', x.total,
            'chapters', x.chapters) order by x.subject), '[]'::jsonb)
    from (select s.subject,
                 count(*) filter (where s.done_on is not null) as done,
                 count(*) as total,
                 jsonb_agg(jsonb_build_object('id', s.id, 'chapter', s.chapter, 'planned_on', s.planned_on,
                   'done_on', s.done_on, 'teacher', p.full_name, 'note', s.note) order by s.sort, s.chapter) as chapters
            from public.school_syllabus s left join public.profiles p on p.id = s.teacher_id
           where s.section_id = p_section and s.school_id = v_school
           group by s.subject) x);
end $$;

-- p_rows: [{chapter, planned_on}] — adds the chapters of one subject, keeping what is already done.
create or replace function public.save_syllabus_plan(p_section uuid, p_subject text, p_rows jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); r jsonb; n int := 0; v_subject text := btrim(coalesce(p_subject, ''));
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  if char_length(v_subject) < 1 or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 100 then
    raise exception 'bad syllabus' using errcode = '22023', hint = 'school.error.syllabus';
  end if;
  for r in select * from jsonb_array_elements(p_rows) loop
    if btrim(coalesce(r ->> 'chapter', '')) = '' then continue; end if;
    n := n + 1;
    insert into public.school_syllabus (school_id, section_id, subject, chapter, planned_on, sort)
    values (v_school, p_section, v_subject, btrim(r ->> 'chapter'), nullif(r ->> 'planned_on', '')::date, n)
    on conflict (section_id, subject, chapter) do update set planned_on = excluded.planned_on, sort = excluded.sort;
  end loop;
  return n;
end $$;

create or replace function public.mark_syllabus_done(p_id uuid, p_done boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  update public.school_syllabus
     set done_on = case when coalesce(p_done, false) then (now() at time zone 'Asia/Dhaka')::date end,
         teacher_id = case when coalesce(p_done, false) then auth.uid() end,
         note = nullif(btrim(coalesce(p_note, '')), '')
   where id = p_id and school_id = public.my_school_id();
  if not found then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
end $$;

create or replace function public.delete_syllabus_row(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  delete from public.school_syllabus where id = p_id and school_id = public.my_school_id();
  if not found then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
end $$;

-- ----------------------------------------------- teacher attendance and leave ----
create table if not exists public.school_staff_days (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  teacher_id  uuid not null references public.profiles(id) on delete cascade,
  on_date     date not null,
  status      text not null default 'present' check (status in ('present', 'absent', 'late', 'leave')),
  note        text check (note is null or char_length(note) <= 200),
  marked_by   uuid references public.profiles(id) on delete set null,
  marked_at   timestamptz not null default now(),
  unique (teacher_id, on_date)
);
create index if not exists school_staff_days_idx on public.school_staff_days (school_id, on_date);

create table if not exists public.school_leaves (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  teacher_id  uuid not null references public.profiles(id) on delete cascade,
  starts_on   date not null,
  ends_on     date not null check (ends_on >= starts_on),
  reason      text not null check (char_length(btrim(reason)) between 2 and 300),
  status      text not null default 'pending' check (status in ('pending', 'approved', 'refused')),
  decided_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists school_leaves_idx on public.school_leaves (school_id, starts_on desc);

alter table public.school_staff_days enable row level security;
alter table public.school_leaves enable row level security;
revoke all on public.school_staff_days, public.school_leaves from anon, authenticated;
grant all on public.school_staff_days, public.school_leaves to service_role;

-- One day's teacher attendance, with each teacher's month so far and open leave.
create or replace function public.school_staff_day(p_date date default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_date date := coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date);
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'date', v_date,
    'may_take', public.is_school_admin(),
    'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name,
        'status', coalesce(d.status, 'present'), 'marked', d.id is not null, 'note', d.note,
        'present_days', (select count(*) from public.school_staff_days x
                          where x.teacher_id = p.id and x.status = 'present'
                            and x.on_date >= date_trunc('month', v_date)::date and x.on_date <= v_date),
        'on_leave', exists (select 1 from public.school_leaves l where l.teacher_id = p.id and l.status = 'approved'
                             and v_date between l.starts_on and l.ends_on)) order by p.full_name), '[]'::jsonb)
      from public.profiles p
      left join public.school_staff_days d on d.teacher_id = p.id and d.on_date = v_date
     where p.school_id = v_school and p.role::text in ('school_teacher', 'school_admin') and p.is_active));
end $$;

-- p_marks: [{teacher_id, status, note}]
create or replace function public.save_staff_attendance(p_date date, p_marks jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_date date := coalesce(p_date, (now() at time zone 'Asia/Dhaka')::date);
        m jsonb; n int := 0;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if v_date > (now() at time zone 'Asia/Dhaka')::date then
    raise exception 'future' using errcode = '22023', hint = 'school.error.attendanceDate';
  end if;
  for m in select * from jsonb_array_elements(coalesce(p_marks, '[]'::jsonb)) loop
    if not exists (select 1 from public.profiles p where p.id = (m ->> 'teacher_id')::uuid and p.school_id = v_school
                     and p.role::text in ('school_teacher', 'school_admin')) then continue; end if;
    insert into public.school_staff_days (school_id, teacher_id, on_date, status, note, marked_by)
    values (v_school, (m ->> 'teacher_id')::uuid, v_date, coalesce(m ->> 'status', 'present'),
            nullif(btrim(coalesce(m ->> 'note', '')), ''), auth.uid())
    on conflict (teacher_id, on_date) do update set status = excluded.status, note = excluded.note,
      marked_by = auth.uid(), marked_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.school_leaves_list()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_admin boolean := public.is_school_admin();
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'teacher_id', l.teacher_id, 'teacher', p.full_name,
            'starts_on', l.starts_on, 'ends_on', l.ends_on, 'reason', l.reason, 'status', l.status,
            'days', (l.ends_on - l.starts_on) + 1, 'mine', l.teacher_id = auth.uid())
            order by case when l.status = 'pending' then 0 else 1 end, l.starts_on desc), '[]'::jsonb)
            from public.school_leaves l join public.profiles p on p.id = l.teacher_id
           where l.school_id = v_school and (v_admin or l.teacher_id = auth.uid()));
end $$;

create or replace function public.ask_leave(p_starts date, p_ends date, p_reason text)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_id uuid; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  if p_starts is null or p_ends is null or p_ends < p_starts or char_length(v_reason) < 2 or char_length(v_reason) > 300 then
    raise exception 'bad leave' using errcode = '22023', hint = 'school.error.leave';
  end if;
  insert into public.school_leaves (school_id, teacher_id, starts_on, ends_on, reason)
  values (v_school, auth.uid(), p_starts, p_ends, v_reason) returning id into v_id;
  return v_id;
end $$;

create or replace function public.decide_leave(p_id uuid, p_approve boolean)
returns void
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); l public.school_leaves;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  update public.school_leaves set status = case when coalesce(p_approve, false) then 'approved' else 'refused' end,
         decided_by = auth.uid()
   where id = p_id and school_id = v_school returning * into l;
  if l.id is null then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  -- an approved leave also marks those days on the teacher's attendance
  if coalesce(p_approve, false) then
    insert into public.school_staff_days (school_id, teacher_id, on_date, status, note, marked_by)
    select v_school, l.teacher_id, d.day, 'leave', l.reason, auth.uid()
      from (select ts::date as day from generate_series(l.starts_on, l.ends_on, interval '1 day') ts) d
    on conflict (teacher_id, on_date) do update set status = 'leave', note = excluded.note, marked_by = auth.uid(), marked_at = now();
  end if;
end $$;

-- ---------------------------------------------------------------- grants ----
do $$
declare f text;
begin
  foreach f in array array[
    'public.school_calendar_list(date, date)', 'public.save_school_calendar(uuid, text, date, date, text)',
    'public.delete_school_calendar(uuid)', 'public.school_notices_list()',
    'public.save_school_notice(uuid, text, text, smallint, uuid, boolean, boolean)', 'public.delete_school_notice(uuid)',
    'public.my_school_notices()', 'public.school_syllabus_list(uuid)', 'public.save_syllabus_plan(uuid, text, jsonb)',
    'public.mark_syllabus_done(uuid, boolean, text)', 'public.delete_syllabus_row(uuid)',
    'public.school_staff_day(date)', 'public.save_staff_attendance(date, jsonb)', 'public.school_leaves_list()',
    'public.ask_leave(date, date, text)', 'public.decide_leave(uuid, boolean)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
