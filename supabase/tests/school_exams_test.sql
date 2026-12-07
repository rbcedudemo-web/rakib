-- =============================================================================
-- School LMS part 3: exams, the exam routine, marks, GPA results, the grade table.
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
  ('00000000-0000-0000-0000-0000000000e1', 'admin8@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000e2', null, '8801800000071', '{"role":"school_admin"}', '{"full_name":"প্রধান শিক্ষক"}'),
  ('00000000-0000-0000-0000-0000000000e3', null, '8801800000072', '{"role":"school_teacher"}', '{"full_name":"রিনা ম্যাডাম"}'),
  ('00000000-0000-0000-0000-0000000000e4', null, '8801800000073', '{}', '{}');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon, service_role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
insert into ids values ('a', public.save_school(null, 'পরীক্ষা স্কুল', null, true));
reset role;
update public.profiles set school_id = (select v from ids where k = 'a')
 where id in ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e3');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select public.save_school_year('2027', '2027-01-01', '2027-12-31');
insert into ids values ('s9a', public.save_school_section(null, 9::smallint, 'ক', null, '00000000-0000-0000-0000-0000000000e3'));
select public.import_school_roster(jsonb_build_array(
  jsonb_build_object('class', 9, 'section', 'ক', 'roll', 1, 'name', 'তানিয়া'),
  jsonb_build_object('class', 9, 'section', 'ক', 'roll', 2, 'name', 'রাফি'),
  jsonb_build_object('class', 9, 'section', 'ক', 'roll', 3, 'name', 'জুয়েল')));

-- ------------------------------------------------------------- the exam ----
insert into ids values ('x1', public.save_school_exam(null, 'অর্ধ-বার্ষিক পরীক্ষা', date '2027-06-10', date '2027-06-20'));
select pg_temp.check((select (e ->> 'name') = 'অর্ধ-বার্ষিক পরীক্ষা' and not (e ->> 'published')::boolean
  from jsonb_array_elements(public.school_exams_list()) e), 'the exam is listed and is not published yet');
reset role;
select pg_temp.check((select count(*) = 1 from public.school_calendar
  where school_id = (select v from ids where k = 'a') and kind = 'exam'), 'the exam went onto the academic calendar');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select pg_temp.refused($$select public.save_school_exam(null, 'ভুল', date '2027-06-20', date '2027-06-10')$$, 'an exam cannot end before it starts');
select public.save_school_exam((select v from ids where k = 'x1'), 'অর্ধবার্ষিক পরীক্ষা', date '2027-06-11', date '2027-06-21');
reset role;
select pg_temp.check((select (title = 'অর্ধবার্ষিক পরীক্ষা' and starts_on = '2027-06-11') from public.school_calendar
  where school_id = (select v from ids where k = 'a') and kind = 'exam'), 'renaming the exam also fixes the calendar');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');

-- the grade table: the usual one is put in, and the school can change it
select pg_temp.check((select jsonb_array_length(public.school_grade_table()) = 7), 'the usual 7 grades are ready');
select pg_temp.check((select (g ->> 'point')::numeric = 5.00 from jsonb_array_elements(public.school_grade_table()) g
  where g ->> 'letter' = 'A+'), 'A+ is 5.00');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e3');
select pg_temp.refused($$select public.save_school_grades('[]'::jsonb)$$, 'a teacher cannot change the grade rules');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select pg_temp.check((select public.save_school_grades(jsonb_build_array(
  jsonb_build_object('letter', 'A+', 'min_percent', 80, 'point', 5),
  jsonb_build_object('letter', 'A', 'min_percent', 70, 'point', 4),
  jsonb_build_object('letter', 'B', 'min_percent', 50, 'point', 3),
  jsonb_build_object('letter', 'D', 'min_percent', 40, 'point', 1),
  jsonb_build_object('letter', 'F', 'min_percent', 0, 'point', 0))) = 5), 'the school writes its own grade table');
select pg_temp.check((select (public.grade_of((select v from ids where k = 'a'), 85::numeric) ->> 'letter') = 'A+'
  and (public.grade_of((select v from ids where k = 'a'), 45::numeric) ->> 'letter') = 'D'), 'the new table decides the letters');

-- ---------------------------------------------- papers = the exam routine ----
insert into ids values ('pb', public.save_exam_paper(null, (select v from ids where k = 'x1'), (select v from ids where k = 's9a'),
  'বাংলা', 100::smallint, 40::smallint, date '2027-06-11', time '10:00', '১০১'));
insert into ids values ('pm', public.save_exam_paper(null, (select v from ids where k = 'x1'), (select v from ids where k = 's9a'),
  'গণিত', 100::smallint, 40::smallint, date '2027-06-12', time '10:00', '১০১'));
select pg_temp.refused($$select public.save_exam_paper(null, (select v from ids where k = 'x1'), (select v from ids where k = 's9a'), 'ভুল', 50::smallint, 60::smallint)$$,
  'the pass mark cannot be above the full mark');
select pg_temp.check((select jsonb_array_length(public.school_exam_papers_list((select v from ids where k = 'x1'))) = 2), 'both papers are in the exam routine');
select pg_temp.check((select (p ->> 'room') = '১০১' and (p ->> 'on_date') = '2027-06-11' and (p ->> 'students')::int = 3
  from jsonb_array_elements(public.school_exam_papers_list((select v from ids where k = 'x1'))) p where p ->> 'subject' = 'বাংলা'),
  'the paper keeps its day, room and student count');

