-- =============================================================================
-- Admin (D12): student list, account on/off, devices, settings and prices.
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
  ('00000000-0000-0000-0000-0000000000f1', 'admin3@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000f2', null, '8801900000021', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000f3', null, '8801900000022', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000f4', null, '8801900000023', '{"role":"teacher"}', '{"full_name":"শিক্ষক"}');
insert into public.user_devices (user_id, device_id) values
  ('00000000-0000-0000-0000-0000000000f2', 'device-aaaaaaaaaaaaaaaa'),
  ('00000000-0000-0000-0000-0000000000f2', 'device-bbbbbbbbbbbbbbbb');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select public.enroll_student('তানিয়া আক্তার', 9::smallint, 'bangla', 'science');
select public.demo_buy('live');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f3');
select public.enroll_student('রফিক', 7::smallint, 'english_version', null);

-- students and teachers cannot use the admin pages
select pg_temp.refused($$select public.admin_students(null, null)$$, 'a student cannot list students');
select pg_temp.refused($$select public.admin_settings()$$, 'a student cannot read the admin settings');
select pg_temp.refused($$select public.admin_save_settings('{"tutor_daily_limit": 500}')$$, 'a student cannot change settings');
select pg_temp.refused($$select public.admin_set_student_active('00000000-0000-0000-0000-0000000000f2', false)$$, 'a student cannot switch another off');
select pg_temp.refused($$select public.admin_clear_devices('00000000-0000-0000-0000-0000000000f2')$$, 'a student cannot clear devices');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f4');
select pg_temp.refused($$select public.admin_students(null, null)$$, 'a teacher cannot list students');

-- admin: the list
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((select public.admin_students(null, null) @> '[{"name":"তানিয়া আক্তার","class_id":9,"devices":2},{"name":"রফিক","class_id":7}]'),
                     'admin sees all students with class and devices');
select pg_temp.check((select not public.admin_students(null, null) @> '[{"name":"শিক্ষক"}]'), 'teachers are not in the student list');
select pg_temp.check((select jsonb_array_length(public.admin_students(9::smallint, null)) >= 1
                         and not public.admin_students(9::smallint, null) @> '[{"name":"রফিক"}]'), 'filter by class');
select pg_temp.check((select public.admin_students(null, 'তানিয়া') @> '[{"name":"তানিয়া আক্তার"}]'
                         and not public.admin_students(null, 'তানিয়া') @> '[{"name":"রফিক"}]'), 'search by name');
select pg_temp.check((select public.admin_students(null, '01900000022') @> '[{"name":"রফিক"}]'
                         and jsonb_array_length(public.admin_students(null, '01900000022')) = 1), 'search by mobile number');
select pg_temp.check((select (public.admin_students(null, 'তানিয়া') -> 0 ->> 'live_until') is not null
                         and (public.admin_students(null, 'তানিয়া') -> 0 ->> 'subjects_until') is null), 'packages are shown');

-- devices and on/off
select pg_temp.check((select public.admin_clear_devices('00000000-0000-0000-0000-0000000000f2') = 2), 'admin signs a student out of all devices');
select pg_temp.check((select public.admin_students(null, 'তানিয়া') @> '[{"devices":0}]'), 'no devices left');
select public.admin_set_student_active('00000000-0000-0000-0000-0000000000f3', false);
select pg_temp.check((select public.admin_students(null, 'রফিক') @> '[{"active":false}]'), 'admin switches a student off');
select pg_temp.refused($$select public.admin_set_student_active('00000000-0000-0000-0000-0000000000f4', false)$$, 'this page cannot switch off a teacher');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f3');
select pg_temp.check((select public.current_user_role() is null), 'a switched-off student has no rights');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select public.admin_set_student_active('00000000-0000-0000-0000-0000000000f3', true);
select pg_temp.check((select public.admin_students(null, 'রফিক') @> '[{"active":true}]'), 'and on again');

