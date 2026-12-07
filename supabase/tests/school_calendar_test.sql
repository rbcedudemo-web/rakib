-- =============================================================================
-- School LMS part 4: academic calendar, notices, syllabus progress,
-- teacher attendance and leave.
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
  ('00000000-0000-0000-0000-0000000000c1', 'admin9@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000c2', null, '8801800000081', '{"role":"school_admin"}', '{"full_name":"প্রধান শিক্ষক"}'),
  ('00000000-0000-0000-0000-0000000000c3', null, '8801800000082', '{"role":"school_teacher"}', '{"full_name":"রিনা ম্যাডাম"}'),
  ('00000000-0000-0000-0000-0000000000c4', null, '8801800000083', '{}', '{}');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon, service_role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
insert into ids values ('a', public.save_school(null, 'ক্যালেন্ডার স্কুল', null, true));
reset role;
update public.profiles set school_id = (select v from ids where k = 'a')
 where id in ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c3');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select public.save_school_year('2027', '2027-01-01', '2027-12-31');
insert into ids values ('s9a', public.save_school_section(null, 9::smallint, 'ক', null, '00000000-0000-0000-0000-0000000000c3'));
select public.import_school_roster(jsonb_build_array(
  jsonb_build_object('class', 9, 'section', 'ক', 'roll', 1, 'name', 'তানিয়া')));

-- ------------------------------------------------------ academic calendar ----
insert into ids values ('h1', public.save_school_calendar(null, 'শীতকালীন ছুটি', date '2027-01-10', date '2027-01-12'));
select pg_temp.check((select (c ->> 'days')::int = 3 and (c ->> 'kind') = 'holiday'
  from jsonb_array_elements(public.school_calendar_list()) c where c ->> 'title' = 'শীতকালীন ছুটি'), 'the holiday is 3 days long');
select pg_temp.refused($$select public.save_school_calendar(null, 'ভুল', date '2027-02-10', date '2027-02-01')$$, 'a holiday cannot end before it starts');
select public.save_school_calendar((select v from ids where k = 'h1'), 'শীতকালীন ছুটি', date '2027-01-10', date '2027-01-14');
select pg_temp.check((select (c ->> 'days')::int = 5 from jsonb_array_elements(public.school_calendar_list()) c
  where c ->> 'title' = 'শীতকালীন ছুটি'), 'the holiday can be made longer');
select pg_temp.check((select count(*) = 5 from jsonb_array_elements(public.school_routine_month((select v from ids where k = 's9a'), date '2027-01-01') -> 'days') d
  where d ->> 'holiday' is not null), 'the routine month shows the 5 holidays');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select pg_temp.refused($$select public.save_school_calendar(null, 'ছুটি', date '2027-03-01', date '2027-03-02')$$, 'a teacher cannot put a holiday in');

-- --------------------------------------------------------------- notices ----
select pg_temp.check((select public.save_school_notice(null, 'ক্লাস বন্ধ', 'আগামীকাল ক্লাস বন্ধ থাকবে।') is not null), 'a teacher can write a notice');
select public.save_school_notice(null, 'শিক্ষক সভা', 'শুক্রবার সকাল ১০টায় সভা।', null, null, true);
insert into ids values ('n9', public.save_school_notice(null, 'নবম শ্রেণির পরীক্ষা', 'সোমবার পরীক্ষা।', 9::smallint));
select pg_temp.check((select jsonb_array_length(public.school_notices_list()) = 3), 'the school sees all 3 notices');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select public.delete_school_notice((select v from ids where k = 'n9'));
select pg_temp.check((select jsonb_array_length(public.school_notices_list()) = 2), 'a notice can be taken down');

-- ------------------------------------------------------ syllabus progress ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check((select public.save_syllabus_plan((select v from ids where k = 's9a'), 'বাংলা', jsonb_build_array(
  jsonb_build_object('chapter', 'অধ্যায় ১', 'planned_on', '2027-02-01'),
  jsonb_build_object('chapter', 'অধ্যায় ২', 'planned_on', '2027-03-01'),
  jsonb_build_object('chapter', 'অধ্যায় ৩'))) = 3), 'the Bangla syllabus is put in');
select pg_temp.check((select (x ->> 'total')::int = 3 and (x ->> 'done')::int = 0
  from jsonb_array_elements(public.school_syllabus_list((select v from ids where k = 's9a'))) x
  where x ->> 'subject' = 'বাংলা'), 'nothing is finished yet');
