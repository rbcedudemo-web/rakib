-- =============================================================================
-- Login devices, package lock, class change (D8). Run by npm run db:test last.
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

create or replace function pg_temp.act_as_admin_db() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- position of the option with this text in a question of an attempt view
create or replace function pg_temp.pos(v jsonb, qn int, txt text) returns int language sql as $$
  select (o.p - 1)::int
    from jsonb_array_elements(v -> 'questions') q,
         jsonb_array_elements_text(q -> 'options') with ordinality o(t, p)
   where (q ->> 'n')::int = qn and o.t = txt
$$;
grant execute on all functions in schema pg_temp to authenticated;
create temp table t (k text primary key, v jsonb);
grant all on t to authenticated;

-- ------------------------------------------------------------- set up ----
create or replace function pg_temp.act_as_server() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;
grant all on t to service_role;

update public.settings set value = 'true' where key = 'subjects_paid';

insert into auth.users (id, email, phone, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000d1', 'admin@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000b1', null, '8801800000001', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000b2', null, '8801800000002', '{}', '{}');
insert into public.lessons (id, subject_id, sequence, title, video_url, duration_seconds, is_published, status)
select '10000000-0000-0000-0000-000000000001', s.id, 1, 'পাঠ ১', 'https://youtu.be/demo', 600, true, 'ready'
from public.subjects s where s.class_id = 9 and s.version = 'bangla' and s.code = 'bangla-1';
insert into public.exam_settings (lesson_id, mcq_count, written_count, duration_minutes) values ('10000000-0000-0000-0000-000000000001', 1, 0, 5);
insert into public.questions (lesson_id, type, prompt, options, correct_index) values
  ('10000000-0000-0000-0000-000000000001', 'mcq', 'প্রশ্ন', '["ক","খ","গ","ঘ"]', 0);

-- -------------------------------------------------------------- devices ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select public.enroll_student('রাফি', 9::smallint, 'bangla', 'science');
select pg_temp.check((select public.session_check('aaaaaaaaaaaaaaaaaaaa') = 'device'), 'an unknown device is signed out');
select pg_temp.refused($$insert into public.user_devices (user_id, device_id) values (auth.uid(), 'bbbbbbbbbbbbbbbbbbbb')$$,
                       'a student cannot add a device by self');
select pg_temp.act_as_server();
insert into public.user_devices (user_id, device_id, label) values ('00000000-0000-0000-0000-0000000000b1', 'aaaaaaaaaaaaaaaaaaaa', 'Phone');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select public.session_check('aaaaaaaaaaaaaaaaaaaa') = 'ok'), 'a registered device is allowed');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check((select public.session_check(null) = 'ok'), 'admins have no device limit');

-- ------------------------------------------------------- package lock ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.refused($$select public.start_exam('10000000-0000-0000-0000-000000000001')$$, 'exam is locked without the package');
select pg_temp.refused($$select public.tutor_start('10000000-0000-0000-0000-000000000001', 'প্রশ্ন আছে')$$, 'AI Tutor is locked without the package');
select pg_temp.check((select (public.my_packages() ->> 'subjects') is null), 'no package yet');
select pg_temp.refused($$select public.demo_buy('hsc_prep')$$, 'class 9 cannot buy HSC preparation');
select pg_temp.refused($$insert into public.subject_passes (student_id, class_id, ends_on) values (auth.uid(), 9, current_date + 30)$$,
                       'a student cannot give self a package');
select public.demo_buy('subjects');
select pg_temp.check((select (public.my_packages() ->> 'subjects')::date >= current_date + 28), 'demo payment switches the package on for 30 days');
select pg_temp.check((select public.start_exam('10000000-0000-0000-0000-000000000001') ->> 'id' is not null), 'exam opens with the package');
select public.demo_buy('live');
select pg_temp.check((select (public.my_packages() ->> 'live') is not null), 'live package switched on');

-- --------------------------------------------------------- class change ----
select pg_temp.check((select public.request_class_change(9::smallint, 'bangla', 'science') ->> 'status' = 'same'),
                     'same class needs no request');
select pg_temp.check((select (r ->> 'status') = 'warning' and (r ->> 'tries_left')::int = 2
                        from public.request_class_change(8::smallint, 'bangla', null) r),
                     'a lower class gives a warning, 2 tries left');
select pg_temp.refused($$select public.request_class_change(10::smallint, 'bangla', null)$$, 'class 10 needs a group');
select pg_temp.check((select public.request_class_change(10::smallint, 'bangla', 'science') ->> 'status' = 'pending'),
                     'asking for class 10 waits for the admin');
select pg_temp.refused($$select public.request_class_change(11::smallint, 'bangla', 'science')$$, 'only one request can wait');
select pg_temp.refused($$update public.profiles set class_id = 10 where id = auth.uid()$$, 'a student cannot change class by self');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select public.enroll_student('নাদিয়া', 9::smallint, 'bangla', 'science');
select pg_temp.check((select count(*) = 0 from public.class_change_requests), 'another student sees no requests');
select pg_temp.refused($$select public.class_requests()$$, 'a student cannot open the admin list');
select pg_temp.refused(format($$select public.decide_class_change(%L, true)$$, (select id from public.class_change_requests limit 1)),
                       'a student cannot approve');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
select pg_temp.check((select jsonb_array_length(public.class_requests()) = 1 and public.class_requests_pending_count() = 1
                         and public.class_requests() -> 0 ->> 'student_name' = 'রাফি'),
                     'admin sees 1 waiting request');
insert into t select 'req', to_jsonb(id) from public.class_change_requests;
select public.decide_class_change((v #>> '{}')::uuid, true, 'অভিনন্দন') from t where k = 'req';
select pg_temp.check((select class_id = 10 from public.profiles where id = '00000000-0000-0000-0000-0000000000b1'),
                     'approval moves the student to class 10');
select pg_temp.check((select count(*) = 0 from public.subscriptions where student_id = '00000000-0000-0000-0000-0000000000b1'
                        and ends_on >= (now() at time zone 'Asia/Dhaka')::date),
                     'paid services of the old class end');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select (public.my_packages() ->> 'subjects') is null and public.my_class_status() -> 'last' ->> 'status' = 'approved'),
                     'the class 9 package does not carry over to class 10');

-- three lower-class tries block the account for 7 days
select public.request_class_change(9::smallint, 'bangla', 'science');
select pg_temp.check((select (r ->> 'status') = 'blocked' and (r ->> 'blocked_until')::timestamptz > now() + interval '6 days'
                        from public.request_class_change(8::smallint, 'bangla', null) r),
                     'the 3rd lower-class try blocks for 7 days');
select pg_temp.check((select public.session_check('aaaaaaaaaaaaaaaaaaaa') = 'blocked'), 'a blocked student is stopped on every page');
select pg_temp.check((select count(*) = 0 from public.user_devices), 'the block signs out all devices');

reset role;
rollback;
\echo ALL ACCOUNT TESTS PASSED
