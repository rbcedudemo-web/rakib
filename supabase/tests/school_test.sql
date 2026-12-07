-- =============================================================================
-- School LMS (D11): schools, school admin and teacher, homework and marks.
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
  ('00000000-0000-0000-0000-0000000000c1', 'admin4@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000c2', null, '8801800000031', '{"role":"school_admin"}', '{"full_name":"প্রধান শিক্ষক"}'),
  ('00000000-0000-0000-0000-0000000000c3', null, '8801800000032', '{"role":"school_teacher"}', '{"full_name":"রিনা ম্যাডাম"}'),
  ('00000000-0000-0000-0000-0000000000c4', null, '8801800000033', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000c5', null, '8801800000034', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000c6', null, '8801800000035', '{"role":"school_teacher"}', '{"full_name":"অন্য স্কুলের শিক্ষক"}'),
  ('00000000-0000-0000-0000-0000000000c7', null, '8801800000036', '{"role":"teacher"}', '{"full_name":"RBC শিক্ষক"}');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon, service_role;

-- RBC admin adds schools
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c1');
insert into ids values ('a', public.save_school(null, 'ডেমো স্কুল', 'ঢাকা', true));
insert into ids values ('b', public.save_school(null, 'অন্য স্কুল', null, true));
select pg_temp.refused($$select public.save_school(null, ' ডেমো স্কুল ')$$, 'the same school name cannot be added twice');
select pg_temp.check((select jsonb_array_length(public.admin_schools()) = 2), 'admin lists the schools');
reset role;
update public.profiles set school_id = (select v from ids where k = 'a') where id in ('00000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000c3');
update public.profiles set school_id = (select v from ids where k = 'b') where id = '00000000-0000-0000-0000-0000000000c6';
select pg_temp.check((select role::text = 'school_admin' from public.profiles where id = '00000000-0000-0000-0000-0000000000c2'), 'a school admin account gets its role');

-- everyone sees the list of schools, nobody else may add one
select pg_temp.act_as_anon();
select pg_temp.check((select count(*) = 2 from public.schools), 'visitors see school names (signup list)');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select pg_temp.refused($$select public.save_school(null, 'নতুন স্কুল')$$, 'a school admin cannot add schools');
select pg_temp.refused($$select public.admin_schools()$$, 'a school admin cannot list all schools with people');
select pg_temp.refused($$insert into public.schools (name) values ('x')$$, 'nobody writes the schools table directly');

-- students pick their school
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
select public.enroll_student('তানিয়া', 9::smallint, 'bangla', 'science');
select public.set_my_school((select v from ids where k = 'a'));
select pg_temp.check((select (public.my_school() ->> 'registered')::boolean and public.my_school() ->> 'name' = 'ডেমো স্কুল'), 'a student picks a school from the list');
select pg_temp.refused($$update public.profiles set school_id = (select v from ids where k = 'b') where id = auth.uid()$$, 'a student cannot change the school by editing the row');
select pg_temp.check((select public.my_school() ->> 'status' = 'pending'), 'picking a school on the LMS waits for the school to approve');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select public.decide_school_join('00000000-0000-0000-0000-0000000000c4', true);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check((select public.my_school() ->> 'status' = 'approved'), 'the school approved the student');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c5');
select public.enroll_student('রাফি', 9::smallint, 'bangla', 'science');
select public.set_my_school(null, 'আমার গ্রামের স্কুল');
select pg_temp.check((select not (public.my_school() ->> 'registered')::boolean and public.my_school() ->> 'name' = 'আমার গ্রামের স্কুল'), '"Others": the school is typed and not on the LMS');
select pg_temp.check((select jsonb_array_length(public.my_homework()) = 0), 'a student of an unlisted school has no homework');

-- school teacher sets homework
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select pg_temp.refused($$select public.set_my_school(null, 'x')$$, 'school staff cannot change their school');
insert into ids values ('h1', public.save_homework(null, 9::smallint, 'বাংলা ১ম পত্র', 'কবিতার মূলভাব', 'নিজের ভাষায় লেখো', 10, now() + interval '2 days'));
select pg_temp.refused($$select public.save_homework(null, 9::smallint, 'বাংলা', 'পুরনো', null, 10, now() - interval '1 hour')$$, 'a new homework cannot be due in the past');
select pg_temp.refused($$select public.save_homework(null, 5::smallint, 'বাংলা', 'x', null, 10, now() + interval '1 day')$$, 'class must be 6-12');
select pg_temp.check((select (public.school_overview() -> 'school' ->> 'name') = 'ডেমো স্কুল'), 'the teacher sees their school');
select pg_temp.check((select (h ->> 'students')::int = 1 and (h ->> 'submitted')::int = 0 from jsonb_array_elements(public.school_homework()) h), 'the homework counts 1 student of class 9, none submitted');

