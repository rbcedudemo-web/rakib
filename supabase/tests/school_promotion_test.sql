-- =============================================================================
-- School LMS part 5: promotion and the change log.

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
  ('00000000-0000-0000-0000-0000000000b1', 'admin10@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000b2', null, '8801800000091', '{"role":"school_admin"}', '{"full_name":"প্রধান শিক্ষক"}'),
  ('00000000-0000-0000-0000-0000000000b3', null, '8801800000092', '{"role":"school_teacher"}', '{"full_name":"রিনা ম্যাডাম"}'),
  ('00000000-0000-0000-0000-0000000000c4', null, '8801800000093', '{}', '{}');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon, service_role;


select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
insert into ids values ('a', public.save_school(null, 'প্রমোশন স্কুল', null, true));
reset role;
update public.profiles set school_id = (select v from ids where k = 'a')
 where id in ('00000000-0000-0000-0000-0000000000b2', '00000000-0000-0000-0000-0000000000b3');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select public.save_school_year('2027', '2027-01-01', '2027-12-31');
select public.import_school_roster(jsonb_build_array(
  jsonb_build_object('class', 8, 'section', 'ক', 'roll', 1, 'name', 'অনিক'),
  jsonb_build_object('class', 8, 'section', 'ক', 'roll', 2, 'name', 'বীথি'),
  jsonb_build_object('class', 9, 'section', 'ক', 'roll', 1, 'name', 'তানিয়া', 'group', 'science'),
  jsonb_build_object('class', 10, 'section', 'ক', 'roll', 1, 'name', 'সাকিব', 'group', 'science')));

-- ------------------------------------------------------------ change log ----
select public.save_school_notice(null, 'ক্লাস বন্ধ', 'আগামীকাল ক্লাস বন্ধ।');
select pg_temp.check((select count(*) >= 5 from jsonb_array_elements(public.school_change_log_list())), 'the list upload and the notice are written in the log');
select pg_temp.check((select (l ->> 'by') = 'প্রধান শিক্ষক' and (l ->> 'area') = 'notice'
  from jsonb_array_elements(public.school_change_log_list('notice')) l), 'the log says who did it');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b3');
select pg_temp.refused($$select public.school_change_log_list()$$, 'a teacher cannot read the change log');

-- ------------------------------------------------------------- promotion ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select pg_temp.check((select (s ->> 'to_class')::int = 9 from jsonb_array_elements(public.school_promotion_preview()) s
  where (s ->> 'class_id')::int = 8), 'the preview says class 8 goes to 9');
select pg_temp.check((select s ->> 'to_class' is null from jsonb_array_elements(public.school_promotion_preview()) s
  where (s ->> 'class_id')::int = 10), 'and class 10 finishes here');
reset role;
insert into ids values ('bithi', (select id from public.school_roster where name = 'বীথি'));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b3');
select pg_temp.refused($$select public.promote_school_year('2028', '2028-01-01', '2028-12-31')$$, 'a teacher cannot promote the school');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b2');
select pg_temp.refused($$select public.promote_school_year('2027', '2028-01-01', '2028-12-31')$$, 'the new year needs a new name');
select pg_temp.check((select (x ->> 'moved')::int = 2 and (x ->> 'held')::int = 1 and (x ->> 'finished')::int = 1
  from public.promote_school_year('2028', '2028-01-01', '2028-12-31', array[(select v from ids where k = 'bithi')]) x),
  'one click: 2 move up, 1 is held back, 1 finishes');
select pg_temp.check((select (public.school_setup() -> 'year' ->> 'name') = '2028'), 'the new year is now the current one');
select pg_temp.check((select (r ->> 'class_id')::int = 9 from jsonb_array_elements(public.school_roster_list()) r where r ->> 'name' = 'অনিক'),
  'অনিক is now in class 9');
select pg_temp.check((select (r ->> 'class_id')::int = 10 from jsonb_array_elements(public.school_roster_list()) r where r ->> 'name' = 'তানিয়া'),
  'তানিয়া is now in class 10');
select pg_temp.check((select (r ->> 'class_id')::int = 8 from jsonb_array_elements(public.school_roster_list()) r where r ->> 'name' = 'বীথি'),
  'বীথি stays in class 8');
select pg_temp.check((select count(*) = 0 from jsonb_array_elements(public.school_roster_list()) r where r ->> 'name' = 'সাকিব'),
  'সাকিব finished class 10 and stays in the old year');
select pg_temp.check((select (l ->> 'action') = 'promote' from jsonb_array_elements(public.school_change_log_list()) l limit 1),
  'the promotion is one line in the log, not one per student');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select (s ->> 'last_change') is not null and (s ->> 'year') = '2028' and (s ->> 'exams')::int = 0
  from jsonb_array_elements(public.admin_schools()) s where s ->> 'name' = 'প্রমোশন স্কুল'), 'RBC admin sees the new year and the school''s last change');

\echo 'school promotion tests PASSED'
rollback;
