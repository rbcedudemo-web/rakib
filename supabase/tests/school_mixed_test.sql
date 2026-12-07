-- =============================================================================
-- School LMS: mixed sections (science, business and humanities in one section).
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
  ('00000000-0000-0000-0000-0000000000d1', 'admin9@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000d2', null, '8801800000081', '{"role":"school_admin"}', '{"full_name":"প্রধান শিক্ষক"}'),
  ('00000000-0000-0000-0000-0000000000d3', null, '8801800000082', '{"role":"school_teacher"}', '{"full_name":"পদার্থ স্যার"}'),
  ('00000000-0000-0000-0000-0000000000d4', null, '8801800000083', '{"role":"school_teacher"}', '{"full_name":"হিসাব স্যার"}'),
  ('00000000-0000-0000-0000-0000000000d5', null, '8801800000084', '{"role":"school_teacher"}', '{"full_name":"বাংলা ম্যাডাম"}'),
  ('00000000-0000-0000-0000-0000000000d6', null, '8801800000085', '{}', '{}');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon, service_role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
insert into ids values ('a', public.save_school(null, 'মিশ্র স্কুল', null, true));
reset role;
update public.profiles set school_id = (select v from ids where k = 'a')
 where id in ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d3',
              '00000000-0000-0000-0000-0000000000d4', '00000000-0000-0000-0000-0000000000d5');

-- ---------------------------------------------------- sections and roster ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select public.save_school_year('2027', '2027-01-01', '2027-12-31');
insert into ids values ('s6', public.save_school_section(null, 6::smallint, 'বালক'));
-- the Excel file: the "বালক" section of class 9 has students of all three groups
select public.import_school_roster(jsonb_build_array(
  jsonb_build_object('class', 9, 'section', 'বালক', 'roll', 1, 'name', 'রাফি', 'group', 'science'),
  jsonb_build_object('class', 9, 'section', 'বালক', 'roll', 2, 'name', 'সাকিব', 'group', 'commerce'),
  jsonb_build_object('class', 9, 'section', 'বালক', 'roll', 3, 'name', 'নাঈম', 'group', 'arts'),
  jsonb_build_object('class', 9, 'section', 'বালক', 'roll', 4, 'name', 'তামিম', 'group', 'science'),
  jsonb_build_object('class', 6, 'section', 'বালক', 'roll', 1, 'name', 'অনিক', 'group', 'science')));
reset role;
insert into ids values ('s9', (select id from public.school_sections where class_id = 9 and name = 'বালক'));
select pg_temp.check((select group_code is null from public.school_sections where id = (select v from ids where k = 's9')),
  'students of two groups in one section make it a mixed section');
select pg_temp.check((select count(*) = 4 from public.school_roster where section_id = (select v from ids where k = 's9') and group_code is not null),
  'every student keeps their own group, the first one too');
select pg_temp.check((select group_code is null from public.school_roster where name = 'অনিক'), 'class 6 has no groups');
insert into ids values ('r_sci', (select id from public.school_roster where name = 'রাফি'));
insert into ids values ('r_com', (select id from public.school_roster where name = 'সাকিব'));
insert into ids values ('r_art', (select id from public.school_roster where name = 'নাঈম'));
insert into ids values ('r_six', (select id from public.school_roster where name = 'অনিক'));
insert into ids values ('r_sci2', (select id from public.school_roster where name = 'তামিম'));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.check((select count(*) = 4 from jsonb_array_elements(public.school_roster_list((select v from ids where k = 's9'))) r
  where (r ->> 'mixed')::boolean and r ->> 'group_code' is not null), 'the roster shows each student''s group in a mixed section');
select public.set_roster_group((select v from ids where k = 'r_art'), 'commerce');
select public.set_roster_group((select v from ids where k = 'r_art'), 'arts');
select pg_temp.refused($$select public.set_roster_group((select v from ids where k = 'r_six'), 'science')$$,
  'a class 6 student cannot be given a group');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d3');
select pg_temp.refused($$select public.set_roster_group((select v from ids where k = 'r_art'), 'science')$$, 'a teacher cannot change a student''s group');

