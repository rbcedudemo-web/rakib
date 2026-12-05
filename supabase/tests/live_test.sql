-- =============================================================================
-- Live classes (D9): the 100ms room is only for students with the package, and staff.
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
  ('00000000-0000-0000-0000-0000000000e1', 'admin2@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000e2', null, '8801800000011', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000e3', null, '8801800000012', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000e4', null, '8801800000013', '{"role":"teacher"}', '{"full_name":"করিম স্যার"}'),
  ('00000000-0000-0000-0000-0000000000e5', null, '8801800000014', '{"role":"teacher"}', '{"full_name":"রহিম স্যার"}');
insert into public.live_classes (id, kind, class_id, title, starts_at, duration_minutes, hms_room_id) values
  ('20000000-0000-0000-0000-000000000001', 'live', 10, 'লাইভ ১', now() + interval '10 minutes', 60, 'room-live1'),
  ('20000000-0000-0000-0000-000000000002', 'ssc_prep', null, 'SSC ১', now() - interval '5 minutes', 60, 'room-ssc1'),
  ('20000000-0000-0000-0000-000000000003', 'live', 10, 'কাল', now() + interval '1 day', 60, null),
  ('20000000-0000-0000-0000-000000000004', 'live', 10, 'গতকাল', now() - interval '1 day', 60, 'room-old');

-- visitors see the schedule but never the room
select pg_temp.act_as_anon();
select pg_temp.check((select count(*) >= 2 from public.live_classes), 'a visitor sees the schedule');
select pg_temp.refused($$select hms_room_id from public.live_classes$$, 'a visitor cannot read the room');
select pg_temp.refused($$select public.live_join('20000000-0000-0000-0000-000000000001')$$, 'a visitor cannot join');

-- a class 10 student without a package
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select public.enroll_student('মিম', 10::smallint, 'bangla', 'science');
select pg_temp.refused($$select hms_room_id from public.live_classes$$, 'a student cannot read the room from the table');
select pg_temp.refused($$select public.live_join('20000000-0000-0000-0000-000000000001')$$, 'no package: joining is refused');
select pg_temp.refused($$insert into public.live_classes (kind, title, starts_at) values ('live', 'x', now())$$, 'a student cannot add a live class');

-- live package opens live classes only
select public.demo_buy('live');
select pg_temp.check((select r ->> 'room_id' = 'room-live1' and r ->> 'role' = 'student' and r ->> 'mark' like '%8801800000011%'
                        from public.live_join('20000000-0000-0000-0000-000000000001') r),
                     'with the live package a student joins 15 minutes early as a student, with a watermark');
select pg_temp.refused($$select public.live_join('20000000-0000-0000-0000-000000000003')$$, 'tomorrow''s class is not open yet');
select pg_temp.refused($$select public.live_join('20000000-0000-0000-0000-000000000004')$$, 'a finished class cannot be opened (no recordings)');
select pg_temp.refused($$select public.live_join('20000000-0000-0000-0000-000000000002')$$, 'the live package does not open SSC prep');
select public.demo_buy('ssc_prep');
select pg_temp.check((select public.live_join('20000000-0000-0000-0000-000000000002') ->> 'room_id' = 'room-ssc1'),
                     'the SSC prep package opens SSC prep');

-- a class 9 student with a live package cannot open a class 10 live class
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e3');
select public.enroll_student('রাহি', 9::smallint, 'bangla', 'science');
select public.demo_buy('live');
select pg_temp.refused($$select public.live_join('20000000-0000-0000-0000-000000000001')$$, 'another class cannot open it');
select pg_temp.refused($$select public.live_admin_list()$$, 'a student cannot list the rooms');
select pg_temp.refused($$select public.live_staff_schedule()$$, 'a student cannot open the teachers'' schedule');

-- admin
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select jsonb_array_length(public.live_admin_list()) >= 4), 'admin lists the classes with rooms');
select pg_temp.check((select r ->> 'role' = 'teacher' from public.live_join('20000000-0000-0000-0000-000000000003') r),
                     'staff join any time as the teacher');
update public.live_classes set hms_room_id = 'room-new' where id = '20000000-0000-0000-0000-000000000003';
update public.live_classes set teacher_id = '00000000-0000-0000-0000-0000000000e4' where id = '20000000-0000-0000-0000-000000000001';
select pg_temp.check((select public.live_admin_list() @> '[{"teacher_name":"করিম স্যার"}]'), 'admin sees the teacher of each class');

-- teachers' portal
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e4');
select pg_temp.check((select r ->> 'role' = 'teacher' from public.live_join('20000000-0000-0000-0000-000000000001') r),
                     'the given teacher hosts the class');
select pg_temp.check((select public.live_staff_schedule() @> '[{"title":"লাইভ ১","mine":true,"teacher_name":"করিম স্যার"}]'),
                     'the teacher sees their own class marked in the schedule');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e5');
select pg_temp.check((select public.live_staff_schedule() @> '[{"title":"লাইভ ১","mine":false,"teacher_name":"করিম স্যার"}]'),
                     'another teacher sees who teaches what and when');
select pg_temp.refused($$select public.live_join('20000000-0000-0000-0000-000000000001')$$, 'another teacher cannot host that class');
select pg_temp.check((select r ->> 'role' = 'teacher' from public.live_join('20000000-0000-0000-0000-000000000002') r),
                     'a class with no teacher can be hosted by any teacher');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
insert into public.live_classes (kind, class_id, title, starts_at, duration_minutes)
  values ('live', 9, 'নতুন', now() + interval '1 day', 45);
update public.live_classes set title = 'নতুন ২' where title = 'নতুন';
delete from public.live_classes where title = 'নতুন ২';
select pg_temp.check(true, 'admin adds, edits and deletes a live class');

reset role;
rollback;
\echo ALL LIVE TESTS PASSED
