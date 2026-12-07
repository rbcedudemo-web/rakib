-- =============================================================================
-- School LMS part 1: year, sections, roster from Excel, student matching.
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
  ('00000000-0000-0000-0000-0000000000e1', 'admin6@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000e2', null, '8801800000051', '{"role":"school_admin"}', '{"full_name":"প্রধান শিক্ষক"}'),
  ('00000000-0000-0000-0000-0000000000e3', null, '8801800000052', '{"role":"school_teacher"}', '{"full_name":"রিনা ম্যাডাম"}'),
  ('00000000-0000-0000-0000-0000000000e4', null, '8801800000053', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000e5', null, '8801800000054', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000e6', null, '8801800000055', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000e7', null, '8801800000056', '{"role":"school_admin"}', '{"full_name":"অন্য স্কুলের প্রধান"}');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon, service_role;

select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
insert into ids values ('a', public.save_school(null, 'রূপসী উচ্চ বিদ্যালয়', 'ঢাকা', true));
insert into ids values ('b', public.save_school(null, 'নদী পাড়ের স্কুল', null, true));
select public.set_school_code((select v from ids where k = 'a'), 'rhs');
select pg_temp.refused($$select public.set_school_code((select v from ids where k = 'b'), 'RHS')$$, 'two schools cannot share a short code');
select pg_temp.refused($$select public.set_school_code((select v from ids where k = 'b'), 'R1')$$, 'a short code is letters only');
reset role;
update public.profiles set school_id = (select v from ids where k = 'a') where id in ('00000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000e3');
update public.profiles set school_id = (select v from ids where k = 'b') where id = '00000000-0000-0000-0000-0000000000e7';

-- year and sections
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e3');
select pg_temp.refused($$select public.save_school_year('২০২৭', '2027-01-01', '2027-12-31')$$, 'a teacher cannot start a year');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select pg_temp.refused($$select public.save_school_section(null, 9::smallint, 'ক')$$, 'sections need a year first');
select public.save_school_year('2027', '2027-01-01', '2027-12-31');
insert into ids values ('s9a', public.save_school_section(null, 9::smallint, 'ক', 'science', '00000000-0000-0000-0000-0000000000e3'));
select pg_temp.refused($$select public.save_school_section(null, 9::smallint, 'ক')$$, 'the same section cannot be added twice');
select pg_temp.refused($$select public.save_school_section(null, 7::smallint, 'ক', 'science')$$, 'groups are for class 9-12 only');
select pg_temp.refused($$select public.save_school_section(null, 9::smallint, 'খ', null, '00000000-0000-0000-0000-0000000000e7')$$, 'the class teacher must be of this school');
select pg_temp.check((select (public.school_setup() -> 'sections' -> 0 ->> 'class_teacher') = 'রিনা ম্যাডাম'), 'the section shows its class teacher');

-- roster from Excel
select pg_temp.check((select (x ->> 'added')::int = 3 and (x ->> 'sections_added')::int = 1 and jsonb_array_length(x -> 'errors') = 2
  from public.import_school_roster(jsonb_build_array(
    jsonb_build_object('class', 9, 'section', 'ক', 'roll', 1, 'name', 'তানিয়া', 'phones', jsonb_build_array('8801711000001', '8801811000001')),
    jsonb_build_object('class', 9, 'section', 'ক', 'roll', 2, 'name', 'রাফি', 'code', 'rhs-27-09ক-২', 'phones', jsonb_build_array('8801711000001')),
    jsonb_build_object('class', 9, 'section', 'খ', 'roll', 1, 'name', 'সুমি'),
    jsonb_build_object('class', 5, 'section', 'ক', 'roll', 3, 'name', 'x'),
    jsonb_build_object('class', 9, 'section', 'ক', 'roll', 4, 'name', 'y', 'phones', jsonb_build_array('123'))
  )) x), 'Excel rows are added, a new section is made, bad rows are listed');
reset role;
select pg_temp.check((select count(*) = 1 from public.school_roster where guardian_phones @> array['8801711000001'] and roll = 1)
  and (select count(*) = 2 from public.school_roster where '8801711000001' = any(guardian_phones)), 'siblings may share a guardian number');
select pg_temp.check((select school_code = 'RHS-27-09ক-1' from public.school_roster where roll = 1 and name = 'তানিয়া'), 'a missing school ID is made from the short code, year, class, section and roll');
select pg_temp.check((select school_code = 'RHS-27-09ক-2' from public.school_roster where name = 'রাফি'), 'a typed school ID is stored in one form (capitals, 0-9)');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select pg_temp.check((select (x ->> 'updated')::int = 1 from public.import_school_roster(jsonb_build_array(
    jsonb_build_object('class', 9, 'section', 'ক', 'roll', 1, 'name', 'তানিয়া আক্তার', 'phones', jsonb_build_array('8801711000001')))) x),
  'the same section and roll updates the line');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e3');
select pg_temp.check((select jsonb_array_length(public.school_roster_list()) = 3 and (public.school_roster_list() -> 0 -> 'phones') = '[]'::jsonb), 'teachers see the roster but not guardian numbers');
select pg_temp.refused($$select public.import_school_roster('[]'::jsonb)$$, 'teachers cannot upload the list');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e7');
select pg_temp.check((select jsonb_array_length(public.school_roster_list()) = 0), 'another school sees none of it');
select pg_temp.refused($$select public.delete_school_section((select v from ids where k = 's9a'))$$, 'another school cannot delete the section');

-- students join: by school ID at once
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e4');
select public.enroll_student('রাফি', 9::smallint, 'bangla', 'science');
select public.set_my_school((select v from ids where k = 'a'));
select pg_temp.check((select public.my_school() ->> 'status' = 'pending' and public.my_school() ->> 'school_id' is null), 'picking the school only asks to join');
select pg_temp.check((select jsonb_array_length(public.my_school() -> 'sections') = 2), 'the student sees the sections of their class');
select pg_temp.refused($$select public.request_school_match(null, null, 'RHS-27-09ক-99')$$, 'a wrong school ID is refused');
select pg_temp.check((select public.request_school_match(null, null, ' rhs-২৭-০৯ক-২ ') ->> 'status' = 'approved'), 'the school ID from the list joins at once (spaces, small letters, Bangla digits are fine)');
select pg_temp.check((select public.my_school() ->> 'status' = 'approved' and (public.my_school() ->> 'roll')::int = 2 and public.my_school() ->> 'section' = 'ক'), 'the student now shows section and roll');

-- by section and roll: the school approves
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e5');
select public.enroll_student('তানিয়া', 9::smallint, 'bangla', 'science');
select public.set_my_school((select v from ids where k = 'a'));
select pg_temp.refused($$select public.request_school_match(null, null, 'RHS-27-09ক-2')$$, 'a school ID already used by another student is refused');
select pg_temp.check((select public.request_school_match((select v from ids where k = 's9a'), 1) ->> 'status' = 'pending'), 'section and roll wait for the school');
select pg_temp.refused($$update public.profiles set school_id = (select v from ids where k = 'a') where id = auth.uid()$$, 'a student cannot link themselves by editing the row');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e3');
select pg_temp.check((select jsonb_array_length(public.school_join_list()) = 1 and public.school_join_list() -> 0 -> 'roster' ->> 'name' = 'তানিয়া আক্তার'), 'the school sees the request with the matching Excel line');
select pg_temp.check((select public.decide_school_join('00000000-0000-0000-0000-0000000000e5', true) ->> 'roster_id' is not null), 'a teacher approves and the roster line is linked');
select pg_temp.check((select (s ->> 'matched')::int = 2 from jsonb_array_elements(public.school_setup() -> 'sections') s where s ->> 'name' = 'ক'), 'the section counts 2 linked students');

-- refused request
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e6');
select public.enroll_student('অচেনা', 9::smallint, 'bangla', 'science');
select public.set_my_school((select v from ids where k = 'a'));
select public.request_school_match((select v from ids where k = 's9a'), 77);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select pg_temp.check((select public.school_join_list() -> 0 -> 'roster' = 'null'::jsonb), 'a roll that is not on the list shows no match');
select public.decide_school_join('00000000-0000-0000-0000-0000000000e6', false);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e6');
select pg_temp.check((select public.my_school() ->> 'status' is null and public.my_school() -> 'request' ->> 'status' = 'rejected'), 'the student sees the refusal');

-- a section with students cannot be deleted; RBC admin sees the numbers
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select pg_temp.refused($$select public.delete_school_section((select v from ids where k = 's9a'))$$, 'a section with students cannot be deleted');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select (s ->> 'roster')::int = 3 and (s ->> 'matched')::int = 2 and s ->> 'code' = 'RHS' and s ->> 'year' = '2027'
  from jsonb_array_elements(public.admin_schools()) s where s ->> 'name' = 'রূপসী উচ্চ বিদ্যালয়'), 'RBC admin sees year, roster and linked numbers per school');

-- leaving the school frees the roster line
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e4');
select public.set_my_school(null, 'অন্য কোনো স্কুল');
reset role;
select pg_temp.check((select student_id is null from public.school_roster where school_code = 'RHS-27-09ক-2'), 'a student who leaves frees the roster line');

\echo 'school foundation tests PASSED'
rollback;