-- --------------------------------------------------------------- routine ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select public.seed_school_periods();
reset role;
insert into ids values ('p1', (select id from public.school_periods where number = 1));
insert into ids values ('p2', (select id from public.school_periods where number = 2));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
-- period 1: Bangla for the whole section; period 2: split by group
select public.save_routine_cell((select v from ids where k = 's9'), 0::smallint, (select v from ids where k = 'p1'), 'বাংলা', '00000000-0000-0000-0000-0000000000d5');
select public.save_routine_cell((select v from ids where k = 's9'), 0::smallint, (select v from ids where k = 'p2'), 'পদার্থবিজ্ঞান', '00000000-0000-0000-0000-0000000000d3', '৩০১', 'science');
select public.save_routine_cell((select v from ids where k = 's9'), 0::smallint, (select v from ids where k = 'p2'), 'হিসাববিজ্ঞান', '00000000-0000-0000-0000-0000000000d4', '৩০২', 'commerce');
select public.save_routine_cell((select v from ids where k = 's9'), 0::smallint, (select v from ids where k = 'p2'), 'ইতিহাস', '00000000-0000-0000-0000-0000000000d5', '৩০৩', 'arts');
select pg_temp.check((select count(*) = 4 from jsonb_array_elements(public.school_routine_week((select v from ids where k = 's9')) -> 'cells')),
  'one whole-section period and three group lines in the next');
select pg_temp.check((select bool_and(not (c ->> 'clash')::boolean) from jsonb_array_elements(public.school_routine_week((select v from ids where k = 's9')) -> 'cells') c),
  'three teachers at the same time in one section is no clash');
select pg_temp.check((select (public.school_routine_week((select v from ids where k = 's9')) -> 'section' ->> 'mixed')::boolean), 'the week knows the section is mixed');
select pg_temp.refused($$select public.save_routine_cell((select v from ids where k = 's6'), 0::smallint, (select v from ids where k = 'p2'), 'বিজ্ঞান', null, null, 'science')$$,
  'class 6 periods cannot be split by group');
-- the same teacher in two group lines of the same period is still a clash
select public.save_routine_cell((select v from ids where k = 's9'), 0::smallint, (select v from ids where k = 'p2'), 'হিসাববিজ্ঞান', '00000000-0000-0000-0000-0000000000d3', '৩০২', 'commerce');
select pg_temp.check((select count(*) = 2 from jsonb_array_elements(public.school_routine_week((select v from ids where k = 's9')) -> 'cells') c where (c ->> 'clash')::boolean),
  'one teacher in two groups at once is marked red');
select public.save_routine_cell((select v from ids where k = 's9'), 0::smallint, (select v from ids where k = 'p2'), 'হিসাববিজ্ঞান', '00000000-0000-0000-0000-0000000000d4', '৩০২', 'commerce');
select pg_temp.check((select (d ->> 'periods')::int = 2 from jsonb_array_elements(public.school_routine_month((select v from ids where k = 's9'), date '2027-01-01') -> 'days') d
  where d ->> 'date' = '2027-01-03'), 'a split period still counts as one period of the day');
-- dragging the split period moves all three lines
select public.swap_routine_cells((select v from ids where k = 's9'), 0::smallint, (select v from ids where k = 'p2'), 0::smallint, (select v from ids where k = 'p1'));
reset role;
select pg_temp.check((select count(*) = 3 from public.school_routine where section_id = (select v from ids where k = 's9') and period_id = (select v from ids where k = 'p1') and group_code is not null)
  and (select count(*) = 1 from public.school_routine where section_id = (select v from ids where k = 's9') and period_id = (select v from ids where k = 'p2') and group_code is null),
  'dragging a split period moves all its group lines');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
-- a whole-section subject over a split period replaces the group lines
select public.save_routine_cell((select v from ids where k = 's9'), 1::smallint, (select v from ids where k = 'p1'), 'রসায়ন', '00000000-0000-0000-0000-0000000000d3', null, 'science');
select public.save_routine_cell((select v from ids where k = 's9'), 1::smallint, (select v from ids where k = 'p1'), 'ইংরেজি', '00000000-0000-0000-0000-0000000000d5');
reset role;
select pg_temp.check((select count(*) = 1 from public.school_routine where section_id = (select v from ids where k = 's9') and weekday = 1),
  'a cell is either for the whole section or split, never both');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select public.save_routine_cell((select v from ids where k = 's9'), 1::smallint, (select v from ids where k = 'p1'), '');