-- ----------------------------------------------------------------- marks ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e3');
select pg_temp.check((select jsonb_array_length(public.exam_paper_marks((select v from ids where k = 'pb')) -> 'students') = 3),
  'the mark sheet lists all 3 students');
select pg_temp.check((select public.save_exam_marks((select v from ids where k = 'pb'),
  (select jsonb_agg(jsonb_build_object('roster_id', (s ->> 'roster_id')::uuid,
     'marks', case (s ->> 'roll')::int when 1 then 90 when 2 then 65 else 30 end))
     from jsonb_array_elements(public.exam_paper_marks((select v from ids where k = 'pb')) -> 'students') s)) = 3),
  'the teacher puts in the Bangla marks');
select pg_temp.refused($$select public.save_exam_marks((select v from ids where k = 'pb'),
  (select jsonb_agg(jsonb_build_object('roster_id', (s ->> 'roster_id')::uuid, 'marks', 150))
     from jsonb_array_elements(public.exam_paper_marks((select v from ids where k = 'pb')) -> 'students') s))$$,
  'marks above the full mark are refused');
select pg_temp.check((select public.save_exam_marks((select v from ids where k = 'pm'),
  (select jsonb_agg(jsonb_build_object('roster_id', (s ->> 'roster_id')::uuid,
     'marks', case (s ->> 'roll')::int when 1 then 80 when 2 then 75 else null end,
     'absent', (s ->> 'roll')::int = 3))
     from jsonb_array_elements(public.exam_paper_marks((select v from ids where k = 'pm')) -> 'students') s)) = 3),
  'the maths marks go in, with one student absent');
select pg_temp.check((select (s ->> 'marks')::numeric = 90 from jsonb_array_elements(public.exam_paper_marks((select v from ids where k = 'pb')) -> 'students') s
  where (s ->> 'roll')::int = 1), 'the marks come back on the sheet');

-- ------------------------------------------------------------ the result ----
select pg_temp.check((select (r ->> 'got')::numeric = 170 and (r ->> 'full')::numeric = 200 and (r ->> 'percent')::numeric = 85.00
  and (r ->> 'grade') = 'A+' and (r ->> 'gpa')::numeric = 5.00 and (r ->> 'place')::int = 1
  from jsonb_array_elements(public.school_exam_result((select v from ids where k = 'x1'), (select v from ids where k = 's9a')) -> 'rows') r
  where (r ->> 'roll')::int = 1), 'the top student: 170/200, 85%, A+, GPA 5.00, first place');
select pg_temp.check((select (r ->> 'gpa')::numeric = 3.50 and (r ->> 'place')::int = 2 and not (r ->> 'failed')::boolean
  from jsonb_array_elements(public.school_exam_result((select v from ids where k = 'x1'), (select v from ids where k = 's9a')) -> 'rows') r
  where (r ->> 'roll')::int = 2), 'the second student: Bangla B and maths A gives GPA 3.50');
select pg_temp.check((select (r ->> 'failed')::boolean and (r ->> 'gpa')::numeric = 0 and (r ->> 'grade') = 'F'
  from jsonb_array_elements(public.school_exam_result((select v from ids where k = 'x1'), (select v from ids where k = 's9a')) -> 'rows') r
  where (r ->> 'roll')::int = 3), 'one failed subject means GPA 0 and F');
select pg_temp.check((select (r ->> 'place')::int = 3
  from jsonb_array_elements(public.school_exam_result((select v from ids where k = 'x1'), (select v from ids where k = 's9a')) -> 'rows') r
  where (r ->> 'roll')::int = 3), 'the failed student is placed last');
select pg_temp.check((select jsonb_array_length(r -> 'subjects') = 2
  from jsonb_array_elements(public.school_exam_result((select v from ids where k = 'x1'), (select v from ids where k = 's9a')) -> 'rows') r
  where (r ->> 'roll')::int = 1), 'the result card shows every subject');

-- a paper with marks cannot be thrown away with the exam
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select pg_temp.refused($$select public.delete_school_exam((select v from ids where k = 'x1'))$$, 'an exam with marks in it cannot be deleted');

-- ---------------------------------------------------- the student's side ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e4');
select public.enroll_student('তানিয়া', 9::smallint, 'bangla', 'science');
select public.set_my_school((select v from ids where k = 'a'));
select public.request_school_match((select v from ids where k = 's9a'), 1);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select public.decide_school_join('00000000-0000-0000-0000-0000000000e4', true);

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e4');
select pg_temp.check((select jsonb_array_length(public.my_exam_results()) = 0), 'before publishing, the student sees no result');
select pg_temp.refused($$select public.school_exam_result((select v from ids where k = 'x1'), (select v from ids where k = 's9a'))$$,
  'a student cannot open the whole class result sheet');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select public.publish_school_exam((select v from ids where k = 'x1'), true);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e4');
select pg_temp.check((select jsonb_array_length(public.my_exam_results()) = 1), 'once published the student sees the result');
select pg_temp.check((select (s ->> 'marks')::numeric = 90 and (s ->> 'pass')::boolean
  from jsonb_array_elements(public.my_exam_results() -> 0 -> 'subjects') s where s ->> 'subject' = 'বাংলা'),
  'the student sees their own Bangla mark only');
select pg_temp.check((select jsonb_array_length(public.my_exam_results() -> 0 -> 'routine') = 2), 'the student also sees the exam routine');

\echo 'school exams tests PASSED'
rollback;
