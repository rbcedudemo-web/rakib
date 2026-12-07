-- =============================================================================
-- School LMS part 5: one-click promotion to the new year, and the change log.
--
-- Promotion moves the school's own list (roster) only. A student's class on
-- আমার দূরশিক্ষণ still changes the usual way, by request and RBC approval.
-- =============================================================================

-- --------------------------------------------------------------- change log ----
create table if not exists public.school_change_log (
  id          bigint generated always as identity primary key,
  school_id   uuid not null references public.schools(id) on delete cascade,
  actor_id    uuid references public.profiles(id) on delete set null,
  area        text not null,           -- routine, roster, section, exam, marks, calendar, notice, grades, year, leave
  action      text not null check (action in ('insert', 'update', 'delete', 'promote')),
  summary     text not null,
  at          timestamptz not null default now()
);
create index if not exists school_change_log_idx on public.school_change_log (school_id, at desc);
alter table public.school_change_log enable row level security;
revoke all on public.school_change_log from anon, authenticated;
grant all on public.school_change_log to service_role;

-- One trigger function for every school table: what changed, by whom, in a short line.
create or replace function public.log_school_change()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb; o jsonb; v_school uuid; v_summary text; v_area text := tg_argv[0];
begin
  -- a one-click promotion writes its own single line instead of one per student
  if current_setting('school.bulk', true) = 'on' then return null; end if;
  if tg_op = 'DELETE' then j := to_jsonb(old); else j := to_jsonb(new); end if;
  if tg_op = 'UPDATE' then o := to_jsonb(old); end if;
  if v_area = 'marks' then
    select p.school_id, p.subject || ' · ' || coalesce((select x.name from public.school_roster x where x.id = (j ->> 'roster_id')::uuid), '')
      into v_school, v_summary from public.school_exam_papers p where p.id = (j ->> 'paper_id')::uuid;
    if tg_op <> 'DELETE' then
      v_summary := v_summary || ' = ' || coalesce(j ->> 'marks', case when (j ->> 'absent')::boolean then 'absent' else '—' end);
    end if;
  else
    v_school := (j ->> 'school_id')::uuid;
    v_summary := case v_area
      when 'routine' then j ->> 'subject'
      when 'roster' then (j ->> 'name') || ' (' || (j ->> 'roll') || ')'
      when 'section' then (j ->> 'class_id') || ' · ' || (j ->> 'name')
      when 'exam' then j ->> 'name'
      when 'calendar' then (j ->> 'title') || ' · ' || (j ->> 'starts_on')
      when 'notice' then j ->> 'title'
      when 'year' then j ->> 'name'
      when 'leave' then (j ->> 'starts_on') || ' – ' || (j ->> 'ends_on') || ' · ' || (j ->> 'status')
      else '' end;
  end if;
  -- an update that only touched a timestamp is not worth a line
  if tg_op = 'UPDATE' and (j - 'updated_at' - 'given_at' - 'marked_at') = (o - 'updated_at' - 'given_at' - 'marked_at') then
    return null;
  end if;
  if v_school is not null then
    insert into public.school_change_log (school_id, actor_id, area, action, summary)
    values (v_school, auth.uid(), v_area, lower(tg_op), left(coalesce(v_summary, ''), 200));
  end if;
  return null;
end $$;
revoke all on function public.log_school_change() from public, anon, authenticated;

do $$
declare t text[];
begin
  foreach t slice 1 in array array[
    array['school_routine', 'routine'], array['school_roster', 'roster'], array['school_sections', 'section'],
    array['school_exams', 'exam'], array['school_exam_marks', 'marks'], array['school_calendar', 'calendar'],
    array['school_notices', 'notice'], array['school_years', 'year'], array['school_leaves', 'leave']
  ] loop
    execute format('drop trigger if exists log_change on public.%I', t[1]);
    execute format('create trigger log_change after insert or update or delete on public.%I
                    for each row execute function public.log_school_change(%L)', t[1], t[2]);
  end loop;
end $$;

create or replace function public.school_change_log_list(p_area text default null, p_limit integer default 100)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'area', x.area, 'action', x.action,
            'summary', x.summary, 'at', x.at, 'by', x.by) order by x.at desc, x.id desc), '[]'::jsonb)
    from (select l.id, l.area, l.action, l.summary, l.at, p.full_name as by
            from public.school_change_log l left join public.profiles p on p.id = l.actor_id
           where l.school_id = public.my_school_id() and (p_area is null or l.area = p_area)
           order by l.at desc, l.id desc limit least(greatest(coalesce(p_limit, 100), 1), 500)) x);
end $$;

-- --------------------------------------------------------------- promotion ----
-- What will happen, before anything is done: each section, where it goes, how many students.
create or replace function public.school_promotion_preview()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  return (select coalesce(jsonb_agg(jsonb_build_object('section_id', c.id, 'class_id', c.class_id, 'name', c.name,
            'group_code', c.group_code,
            'students', (select count(*) from public.school_roster r where r.section_id = c.id),
            -- the class goes up only where this school teaches the next class
            'to_class', case when exists (select 1 from public.school_sections n where n.year_id = v_year and n.class_id = c.class_id + 1)
                             then c.class_id + 1 end
          ) order by c.class_id, c.sort, c.name), '[]'::jsonb)
            from public.school_sections c where c.year_id = v_year);
end $$;