reset role;
insert into ids values ('c1', (select id from public.school_syllabus where chapter = 'অধ্যায় ১'));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select public.mark_syllabus_done((select v from ids where k = 'c1'), true, 'ক্লাসে শেষ হয়েছে');
select pg_temp.check((select (x ->> 'done')::int = 1
  from jsonb_array_elements(public.school_syllabus_list((select v from ids where k = 's9a'))) x
  where x ->> 'subject' = 'বাংলা'), 'one chapter is marked finished');
select pg_temp.check((select (c ->> 'teacher') = 'রিনা ম্যাডাম' and (c ->> 'done_on') is not null
  from jsonb_array_elements(public.school_syllabus_list((select v from ids where k = 's9a'))) x,
       jsonb_array_elements(x -> 'chapters') c where c ->> 'chapter' = 'অধ্যায় ১'), 'it keeps who finished it and when');
select public.mark_syllabus_done((select v from ids where k = 'c1'), false);
select pg_temp.check((select (x ->> 'done')::int = 0
  from jsonb_array_elements(public.school_syllabus_list((select v from ids where k = 's9a'))) x
  where x ->> 'subject' = 'বাংলা'), 'the tick can be taken back');

-- -------------------------------------------- teacher attendance and leave ----
select pg_temp.check((select not (public.school_staff_day() ->> 'may_take')::boolean), 'a teacher cannot take the staff attendance');
select pg_temp.refused($$select public.save_staff_attendance(null, '[]'::jsonb)$$, 'and saving it is refused');
select pg_temp.check((select jsonb_array_length(public.school_staff_day() -> 'teachers') = 2), 'both staff members are listed');
insert into ids values ('l1', public.ask_leave((now() + interval '3 days')::date, (now() + interval '4 days')::date, 'পারিবারিক কাজ'));
select pg_temp.refused($$select public.ask_leave((now() + interval '3 days')::date, (now() - interval '3 days')::date, 'ভুল')$$, 'leave cannot end before it starts');
select pg_temp.check((select (l ->> 'days')::int = 2 and (l ->> 'status') = 'pending' and (l ->> 'mine')::boolean
  from jsonb_array_elements(public.school_leaves_list()) l), 'the teacher sees their own 2-day request');
select pg_temp.refused($$select public.decide_leave((select v from ids where k = 'l1'), true)$$, 'a teacher cannot approve their own leave');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check((select (public.school_staff_day() ->> 'may_take')::boolean), 'the school admin takes the staff attendance');
select pg_temp.check((select public.save_staff_attendance(null,
  jsonb_build_array(jsonb_build_object('teacher_id', '00000000-0000-0000-0000-0000000000c3', 'status', 'late', 'note', 'দেরিতে এসেছেন'))) = 1),
  'one teacher is marked late');
select pg_temp.check((select (x ->> 'status') = 'late' and (x ->> 'marked')::boolean
  from jsonb_array_elements(public.school_staff_day() -> 'teachers') x
  where (x ->> 'id')::uuid = '00000000-0000-0000-0000-0000000000c3'), 'the mark is kept');
select pg_temp.refused($$select public.save_staff_attendance((now() + interval '2 days')::date, '[]'::jsonb)$$, 'staff attendance cannot be taken for a future day');
select public.decide_leave((select v from ids where k = 'l1'), true);
select pg_temp.check((select (l ->> 'status') = 'approved' from jsonb_array_elements(public.school_leaves_list()) l), 'the head teacher approves the leave');
select pg_temp.check((select (x ->> 'on_leave')::boolean
  from jsonb_array_elements(public.school_staff_day((now() + interval '3 days')::date) -> 'teachers') x
  where (x ->> 'id')::uuid = '00000000-0000-0000-0000-0000000000c3'), 'those days show as leave on the attendance');
reset role;
select pg_temp.check((select count(*) = 2 from public.school_staff_days where status = 'leave'), 'both leave days were written in');

-- ---------------------------------------------------- the student's side ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
select public.enroll_student('তানিয়া', 9::smallint, 'bangla', 'science');
select public.set_my_school((select v from ids where k = 'a'));
select public.request_school_match((select v from ids where k = 's9a'), 1);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select public.decide_school_join('00000000-0000-0000-0000-0000000000c4', true);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check((select jsonb_array_length(public.my_school_notices() -> 'notices') = 1), 'the student sees the notice for everyone, not the staff one');
select pg_temp.check((select (public.my_school_notices() -> 'notices' -> 0 ->> 'title') = 'ক্লাস বন্ধ'), 'and it is the right notice');
select pg_temp.refused($$select public.school_notices_list()$$, 'a student cannot open the school notice board editor');
select pg_temp.refused($$select public.school_staff_day()$$, 'a student cannot see the teachers'' attendance');

\echo 'school calendar tests PASSED'
rollback;
