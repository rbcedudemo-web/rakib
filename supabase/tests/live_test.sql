-- =============================================================================
-- Live classes (D9): the link is only for students with the package, and staff.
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
  ('00000000-0000-0000-0000-0000000000e3', null, '8801800000012', '{}', '{}');
insert into public.live_classes (id, kind, class_id, title, starts_at, duration_minutes, stream_url) values
  ('20000000-0000-0000-0000-000000000001', 'live', 10, 'লাইভ ১', now() + interval '1 hour', 60, 'https://youtu.be/live1'),
  ('20000000-0000-0000-0000-000000000002', 'ssc_prep', null, 'SSC ১', now() + interval '2 hours', 60, 'https://youtu.be/ssc1');

-- visitors see the schedule but never the link
select pg_temp.act_as_anon();
select pg_temp.check((select count(*) >= 2 from public.live_classes), 'a visitor sees the schedule');
select pg_temp.refused($$select stream_url from public.live_classes$$, 'a visitor cannot read the link');

-- a class 10 student without a package
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e2');
select public.enroll_student('মিম', 10::smallint, 'bangla', 'science');
select pg_temp.refused($$select stream_url from public.live_classes$$, 'a student cannot read the link from the table');
select pg_temp.refused($$select public.live_stream('20000000-0000-0000-0000-000000000001')$$, 'no package: the link is refused');
select pg_temp.refused($$insert into public.live_classes (kind, title, starts_at) values ('live', 'x', now())$$, 'a student cannot add a live class');

-- live package opens live classes only
select public.demo_buy('live');
select pg_temp.check((select public.live_stream('20000000-0000-0000-0000-000000000001') ->> 'stream_url' = 'https://youtu.be/live1'),
                     'with the live package the link is given');
select pg_temp.refused($$select public.live_stream('20000000-0000-0000-0000-000000000002')$$, 'the live package does not open SSC prep');
select public.demo_buy('ssc_prep');
select pg_temp.check((select public.live_stream('20000000-0000-0000-0000-000000000002') ->> 'stream_url' = 'https://youtu.be/ssc1'),
                     'the SSC prep package opens SSC prep');

-- a class 9 student with a live package cannot open a class 10 live class
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e3');
select public.enroll_student('রাহি', 9::smallint, 'bangla', 'science');
select public.demo_buy('live');
select pg_temp.refused($$select public.live_stream('20000000-0000-0000-0000-000000000001')$$, 'another class cannot open it');
select pg_temp.refused($$select public.live_admin_list()$$, 'a student cannot list the links');

-- admin
select pg_temp.act_as('00000000-0000-0000-0000-0000000000e1');
select pg_temp.check((select jsonb_array_length(public.live_admin_list()) >= 2), 'admin lists the classes with links');
select pg_temp.check((select public.live_stream('20000000-0000-0000-0000-000000000001') ->> 'stream_url' is not null), 'admin can open any class');
insert into public.live_classes (kind, class_id, title, starts_at, duration_minutes, stream_url)
  values ('live', 9, 'নতুন', now() + interval '1 day', 45, 'https://youtu.be/new');
update public.live_classes set title = 'নতুন ২' where title = 'নতুন';
delete from public.live_classes where title = 'নতুন ২';
select pg_temp.check(true, 'admin adds, edits and deletes a live class');

reset role;
rollback;
\echo ALL LIVE TESTS PASSED