-- the student: sees whole-section periods and their own group only
reset role;
insert into ids values ('subj', (select id from public.subjects where class_id = 9 and group_code is null order by sort limit 1));
insert into public.subjects (class_id, version, group_code, code, name_bn, name_en, sort)
values (9, 'bangla', 'commerce', 'test-acc-9', 'হিসাববিজ্ঞান', 'Accounting', 990);
insert into ids values ('acc', (select id from public.subjects where code = 'test-acc-9'));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select public.enroll_student('সাকিব', 9::smallint, 'bangla', 'commerce');
select public.set_my_school((select v from ids where k = 'a'));
select public.request_school_match((select v from ids where k = 's9'), 2);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select public.decide_school_join('00000000-0000-0000-0000-0000000000d6', true);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select pg_temp.check((select array_agg(c ->> 'subject' order by c ->> 'subject') = array['বাংলা', 'হিসাববিজ্ঞান']
  from jsonb_array_elements(public.my_school_routine() -> 'cells') c), 'a business student sees Bangla and accounting, not physics or history');

-- -------------------------------------------------------------- homework ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
insert into ids values ('hw_acc', public.give_homework(jsonb_build_object('class_id', 9, 'subject_id', (select v from ids where k = 'acc'),
  'title', 'জাবেদা', 'due_at', now() + interval '2 days', 'total', 10)));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d3');
insert into ids values ('hw_phy', public.give_homework(jsonb_build_object('class_id', 9, 'subject', 'পদার্থবিজ্ঞান',
  'title', 'গতি', 'due_at', now() + interval '2 days', 'total', 10)));
reset role;
update public.homework set group_code = 'science' where id = (select v from ids where k = 'hw_phy');
select pg_temp.check((select group_code = 'commerce' from public.homework where id = (select v from ids where k = 'hw_acc')),
  'homework on a group subject is for that group');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select pg_temp.check((select array_agg(h ->> 'title') = array['জাবেদা'] from jsonb_array_elements(public.my_homework()) h),
  'the business student gets the accounting homework and not the science one');

-- ------------------------------------------------------------------ exams ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
insert into ids values ('x', public.save_school_exam(null, 'অর্ধ-বার্ষিক', date '2027-06-10', date '2027-06-20'));
insert into ids values ('pb', public.save_exam_paper(null, (select v from ids where k = 'x'), (select v from ids where k = 's9'), 'বাংলা', 100::smallint, 33::smallint, date '2027-06-10'));
insert into ids values ('pp', public.save_exam_paper(null, (select v from ids where k = 'x'), (select v from ids where k = 's9'), 'পদার্থবিজ্ঞান', 100::smallint, 33::smallint, date '2027-06-12', null, null, 'science'));
insert into ids values ('pa', public.save_exam_paper(null, (select v from ids where k = 'x'), (select v from ids where k = 's9'), 'হিসাববিজ্ঞান', 100::smallint, 33::smallint, date '2027-06-12', null, null, 'commerce'));
select pg_temp.refused($$select public.save_exam_paper(null, (select v from ids where k = 'x'), (select v from ids where k = 's6'), 'বিজ্ঞান', 100::smallint, 33::smallint, null, null, null, 'science')$$,
  'class 6 papers cannot be for one group');
select pg_temp.check((select (p ->> 'students')::int = 4 from jsonb_array_elements(public.school_exam_papers_list((select v from ids where k = 'x'))) p where p ->> 'subject' = 'বাংলা')
  and (select (p ->> 'students')::int = 2 from jsonb_array_elements(public.school_exam_papers_list((select v from ids where k = 'x'))) p where p ->> 'subject' = 'পদার্থবিজ্ঞান'),
  'the Bangla paper has the whole section, physics only the 2 science students');
