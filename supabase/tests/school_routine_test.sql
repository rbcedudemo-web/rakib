-- =============================================================================
-- School LMS part 2: periods, routine, swaps, clashes, substitutes, attendance.
-- =============================================================================
\set ON_ERROR_STOP 1
begin;

create or replace function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'ok   %', label;
end $$;
create or replace function pg_temp.refused(stmt text, label text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok   % (refused: %)', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL: % (statement was allowed)', label;
end $$;
create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into auth.users (id, email, phone, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000f1', 'admin7@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000f2', null, '8801800000061', '{"role":"school_admin"}', '{"full_name":"প্রধান শিক্ষক"}'),
  ('00000000-0000-0000-0000-0000000000f3', null, '8801800000062', '{"role":"school_teacher"}', '{"full_name":"রিনা ম্যাডাম"}'),
  ('00000000-0000-0000-0000-0000000000f4', null, '8801800000063', '{"role":"school_teacher"}', '{"full_name":"করিম স্যার"}'),
  ('00000000-0000-0000-0000-0000000000f5', null, '8801800000064', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000f6', null, '8801800000065', '{"role":"school_teacher"}', '{"full_name":"শফিক স্যার"}');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon, service_role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
insert into ids values ('a', public.save_school(null, 'রুটিন স্কুল', null, true));
reset role;
update public.profiles set school_id = (select v from ids where k = 'a')
 where id in ('00000000-0000-0000-0000-0000000000f2', '00000000-0000-0000-0000-0000000000f3', '00000000-0000-0000-0000-0000000000f4', '00000000-0000-0000-0000-0000000000f6');

-- year, sections, roster
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select public.save_school_year('2027', '2027-01-01', '2027-12-31');
insert into ids values ('s9a', public.save_school_section(null, 9::smallint, 'ক', null, '00000000-0000-0000-0000-0000000000f3'));
insert into ids values ('s9b', public.save_school_section(null, 9::smallint, 'খ'));
select public.import_school_roster(jsonb_build_array(
  jsonb_build_object('class', 9, 'section', 'ক', 'roll', 1, 'name', 'তানিয়া'),
  jsonb_build_object('class', 9, 'section', 'ক', 'roll', 2, 'name', 'রাফি'),
  jsonb_build_object('class', 9, 'section', 'খ', 'roll', 1, 'name', 'সুমি')));

-- periods
select pg_temp.check((select public.seed_school_periods() = 8), 'the usual 8 periods are put in');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f3');
select pg_temp.refused($$select public.seed_school_periods()$$, 'a teacher cannot change the period times');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
reset role;
insert into ids values ('p1', (select id from public.school_periods where number = 1));
insert into ids values ('p2', (select id from public.school_periods where number = 2));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');

-- the routine: subject and teacher per cell. Sunday = 0.
select public.save_routine_cell((select v from ids where k = 's9a'), 0::smallint, (select v from ids where k = 'p1'), 'বাংলা ১ম পত্র', '00000000-0000-0000-0000-0000000000f3');
select public.save_routine_cell((select v from ids where k = 's9a'), 0::smallint, (select v from ids where k = 'p2'), 'গণিত', '00000000-0000-0000-0000-0000000000f4');
select pg_temp.refused($$select public.save_routine_cell((select v from ids where k = 's9a'), 5::smallint, (select v from ids where k = 'p1'), 'বাংলা')$$, 'Friday has no routine');
select pg_temp.refused($$select public.save_routine_cell((select v from ids where k = 's9a'), 0::smallint, (select v from ids where k = 'p1'), 'বাংলা', '00000000-0000-0000-0000-0000000000f1')$$, 'a teacher of another school cannot be put in');
select pg_temp.check((select jsonb_array_length(public.school_routine_week((select v from ids where k = 's9a')) -> 'cells') = 2), 'the week shows both periods');

-- the same teacher in two sections at the same time: red
select pg_temp.check((select not (c ->> 'clash')::boolean from jsonb_array_elements(public.school_routine_week((select v from ids where k = 's9a')) -> 'cells') c
  where c ->> 'subject' = 'বাংলা ১ম পত্র'), 'no clash while the teacher has one class');
select public.save_routine_cell((select v from ids where k = 's9b'), 0::smallint, (select v from ids where k = 'p1'), 'বাংলা ১ম পত্র', '00000000-0000-0000-0000-0000000000f3');
select pg_temp.check((select (c ->> 'clash')::boolean from jsonb_array_elements(public.school_routine_week((select v from ids where k = 's9b')) -> 'cells') c
  where c ->> 'subject' = 'বাংলা ১ম পত্র'), 'the same teacher at the same time is marked as a clash');

-- dragging swaps two cells
select public.swap_routine_cells((select v from ids where k = 's9a'), 0::smallint, (select v from ids where k = 'p1'), 0::smallint, (select v from ids where k = 'p2'));
select pg_temp.check((select (c ->> 'subject') = 'গণিত' from jsonb_array_elements(public.school_routine_week((select v from ids where k = 's9a')) -> 'cells') c
  where (c ->> 'period_id')::uuid = (select v from ids where k = 'p1')), 'dragging swapped the two periods');
select pg_temp.check((select (c ->> 'subject') = 'বাংলা ১ম পত্র' from jsonb_array_elements(public.school_routine_week((select v from ids where k = 's9a')) -> 'cells') c
  where (c ->> 'period_id')::uuid = (select v from ids where k = 'p2')), 'the other period moved too');
-- dragging onto an empty cell just moves it
select public.swap_routine_cells((select v from ids where k = 's9a'), 0::smallint, (select v from ids where k = 'p2'), 1::smallint, (select v from ids where k = 'p2'));
select pg_temp.check((select count(*) = 1 from jsonb_array_elements(public.school_routine_week((select v from ids where k = 's9a')) -> 'cells') c
  where (c ->> 'weekday')::int = 1), 'a cell can be dragged to another day');

-- the day view and substitutes
reset role;
insert into ids values ('r1', (select id from public.school_routine where section_id = (select v from ids where k = 's9a') and weekday = 0));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select pg_temp.check((select jsonb_array_length(public.school_day_routine(date '2027-01-03') -> 'rows') = 2), 'Sunday 3 Jan 2027 shows both sections');
select pg_temp.refused($$select public.set_substitute((select v from ids where k = 'r1'), date '2027-01-04')$$, 'a substitute must be on the same weekday as the class');
select pg_temp.check((select (public.free_teachers((select v from ids where k = 'r1'), date '2027-01-03') -> 0) is not null), 'the substitute list is shown');
select pg_temp.check((select bool_or((x ->> 'busy')::boolean) from jsonb_array_elements(public.free_teachers((select v from ids where k = 'r1'), date '2027-01-03')) x), 'a teacher who already has a class at that time is shown as busy');
select public.set_substitute((select v from ids where k = 'r1'), date '2027-01-03', '00000000-0000-0000-0000-0000000000f6');
select pg_temp.check((select (r ->> 'substitute')::boolean and r ->> 'teacher' = 'শফিক স্যার' and r ->> 'original_teacher' is not null
  from jsonb_array_elements(public.school_day_routine(date '2027-01-03', (select v from ids where k = 's9a')) -> 'rows') r), 'the day shows the substitute and whose class it was');
select pg_temp.check((select not (r ->> 'clash')::boolean from jsonb_array_elements(public.school_day_routine(date '2027-01-03', (select v from ids where k = 's9a')) -> 'rows') r), 'the substitute is free, so no alert');
select public.set_substitute((select v from ids where k = 'r1'), date '2027-01-03', '00000000-0000-0000-0000-0000000000f3');
select pg_temp.check((select (r ->> 'clash')::boolean from jsonb_array_elements(public.school_day_routine(date '2027-01-03', (select v from ids where k = 's9a')) -> 'rows') r), 'a busy substitute is marked red');
select public.set_substitute((select v from ids where k = 'r1'), date '2027-01-03', null, true, 'শিক্ষক ছুটিতে');
select pg_temp.check((select (r ->> 'cancelled')::boolean from jsonb_array_elements(public.school_day_routine(date '2027-01-03', (select v from ids where k = 's9a')) -> 'rows') r), 'a class can be dropped for one day');
select public.set_substitute((select v from ids where k = 'r1'), date '2027-01-03');
select pg_temp.check((select not (r ->> 'cancelled')::boolean from jsonb_array_elements(public.school_day_routine(date '2027-01-03', (select v from ids where k = 's9a')) -> 'rows') r), 'the one-day change can be taken back');

-- the month, with holidays
reset role;
insert into public.school_calendar (school_id, year_id, starts_on, ends_on, title, kind)
values ((select v from ids where k = 'a'), (select id from public.school_years where is_current), '2027-01-10', '2027-01-12', 'শীতকালীন ছুটি', 'holiday');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select pg_temp.check((select count(*) = 31 from jsonb_array_elements(public.school_routine_month((select v from ids where k = 's9a'), date '2027-01-01') -> 'days')), 'January has 31 days');
select pg_temp.check((select count(*) = 3 from jsonb_array_elements(public.school_routine_month((select v from ids where k = 's9a'), date '2027-01-01') -> 'days') d
  where d ->> 'holiday' is not null), 'the month marks the 3 holidays');

-- attendance: who may take it
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f4');
select pg_temp.check((select not (public.school_attendance_day((select v from ids where k = 's9a')) ->> 'may_take')::boolean), 'a teacher who is not the class teacher and has no last period may not take attendance');
select pg_temp.refused($$select public.save_attendance((select v from ids where k = 's9a'), null, '[]'::jsonb)$$, 'and saving is refused');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f3');
select pg_temp.check((select (public.school_attendance_day((select v from ids where k = 's9a')) ->> 'may_take')::boolean), 'the class teacher may take attendance');
select pg_temp.check((select public.save_attendance((select v from ids where k = 's9a'), null,
  (select jsonb_agg(jsonb_build_object('roster_id', (s ->> 'roster_id')::uuid, 'status', case when (s ->> 'roll')::int = 1 then 'present' else 'absent' end))
     from jsonb_array_elements(public.school_attendance_day((select v from ids where k = 's9a')) -> 'students') s)) = 2), 'the class teacher marks both students');
select pg_temp.check((select (s ->> 'status') = 'absent' from jsonb_array_elements(public.school_attendance_day((select v from ids where k = 's9a')) -> 'students') s
  where (s ->> 'roll')::int = 2), 'the marks are kept');
select pg_temp.refused($$select public.save_attendance((select v from ids where k = 's9a'), (now() + interval '2 days')::date, '[]'::jsonb)$$, 'attendance cannot be taken for a future day');
select pg_temp.check((select (x ->> 'present')::int = 1 and (x ->> 'students')::int = 2
  from jsonb_array_elements(public.school_attendance_today() -> 'sections') x where (x ->> 'section_id')::uuid = (select v from ids where k = 's9a')),
  'the dashboard counts 1 of 2 present');

-- the student sees their own routine and attendance
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f5');
select public.enroll_student('তানিয়া', 9::smallint, 'bangla', 'science');
select public.set_my_school((select v from ids where k = 'a'));
select public.request_school_match((select v from ids where k = 's9a'), 1);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select public.decide_school_join('00000000-0000-0000-0000-0000000000f5', true);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f5');
select pg_temp.check((select (public.my_school_routine() -> 'section' ->> 'name') = 'ক'
  and jsonb_array_length(public.my_school_routine() -> 'cells') > 0
  and jsonb_array_length(public.my_school_routine() -> 'periods') = 8), 'the student sees their own class routine');
select pg_temp.check((select jsonb_array_length(public.my_school_routine() -> 'attendance') = 1), 'the student sees their own attendance');
select pg_temp.refused($$select public.save_attendance((select v from ids where k = 's9a'), null, '[]'::jsonb)$$, 'a student cannot take attendance');
select pg_temp.refused($$select public.school_routine_week((select v from ids where k = 's9a'))$$, 'a student cannot open the school routine editor');

\echo 'school routine tests PASSED'
rollback;