-- One click: a new year becomes current, each section gets its next-class twin,
-- and every student on the list moves up with their roll. Students in p_hold stay
-- in the same class; students of the top class finish and stay in the old year.
create or replace function public.promote_school_year(p_name text, p_starts date, p_ends date, p_hold uuid[] default '{}')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_old uuid; v_new uuid; c public.school_sections;
        v_to smallint; v_target uuid; v_moved int := 0; v_held int := 0; v_done int := 0; n int;
        v_name text := btrim(coalesce(p_name, ''));
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  v_old := public.school_current_year(v_school);
  if v_old is null then raise exception 'no year' using errcode = 'P0002', hint = 'school.error.noYear'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 20 or p_starts is null or p_ends is null or p_ends <= p_starts
     or exists (select 1 from public.school_years where school_id = v_school and name = v_name) then
    raise exception 'bad year' using errcode = '22023', hint = 'school.error.promoteYear';
  end if;

  perform set_config('school.bulk', 'on', true);
  update public.school_years set is_current = false where id = v_old;
  insert into public.school_years (school_id, name, starts_on, ends_on, is_current)
  values (v_school, v_name, p_starts, p_ends, true) returning id into v_new;

  for c in select * from public.school_sections where year_id = v_old order by class_id desc loop
    v_to := case when exists (select 1 from public.school_sections n where n.year_id = v_old and n.class_id = c.class_id + 1)
                 then c.class_id + 1 end;
    -- the twin in the next class (group carries on from class 9; class 8 → 9 starts without one)
    if v_to is not null then
      insert into public.school_sections (school_id, year_id, class_id, name, group_code, sort)
      values (v_school, v_new, v_to, c.name, case when v_to >= 9 then c.group_code end, c.sort)
      on conflict (year_id, class_id, name) do update set sort = excluded.sort
      returning id into v_target;
      update public.school_roster r set section_id = v_target, updated_at = now()
       where r.section_id = c.id and not (r.id = any(coalesce(p_hold, '{}')));
      get diagnostics n = row_count; v_moved := v_moved + n;
    else
      select count(*) into n from public.school_roster r where r.section_id = c.id and not (r.id = any(coalesce(p_hold, '{}')));
      v_done := v_done + n;
    end if;
    -- held back: the same class again, in the new year
    if exists (select 1 from public.school_roster r where r.section_id = c.id and r.id = any(coalesce(p_hold, '{}'))) then
      insert into public.school_sections (school_id, year_id, class_id, name, group_code, sort)
      values (v_school, v_new, c.class_id, c.name, c.group_code, c.sort)
      on conflict (year_id, class_id, name) do update set sort = excluded.sort
      returning id into v_target;
      update public.school_roster r set section_id = v_target, updated_at = now()
       where r.section_id = c.id and r.id = any(p_hold)
         and not exists (select 1 from public.school_roster x where x.section_id = v_target and x.roll = r.roll);
      get diagnostics n = row_count; v_held := v_held + n;
    end if;
  end loop;

  -- the lowest class starts empty, ready for the new intake's Excel list
  insert into public.school_sections (school_id, year_id, class_id, name, group_code, sort)
  select v_school, v_new, c2.class_id, c2.name, c2.group_code, c2.sort
    from public.school_sections c2
   where c2.year_id = v_old and c2.class_id = (select min(class_id) from public.school_sections where year_id = v_old)
  on conflict (year_id, class_id, name) do nothing;

  perform set_config('school.bulk', 'off', true);
  insert into public.school_change_log (school_id, actor_id, area, action, summary)
  values (v_school, auth.uid(), 'year', 'promote', v_name || ': ' || v_moved || ' up, ' || v_held || ' held, ' || v_done || ' finished');
  return jsonb_build_object('year_id', v_new, 'moved', v_moved, 'held', v_held, 'finished', v_done);
end $$;

do $$
declare f text;
begin
  foreach f in array array[
    'public.school_change_log_list(text, integer)', 'public.school_promotion_preview()',
    'public.promote_school_year(text, date, date, uuid[])'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- ------------------------------------------- RBC admin: how each school uses it ----
-- The same list as before, plus exams, today's attendance and the last change.
create or replace function public.admin_schools()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; v_today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.name, 'district', s.district, 'is_registered', s.is_registered, 'code', s.code,
           'students', (select count(*) from public.profiles p where p.school_id = s.id and p.role::text = 'student'),
           'teachers', (select count(*) from public.profiles p where p.school_id = s.id and p.role::text = 'school_teacher'),
           'homework', (select count(*) from public.homework h where h.school_id = s.id),
           'year', (select y.name from public.school_years y where y.school_id = s.id and y.is_current),
           'sections', (select count(*) from public.school_sections c join public.school_years y on y.id = c.year_id and y.is_current where c.school_id = s.id),
           'roster', (select count(*) from public.school_roster r join public.school_sections c on c.id = r.section_id
                        join public.school_years y on y.id = c.year_id and y.is_current where r.school_id = s.id),
           'matched', (select count(*) from public.school_roster r join public.school_sections c on c.id = r.section_id
                        join public.school_years y on y.id = c.year_id and y.is_current where r.school_id = s.id and r.student_id is not null),
           'pending', (select count(*) from public.school_join_requests j where j.school_id = s.id and j.status = 'pending'),
           'exams', (select count(*) from public.school_exams e join public.school_years y on y.id = e.year_id and y.is_current where e.school_id = s.id),
           'att_taken', (select count(distinct a.section_id) from public.school_attendance a where a.school_id = s.id and a.on_date = v_today),
           'last_change', (select max(l.at) from public.school_change_log l where l.school_id = s.id),
           'admins', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'active', p.is_active) order by p.full_name), '[]'::jsonb)
                        from public.profiles p where p.school_id = s.id and p.role::text = 'school_admin')
         ) order by s.name), '[]'::jsonb) into v
    from public.schools s;
  return v;
end $$;