select pg_temp.check((select jsonb_array_length(public.exam_paper_marks((select v from ids where k = 'pa')) -> 'students') = 1),
  'the accounting marks sheet lists only the business student');
-- marks for someone of another group are skipped
select pg_temp.check((select public.save_exam_marks((select v from ids where k = 'pa'), jsonb_build_array(
  jsonb_build_object('roster_id', (select v from ids where k = 'r_com'), 'marks', 70),
  jsonb_build_object('roster_id', (select v from ids where k = 'r_sci'), 'marks', 90))) = 1), 'marks for a student of another group are not saved');
select public.save_exam_marks((select v from ids where k = 'pb'), (select jsonb_agg(jsonb_build_object('roster_id', v, 'marks', 60))
  from ids where k in ('r_sci', 'r_com', 'r_art', 'r_sci2')));
select public.save_exam_marks((select v from ids where k = 'pp'), jsonb_build_array(
  jsonb_build_object('roster_id', (select v from ids where k = 'r_sci'), 'marks', 80),
  jsonb_build_object('roster_id', (select v from ids where k = 'r_sci2'), 'marks', 20)));
select pg_temp.check((select (r ->> 'full')::int = 200 and jsonb_array_length(r -> 'subjects') = 2 and not (r ->> 'failed')::boolean
  from jsonb_array_elements(public.school_exam_result((select v from ids where k = 'x'), (select v from ids where k = 's9')) -> 'rows') r where r ->> 'name' = 'সাকিব'),
  'the business student''s result counts Bangla and accounting only');
select pg_temp.check((select (r ->> 'full')::int = 100 from jsonb_array_elements(public.school_exam_result((select v from ids where k = 'x'), (select v from ids where k = 's9')) -> 'rows') r where r ->> 'name' = 'নাঈম'),
  'a humanities student with no group paper is out of Bangla only');
select pg_temp.check((select (r ->> 'failed')::boolean from jsonb_array_elements(public.school_exam_result((select v from ids where k = 'x'), (select v from ids where k = 's9')) -> 'rows') r where r ->> 'name' = 'তামিম'),
  'failing physics fails the science student');
select public.publish_school_exam((select v from ids where k = 'x'), true);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select pg_temp.check((select array_agg(s ->> 'subject' order by s ->> 'subject') = array['বাংলা', 'হিসাববিজ্ঞান']
  from jsonb_array_elements(public.my_exam_results() -> 0 -> 'subjects') s), 'the student''s own result has only their papers');

-- ------------------------------------------------ both ways: by hand ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
insert into ids values ('new', public.save_roster_row(null, (select v from ids where k = 's9'), 10, 'ফাহিম', 'arts', array['8801711000999']));
select pg_temp.check((select count(*) = 1 from jsonb_array_elements(public.school_roster_list((select v from ids where k = 's9'))) r
  where r ->> 'name' = 'ফাহিম' and r ->> 'group_code' = 'arts'), 'one student can be added by hand, with a group');
select public.save_roster_row((select v from ids where k = 'new'), (select v from ids where k = 's9'), 11, 'ফাহিম হাসান', 'commerce', '{}');
select pg_temp.check((select count(*) = 1 from jsonb_array_elements(public.school_roster_list((select v from ids where k = 's9'))) r
  where r ->> 'name' = 'ফাহিম হাসান' and (r ->> 'roll')::int = 11), 'a student''s name and roll can be changed by hand');
select pg_temp.refused($$select public.save_roster_row(null, (select v from ids where k = 's9'), 1, 'দ্বিতীয় রাফি')$$, 'two students cannot share a roll');
select pg_temp.refused($$select public.save_roster_row(null, (select v from ids where k = 's6'), 5, 'কেউ', 'science')$$, 'class 6 students get no group');