-- the student answers
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check((select jsonb_array_length(public.my_homework()) = 1 and (public.my_homework() -> 0 ->> 'open')::boolean), 'the student sees the open homework');
select pg_temp.refused($$select public.submit_homework((select v from ids where k = 'h1'), '  ', '{}')$$, 'an empty answer is refused');
select pg_temp.refused($$select public.submit_homework((select v from ids where k = 'h1'), null, array['00000000-0000-0000-0000-0000000000c5/x.jpg'])$$, 'a photo outside the student''s folder is refused');
select public.submit_homework((select v from ids where k = 'h1'), 'মূলভাব হলো...', array['00000000-0000-0000-0000-0000000000c4/hw-' || (select v from ids where k = 'h1') || '/1.jpg']);
select public.submit_homework((select v from ids where k = 'h1'), 'মূলভাব হলো... (ঠিক করা)', '{}');
select pg_temp.check((select public.my_homework() -> 0 ->> 'answer_text' = 'মূলভাব হলো... (ঠিক করা)'), 'the student can change the answer before it is marked');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c5');
select pg_temp.refused($$select public.submit_homework((select v from ids where k = 'h1'), 'x', '{}')$$, 'a student of another school cannot answer');

-- marking
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c6');
select pg_temp.refused($$select public.homework_view((select v from ids where k = 'h1'))$$, 'a teacher of another school cannot open the homework');
select pg_temp.check((select jsonb_array_length(public.school_students()) = 0), 'another school sees none of these students');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c7');
select pg_temp.refused($$select public.school_overview()$$, 'an RBC teacher is not school staff');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c3');
select pg_temp.check((select public.school_staff_sees('00000000-0000-0000-0000-0000000000c4') and not public.school_staff_sees('00000000-0000-0000-0000-0000000000c5')), 'the teacher may see photos of own school''s students only');
insert into ids select 's1', (x ->> 'submission_id')::uuid from jsonb_array_elements(public.homework_view((select v from ids where k = 'h1')) -> 'students') x where x ->> 'name' = 'তানিয়া';
select pg_temp.refused($$select public.mark_homework((select v from ids where k = 's1'), 11)$$, 'marks above the total are refused');
select public.mark_homework((select v from ids where k = 's1'), 8, 'ভালো হয়েছে');
select pg_temp.check((select (s ->> 'avg_percent')::int = 80 and (s ->> 'submitted')::int = 1 from jsonb_array_elements(public.school_students()) s), 'the student list shows 1 submitted, 80%');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c4');
select pg_temp.check((select (public.my_homework() -> 0 ->> 'marks')::numeric = 8 and public.my_homework() -> 0 ->> 'feedback' = 'ভালো হয়েছে'), 'the student sees marks and the comment');
select pg_temp.refused($$select public.submit_homework((select v from ids where k = 'h1'), 'আবার', '{}')$$, 'a marked answer cannot be changed');

-- school admin sees everything of the school
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c2');
select pg_temp.check((select (public.school_overview() ->> 'students')::int = 1 and jsonb_array_length(public.school_overview() -> 'teachers') = 1), 'the school admin sees students and teachers');
select pg_temp.check((select jsonb_array_length(public.school_homework()) = 1), 'the school admin sees all homework of the school');
insert into ids values ('h2', public.save_homework(null, 9::smallint, 'গণিত', 'অনুশীলনী ১', null, 5, now() + interval '1 day'));
select public.delete_homework((select v from ids where k = 'h2'));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000c6');
select pg_temp.refused($$select public.delete_homework((select v from ids where k = 'h1'))$$, 'another school cannot delete the homework');

-- retention: old homework photos and homework past the year
reset role;
update public.homework_submissions set submitted_at = now() - interval '40 days', image_paths = array['00000000-0000-0000-0000-0000000000c4/hw-x/1.jpg'] where id = (select v from ids where k = 's1');
set local role service_role;
select pg_temp.check((select '00000000-0000-0000-0000-0000000000c4/hw-x/1.jpg' = any(public.old_report_photos())), 'homework photos older than 30 days are listed');
select pg_temp.check((select public.clear_old_report_photos(array['00000000-0000-0000-0000-0000000000c4/hw-x/1.jpg']) = 1), 'and forgotten');
reset role;
update public.homework set created_at = now() - interval '400 days' where id = (select v from ids where k = 'h1');
set local role service_role;
select pg_temp.check((select public.purge_old_reports() >= 1), 'the clean-up deletes old homework');
reset role;
select pg_temp.check((select not exists (select 1 from public.homework where id = (select v from ids where k = 'h1'))), 'homework older than a year is gone');

reset role;
rollback;
\echo ALL SCHOOL TESTS PASSED