-- settings
select pg_temp.check((select public.admin_settings() -> 'settings' @> '[{"key":"tutor_daily_limit","min":0,"max":500}]'), 'admin reads the settings with limits');
select pg_temp.check((select jsonb_array_length(public.admin_settings() -> 'packages') >= 3), 'and the package prices');
select public.admin_save_settings('{"tutor_daily_limit": 40, "subjects_paid": true, "subjects_price_bdt": 250}');
select pg_temp.check((select public.setting_int('tutor_daily_limit', 0) = 40 and public.setting_int('subjects_price_bdt', 0) = 250), 'admin saves settings');
select pg_temp.refused($$select public.admin_save_settings('{"tutor_daily_limit": 9999}')$$, 'a value over the limit is refused');
select pg_temp.refused($$select public.admin_save_settings('{"max_devices": 0}')$$, 'a value under the limit is refused');
select pg_temp.refused($$select public.admin_save_settings('{"max_devices": 2.5}')$$, 'a fraction is refused');
select pg_temp.refused($$select public.admin_save_settings('{"subjects_paid": "yes"}')$$, 'a yes/no setting needs true or false');
select pg_temp.refused($$select public.admin_save_settings('{"hms_template_id": "x"}')$$, 'other settings cannot be changed here');
select pg_temp.refused($$select public.admin_save_settings('{"tutor_daily_limit": 10, "max_devices": 0}')$$, 'one wrong value saves nothing');
select pg_temp.check((select public.setting_int('tutor_daily_limit', 0) = 40), 'still 40 after the refused save');
select pg_temp.check((select public.admin_settings() -> 'settings' @> '[{"key":"invite_only","value":false}]'), 'invite only is a setting, off at first');
select public.admin_save_settings('{"invite_only": true}');
reset role;
select pg_temp.check((select value = 'true'::jsonb from public.settings where key = 'invite_only'), 'admin switches invite only on');
select public.admin_save_settings('{}', (select jsonb_object_agg(id::text, 350) from public.packages where service = 'live'));
select pg_temp.check((select bool_and(price_bdt = 350) from public.packages where service = 'live'), 'admin changes a package price');
select pg_temp.refused($$select public.admin_save_settings('{}', '{"00000000-0000-0000-0000-000000000000": 10}')$$, 'unknown package refused');
select pg_temp.refused($$select public.admin_save_settings('{}', (select jsonb_object_agg(id::text, -5) from public.packages where service = 'live'))$$, 'a negative price is refused');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select pg_temp.check((select (public.my_packages() ->> 'subjects_price')::int = 250), 'students see the new price');

-- admin tidy (8 Dec): menu numbers, dashboard, and deleting a student keeps the school's records
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f1');
select pg_temp.check((select public.admin_badges() ? 'tutor' and public.admin_badges() ? 'messages'), 'admin reads the menu numbers');
select pg_temp.check((select (public.admin_dashboard() ->> 'students')::int >= 2 and jsonb_typeof(public.admin_dashboard() -> 'recent') = 'array'), 'admin reads the dashboard');
select pg_temp.check((select (public.admin_dashboard() ->> 'students_today')::int >= 2), 'students who joined today are counted');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000f2');
select pg_temp.refused($$select public.admin_dashboard()$$, 'a student cannot read the admin dashboard');
select pg_temp.refused($$select public.admin_badges()$$, 'or the menu numbers');
reset role;
insert into public.schools (id, name) values ('00000000-0000-0000-0000-00000000a5c1', 'টেস্ট স্কুল');
insert into public.school_years (id, school_id, name, starts_on, ends_on, is_current)
  values ('00000000-0000-0000-0000-00000000a5c2', '00000000-0000-0000-0000-00000000a5c1', '2027', '2027-01-01', '2027-12-31', true);
insert into public.school_sections (id, school_id, year_id, class_id, name, group_code)
  values ('00000000-0000-0000-0000-00000000a5c3', '00000000-0000-0000-0000-00000000a5c1', '00000000-0000-0000-0000-00000000a5c2', 9, 'ক', 'science');
insert into public.school_roster (id, school_id, section_id, roll, name, school_code, student_id)
  values ('00000000-0000-0000-0000-00000000a5c4', '00000000-0000-0000-0000-00000000a5c1', '00000000-0000-0000-0000-00000000a5c3', 1, 'তানিয়া', 'T-1', '00000000-0000-0000-0000-0000000000f2');
insert into public.homework (id, school_id, class_id, subject, title, due_at)
  values ('00000000-0000-0000-0000-00000000a5c5', '00000000-0000-0000-0000-00000000a5c1', 9, 'বাংলা', 'রচনা', now() + interval '1 day');
insert into public.homework_submissions (homework_id, student_id, answer_text, marks)
  values ('00000000-0000-0000-0000-00000000a5c5', '00000000-0000-0000-0000-0000000000f2', 'উত্তর', 8);
select pg_temp.check((select count(*) = 1 from public.subscriptions where student_id = '00000000-0000-0000-0000-0000000000f2'), 'the student has an RBC package before delete');
-- the admin deletes with the service key: no signed-in user
select set_config('request.jwt.claims', '', true);
delete from auth.users where id = '00000000-0000-0000-0000-0000000000f2';
select pg_temp.check((select not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-0000000000f2')), 'deleting the login removes the profile');
select pg_temp.check((select not exists (select 1 from public.subscriptions where student_id = '00000000-0000-0000-0000-0000000000f2')), 'and the RBC packages');
select pg_temp.check((select student_id is null from public.school_roster where id = '00000000-0000-0000-0000-00000000a5c4'), 'the school roster line stays, unlinked');
select pg_temp.check((select roster_id = '00000000-0000-0000-0000-00000000a5c4' and student_id is null and marks = 8
  from public.homework_submissions where homework_id = '00000000-0000-0000-0000-00000000a5c5'), 'the school homework answer and marks stay, tied to the roster line');
select pg_temp.check((select confdeltype = 'n' from pg_constraint where conname = 'mark_changes_changed_by_fkey'), 'a teacher who changed marks can be deleted (history kept)');

reset role;
rollback;
\echo ALL ADMIN TESTS PASSED