-- ------------------------------------------------ both ways: from Excel ----
select pg_temp.check((select (x ->> 'cells')::int = 3 and jsonb_array_length(x -> 'unknown_teachers') = 1 and jsonb_array_length(x -> 'missing_sections') = 1
  from public.import_school_routine(jsonb_build_array(
    jsonb_build_object('class', 6, 'section', 'বালক', 'weekday', 6, 'period', 1, 'subject', 'বাংলা', 'teacher', ' বাংলা  ম্যাডাম ', 'room', '১০১'),
    jsonb_build_object('class', 6, 'section', 'বালক', 'weekday', 6, 'period', 2, 'subject', 'গণিত', 'teacher', 'অচেনা স্যার'),
    jsonb_build_object('class', 9, 'section', 'বালক', 'weekday', 2, 'period', 1, 'subject', 'হিসাববিজ্ঞান', 'teacher', 'হিসাব স্যার', 'group', 'commerce'),
    jsonb_build_object('class', 7, 'section', 'ক', 'weekday', 6, 'period', 1, 'subject', 'বাংলা'))) x),
  'the routine file is placed; an unknown teacher and a missing section are reported');
reset role;
select pg_temp.check((select teacher_id = '00000000-0000-0000-0000-0000000000d5' from public.school_routine
  where section_id = (select v from ids where k = 's6') and subject = 'বাংলা'), 'a teacher is found by name even with extra spaces');
select pg_temp.check((select count(*) = 1 from public.school_routine where section_id = (select v from ids where k = 's9')),
  'importing a section replaces its whole week');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.check((select (x ->> 'added')::int = 2 from public.import_school_calendar(jsonb_build_array(
  jsonb_build_object('title', 'শহীদ দিবস', 'starts', '2027-02-21', 'ends', '2027-02-21', 'kind', 'holiday'),
  jsonb_build_object('title', 'ক্রীড়া', 'starts', '2027-01-28', 'kind', 'event'),
  jsonb_build_object('title', 'ভুল', 'starts', '2027-03-05', 'ends', '2027-03-01'))) x), 'the calendar file adds its good lines');
select pg_temp.check((select (x ->> 'already')::int = 1 from public.import_school_calendar(jsonb_build_array(
  jsonb_build_object('title', 'শহীদ দিবস', 'starts', '2027-02-21'))) x), 'the same holiday is not added twice');
insert into ids values ('x2', public.save_school_exam(null, 'বার্ষিক', date '2027-11-10', date '2027-11-20'));
select pg_temp.check((select (x ->> 'added')::int = 3 from public.import_exam_papers((select v from ids where k = 'x2'), jsonb_build_array(
  jsonb_build_object('class', 9, 'section', 'বালক', 'subject', 'বাংলা', 'full', 100, 'pass', 33, 'date', '2027-11-10', 'time', '10:00'),
  jsonb_build_object('class', 9, 'section', 'বালক', 'subject', 'হিসাববিজ্ঞান', 'group', 'commerce'),
  jsonb_build_object('class', 9, 'section', 'বালক', 'subject', 'পদার্থবিজ্ঞান', 'group', 'science'),
  jsonb_build_object('class', 8, 'section', 'নেই', 'subject', 'বাংলা'))) x), 'the exam routine file adds the papers it can place');
select pg_temp.check((select (x ->> 'saved')::int = 3 and jsonb_array_length(x -> 'unknown_subjects') = 1 and jsonb_array_length(x -> 'unknown_rolls') = 1
  from public.import_exam_marks((select v from ids where k = 'x2'), (select v from ids where k = 's9'), jsonb_build_array(
    jsonb_build_object('roll', 2, 'subject', 'বাংলা', 'marks', 70),
    jsonb_build_object('roll', 2, 'subject', 'হিসাববিজ্ঞান', 'marks', 80),
    jsonb_build_object('roll', 1, 'subject', 'পদার্থবিজ্ঞান', 'absent', true),
    jsonb_build_object('roll', 1, 'subject', 'হিসাববিজ্ঞান', 'marks', 50),
    jsonb_build_object('roll', 2, 'subject', 'চারুকলা', 'marks', 50),
    jsonb_build_object('roll', 99, 'subject', 'বাংলা', 'marks', 50))) x),
  'the marks file saves each student''s own papers and reports unknown subjects and rolls');

-- ------------------------------------------------ tick several, delete together ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.check((select public.school_bulk_delete('paper', array(select (p ->> 'id')::uuid from jsonb_array_elements(public.school_exam_papers_list((select v from ids where k = 'x2'))) p
  where p ->> 'subject' in ('পদার্থবিজ্ঞান', 'হিসাববিজ্ঞান'))) = 2), 'two exam papers are deleted together');
