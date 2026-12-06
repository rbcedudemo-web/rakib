-- =============================================================================
-- Reports (D10): photos kept 30 days, results one year; download data.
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
create or replace function pg_temp.act_as_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into auth.users (id, email, phone, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000f1', 'admin3@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000f2', null, '8801800000021', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000f3', null, '8801800000022', '{}', '{}');
insert into public.lessons (id, subject_id, sequence, title, video_url, duration_seconds, is_published, status)
select '30000000-0000-0000-0000-000000000001', s.id, 1, 'রিপোর্ট পাঠ', 'https://youtu.be/demo', 600, true, 'ready'
  from public.subjects s where s.class_id = 9 and s.version = 'bangla' and s.code = 'bangla-1';
insert into public.questions (id, lesson_id, type, prompt, options, correct_index, model_answer) values
  ('30000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-000000000001', 'written', 'লিখুন', null, null, 'উত্তর');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select public.enroll_student('রিয়া', 9::smallint, 'bangla', 'science');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f3');
select public.enroll_student('সজীব', 9::smallint, 'bangla', 'science');
reset role;

-- f2: a fresh exam (2 days ago) and a 40-day-old exam with a photo; f3: a 400-day-old exam
insert into public.exam_attempts (id, student_id, lesson_id, attempt_date, attempt_no, question_ids, started_at, deadline_at, submitted_at, status, score, max_score) values
  ('31000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000f2', '30000000-0000-0000-0000-000000000001', current_date - 2, 1, '{}', now() - interval '2 days', now() - interval '2 days' + interval '15 minutes', now() - interval '2 days' + interval '10 minutes', 'submitted', 8, 10),
  ('31000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000f2', '30000000-0000-0000-0000-000000000001', current_date - 40, 1, '{}', now() - interval '40 days', now() - interval '40 days' + interval '15 minutes', now() - interval '40 days' + interval '10 minutes', 'submitted', 9, 10),
  ('31000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000f3', '30000000-0000-0000-0000-000000000001', current_date - 400, 1, '{}', now() - interval '400 days', now() - interval '400 days' + interval '15 minutes', now() - interval '400 days' + interval '10 minutes', 'submitted', 5, 10);
insert into public.attempt_answers (attempt_id, question_id, image_paths, marking_status, marks_awarded, ai_feedback) values
  ('31000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-0000000000a1', '{00000000-0000-0000-0000-0000000000f2/31000000-0000-0000-0000-000000000002/a.jpg}', 'teacher', 9, 'ভালো'),
  ('31000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000a1', '{00000000-0000-0000-0000-0000000000f2/31000000-0000-0000-0000-000000000001/b.jpg}', 'teacher', 8, null);

-- the window
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select pg_temp.check(public.report_keep_days() = 365, 'results are kept 365 days by default');
select pg_temp.check(public.photo_keep_days() = 30, 'photos are kept 30 days by default');
select pg_temp.check((select (public.my_report() -> 0 ->> 'attempts')::int = 2), 'the student report keeps a 40-day-old exam');
select pg_temp.check((select (public.my_report() -> 0 ->> 'best_score')::numeric = 9), 'its score still counts');
select pg_temp.check((select public.my_report() -> 0 ? 'first_at'), 'the report gives the first exam time');
select pg_temp.check((select jsonb_array_length(public.my_report_attempts()) = 2), 'the download lists both exams');
select pg_temp.check((select public.my_report_attempts() -> 0 ->> 'lesson_title' = 'রিপোর্ট পাঠ'), 'the download names the lesson');
select pg_temp.refused($$select public.purge_old_reports()$$, 'a student cannot run the clean-up');
select pg_temp.refused($$select public.old_report_photos()$$, 'a student cannot list old photos');
select pg_temp.refused($$select public.clear_old_report_photos('{x}')$$, 'a student cannot clear photos');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((select jsonb_array_length(public.lesson_results('30000000-0000-0000-0000-000000000001')) = 1), 'staff results leave out the student past one year');
select pg_temp.refused($$select public.purge_old_reports()$$, 'an admin user cannot run the clean-up from the browser');

-- the server clean-up
reset role;
set local role service_role;
select pg_temp.check((select public.old_report_photos() = array['00000000-0000-0000-0000-0000000000f2/31000000-0000-0000-0000-000000000002/a.jpg']), 'only photos older than 30 days are listed');
select pg_temp.check((select public.clear_old_report_photos(public.old_report_photos()) = 1), 'the old photo is forgotten');
select pg_temp.check((select image_paths = '{}' and marks_awarded = 9 and ai_feedback = 'ভালো' from public.attempt_answers where attempt_id = '31000000-0000-0000-0000-000000000002'), 'the old answer keeps its marks and feedback');
select pg_temp.check((select cardinality(image_paths) = 1 from public.attempt_answers where attempt_id = '31000000-0000-0000-0000-000000000001'), 'a fresh photo stays');
select pg_temp.check((select public.purge_old_reports() = 1), 'only the exam older than a year is deleted');
select pg_temp.check((select count(*) = 2 from public.exam_attempts where lesson_id = '30000000-0000-0000-0000-000000000001'), 'exams within the year stay');
select pg_temp.check((select public.purge_old_reports() = 0 and public.old_report_photos() = '{}'), 'running it again changes nothing');

-- the numbers follow the settings
reset role;
update public.settings set value = '7' where key = 'report_keep_days';
select pg_temp.check(public.report_keep_days() = 7, 'the number of days follows the setting');

reset role;
rollback;
\echo ALL REPORT TESTS PASSED