select pg_temp.check((select public.school_bulk_delete('calendar', array(select (e ->> 'id')::uuid from jsonb_array_elements(public.school_calendar_list()) e
  where e ->> 'title' in ('শহীদ দিবস', 'ক্রীড়া'))) = 2), 'two calendar days are deleted together');
select pg_temp.check((select public.school_bulk_delete('roster', array[(select v from ids where k = 'new')]) = 1), 'a ticked student line is deleted');
select pg_temp.check((select public.clear_routine_week((select v from ids where k = 's6')) >= 1), 'a section''s whole week can be emptied');
select pg_temp.refused($$select public.school_bulk_delete('roster', array[gen_random_uuid()])$$, 'a line from no school of ours is refused');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d5');
select pg_temp.refused($$select public.clear_routine_week((select v from ids where k = 's9'))$$, 'a teacher cannot empty the routine');

-- ------------------------------------------------ two shifts, own period times ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select public.set_section_shift((select v from ids where k = 's9'), 'morning');
select pg_temp.check((select public.section_period_shift((select v from ids where k = 's9')) is null),
  'a morning section keeps the shared periods until the morning periods are made');
select pg_temp.check((select public.seed_school_periods('morning') = 7), 'the usual morning periods are put in');
select pg_temp.check((select (w -> 'periods' -> 0 ->> 'starts_at') = '07:30:00' and jsonb_array_length(w -> 'periods') = 7
  from public.school_routine_week((select v from ids where k = 's9')) w), 'the morning section shows the morning times');
reset role;
select pg_temp.check((select count(*) = 1 and bool_and(p.shift = 'morning') from public.school_routine r join public.school_periods p on p.id = r.period_id
  where r.section_id = (select v from ids where k = 's9')), 'the morning section''s routine moved onto the morning periods');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.check((select (w -> 'periods' -> 0 ->> 'starts_at') = '10:00:00' and jsonb_array_length(w -> 'periods') = 8
  from public.school_routine_week((select v from ids where k = 's6')) w), 'a section without a shift keeps the shared times');
select pg_temp.check((select public.school_setup() -> 'period_shifts' = '["morning"]'::jsonb), 'the setup tells which shifts have their own times');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select pg_temp.check((select (public.my_school_routine() -> 'periods' -> 0 ->> 'starts_at') = '07:30:00'), 'the student sees the morning times');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.check((select public.set_section_shifts(jsonb_build_array(
  jsonb_build_object('class', 9, 'section', 'বালক', 'shift', 'day'),
  jsonb_build_object('class', 8, 'section', 'নেই', 'shift', 'day'))) = 1), 'the student file sets the shift of the sections it names');
reset role;
select pg_temp.check((select count(*) = 1 and bool_and(p.shift is null) from public.school_routine r join public.school_periods p on p.id = r.period_id
  where r.section_id = (select v from ids where k = 's9')), 'a day section with no day times goes back to the shared periods, routine and all');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.check((select public.seed_school_periods('day') = 7), 'the usual day periods are put in');
select pg_temp.check((select public.section_period_shift((select v from ids where k = 's9')) = 'day'), 'the day section uses the day periods');
select public.save_school_periods(jsonb_build_array(jsonb_build_object('number', 1, 'starts_at', '12:00', 'ends_at', '12:40')), 'day');
reset role;
select pg_temp.check((select count(*) filter (where shift = 'morning') = 7 and count(*) filter (where shift = 'day') = 1 from public.school_periods),
  'saving the day times leaves the morning times alone');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select pg_temp.refused($$select public.set_section_shift((select v from ids where k = 's9'), 'night')$$, 'an unknown shift is refused');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d5');
select pg_temp.refused($$select public.set_section_shift((select v from ids where k = 's9'), 'morning')$$, 'a teacher cannot change a section''s shift');
select pg_temp.refused($$select public.seed_school_periods('morning')$$, 'a teacher cannot change the morning times');

\echo 'school mixed section tests PASSED'
rollback;
