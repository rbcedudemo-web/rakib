-- =============================================================================
-- School LMS part 1 (foundation): academic year, class sections, the student
-- roster from Excel, and matching students to the roster.
--
-- Rakib, 7 Dec: the school uploads its student list (class, section, roll, name,
-- school ID, guardian numbers). A student who picks the school is NOT linked
-- until the school approves (match by class + section + roll), or at once when
-- the student types the school ID from the list. Guardian numbers are for SMS
-- only, 1-3 per student, and siblings may share them.
--
-- How the link works: profiles.school_id stays "the school this person belongs
-- to" (all earlier homework, report and staff functions use it). A student's
-- pick now goes to profiles.requested_school_id; school_id is filled only on
-- approval. Students already linked before this migration stay linked.
-- =============================================================================

-- ---------------------------------------------------------------- schools ----
-- Short letters for generated school IDs, e.g. RHS -> RHS-27-09ক-12. Set by RBC admin.
alter table public.schools add column if not exists code text
  check (code is null or code ~ '^[A-Z]{2,6}$');
create unique index if not exists schools_code_key on public.schools (code) where code is not null;

-- -------------------------------------------------------- academic years ----
create table if not exists public.school_years (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 20),
  starts_on   date not null,
  ends_on     date not null check (ends_on > starts_on),
  is_current  boolean not null default false,
  created_at  timestamptz not null default now(),
  unique (school_id, name)
);
create unique index if not exists school_years_one_current on public.school_years (school_id) where is_current;

-- -------------------------------------------------------------- sections ----
create table if not exists public.school_sections (
  id                uuid primary key default gen_random_uuid(),
  school_id         uuid not null references public.schools(id) on delete cascade,
  year_id           uuid not null references public.school_years(id) on delete cascade,
  class_id          smallint not null check (class_id between 6 and 12),
  name              text not null check (char_length(btrim(name)) between 1 and 20),
  group_code        text check (group_code is null or group_code in ('science', 'commerce', 'arts')),
  class_teacher_id  uuid references public.profiles(id) on delete set null,
  sort              integer not null default 0,
  created_at        timestamptz not null default now(),
  unique (year_id, class_id, name)
);
create index if not exists school_sections_school_idx on public.school_sections (school_id, class_id);

-- ---------------------------------------------------------------- roster ----
create table if not exists public.school_roster (
  id               uuid primary key default gen_random_uuid(),
  school_id        uuid not null references public.schools(id) on delete cascade,
  section_id       uuid not null references public.school_sections(id) on delete cascade,
  roll             integer not null check (roll between 1 and 999),
  name             text not null check (char_length(btrim(name)) between 1 and 120),
  school_code      text not null check (char_length(school_code) between 3 and 40),
  guardian_phones  text[] not null default '{}' check (cardinality(guardian_phones) <= 3),
  student_id       uuid unique references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (section_id, roll),
  unique (school_id, school_code)
);

alter table public.profiles add column if not exists requested_school_id uuid references public.schools(id) on delete set null;
alter table public.profiles add column if not exists roster_id uuid references public.school_roster(id) on delete set null;

-- One open request per student (re-asking updates it).
create table if not exists public.school_join_requests (
  student_id   uuid primary key references public.profiles(id) on delete cascade,
  school_id    uuid not null references public.schools(id) on delete cascade,
  section_id   uuid references public.school_sections(id) on delete set null,
  roll         integer check (roll is null or roll between 1 and 999),
  roster_id    uuid references public.school_roster(id) on delete set null,
  status       text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  how          text check (how is null or how in ('code', 'school')),
  decided_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  decided_at   timestamptz
);

-- RPC only: nobody reads or writes these tables directly.
alter table public.school_years enable row level security;
alter table public.school_sections enable row level security;
alter table public.school_roster enable row level security;
alter table public.school_join_requests enable row level security;
revoke all on public.school_years, public.school_sections, public.school_roster, public.school_join_requests from anon, authenticated;
grant all on public.school_years, public.school_sections, public.school_roster, public.school_join_requests to service_role;

-- Students may not set these on their own row either.
create or replace function public.guard_profile_update()
returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') and not public.is_admin() then
    if new.role        is distinct from old.role
    or new.phone       is distinct from old.phone
    or new.student_code is distinct from old.student_code
    or new.class_id    is distinct from old.class_id
    or new.group_code  is distinct from old.group_code
    or new.version     is distinct from old.version
    or new.is_active   is distinct from old.is_active
    or new.enrolled_at is distinct from old.enrolled_at
    or new.school_id   is distinct from old.school_id
    or new.requested_school_id is distinct from old.requested_school_id
    or new.roster_id   is distinct from old.roster_id then
      raise exception 'only an admin can change these profile fields' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- --------------------------------------------------------------- helpers ----
-- School IDs are compared without spaces, in capitals, with Bangla digits as 0-9.
create or replace function public.norm_school_code(p text)
returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(translate(coalesce(p, ''), '০১২৩৪৫৬৭৮৯', '0123456789'), '\s', '', 'g'))
$$;

create or replace function public.school_current_year(p_school uuid)
returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.school_years where school_id = p_school and is_current
$$;

-- --------------------------------------------- RBC admin: school short code ----
create or replace function public.set_school_code(p_id uuid, p_code text)
returns void
language plpgsql security definer set search_path = '' as $$
declare v text := nullif(upper(btrim(coalesce(p_code, ''))), '');
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if v is not null and v !~ '^[A-Z]{2,6}$' then
    raise exception 'bad code' using errcode = '22023', hint = 'school.error.code';
  end if;
  if v is not null and exists (select 1 from public.schools where code = v and id <> p_id) then
    raise exception 'code taken' using errcode = '23505', hint = 'school.error.codeTaken';
  end if;
  update public.schools set code = v where id = p_id;
  if not found then raise exception 'no such school' using errcode = 'P0002', hint = 'school.error.notFound'; end if;
end $$;

-- The RBC admin's school list, now with the LMS foundation numbers.
create or replace function public.admin_schools()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.name, 'district', s.district, 'is_registered', s.is_registered, 'code', s.code,
           'students', (select count(*) from public.profiles p where p.school_id = s.id and p.role::text = 'student'),
           'teachers', (select count(*) from public.profiles p where p.school_id = s.id and p.role::text = 'school_teacher'),
           'homework', (select count(*) from public.homework h where h.school_id = s.id),
           'year', (select y.name from public.school_years y where y.school_id = s.id and y.is_current),
           'sections', (select count(*) from public.school_sections c join public.school_years y on y.id = c.year_id and y.is_current where c.school_id = s.id),
           'roster', (select count(*) from public.school_roster r join public.school_sections c on c.id = r.section_id
                        join public.school_years y on y.id = c.year_id and y.is_current where r.school_id = s.id),
           'matched', (select count(*) from public.school_roster r join public.school_sections c on c.id = r.section_id
                        join public.school_years y on y.id = c.year_id and y.is_current where r.school_id = s.id and r.student_id is not null),
           'pending', (select count(*) from public.school_join_requests j where j.school_id = s.id and j.status = 'pending'),
           'admins', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'active', p.is_active) order by p.full_name), '[]'::jsonb)
                        from public.profiles p where p.school_id = s.id and p.role::text = 'school_admin')
         ) order by s.name), '[]'::jsonb) into v
    from public.schools s;
  return v;
end $$;

-- ------------------------------------------- school: year and sections ----
-- Everything the "শ্রেণি ও শাখা" page needs: years, the current year's sections
-- with roster numbers, and the school's teachers (for the class teacher list).
create or replace function public.school_setup()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  select jsonb_build_object(
    'code', (select code from public.schools where id = v_school),
    'year', (select jsonb_build_object('id', y.id, 'name', y.name, 'starts_on', y.starts_on, 'ends_on', y.ends_on)
               from public.school_years y where y.id = v_year),
    'years', (select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'name', y.name, 'current', y.is_current) order by y.starts_on desc), '[]'::jsonb)
                from public.school_years y where y.school_id = v_school),
    'sections', (select coalesce(jsonb_agg(jsonb_build_object(
                    'id', c.id, 'class_id', c.class_id, 'name', c.name, 'group_code', c.group_code,
                    'class_teacher_id', c.class_teacher_id, 'class_teacher', t.full_name,
                    'roster', (select count(*) from public.school_roster r where r.section_id = c.id),
                    'matched', (select count(*) from public.school_roster r where r.section_id = c.id and r.student_id is not null)
                  ) order by c.class_id, c.sort, c.name), '[]'::jsonb)
                   from public.school_sections c left join public.profiles t on t.id = c.class_teacher_id
                  where c.year_id = v_year),
    'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name) order by p.full_name), '[]'::jsonb)
                   from public.profiles p where p.school_id = v_school and p.role::text in ('school_teacher', 'school_admin') and p.is_active),
    'pending', (select count(*) from public.school_join_requests j where j.school_id = v_school and j.status = 'pending')
  ) into v;
  return v;
end $$;

-- Start a new academic year and make it the current one (school admin).
create or replace function public.save_school_year(p_name text, p_starts date, p_ends date)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_id uuid; v_name text := btrim(coalesce(p_name, ''));
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 20 or p_starts is null or p_ends is null or p_ends <= p_starts then
    raise exception 'bad year' using errcode = '22023', hint = 'school.error.year';
  end if;
  update public.school_years set is_current = false where school_id = v_school and is_current;
  insert into public.school_years (school_id, name, starts_on, ends_on, is_current)
  values (v_school, v_name, p_starts, p_ends, true)
  on conflict (school_id, name) do update set starts_on = excluded.starts_on, ends_on = excluded.ends_on, is_current = true
  returning id into v_id;
  return v_id;
end $$;

-- Add or change a section of the current year (school admin).
create or replace function public.save_school_section(p_id uuid, p_class smallint, p_name text, p_group text default null, p_teacher uuid default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; v_id uuid; v_name text := btrim(coalesce(p_name, ''));
        v_group text := nullif(btrim(coalesce(p_group, '')), '');
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  if v_year is null then raise exception 'no year' using errcode = 'P0002', hint = 'school.error.noYear'; end if;
  if p_class is null or p_class not between 6 and 12 then raise exception 'bad class' using errcode = '22023', hint = 'school.error.class'; end if;
  if char_length(v_name) < 1 or char_length(v_name) > 20 then raise exception 'bad name' using errcode = '22023', hint = 'school.error.section'; end if;
  if v_group is not null and (p_class < 9 or v_group not in ('science', 'commerce', 'arts')) then
    raise exception 'bad group' using errcode = '22023', hint = 'school.error.group';
  end if;
  if p_teacher is not null and not exists (select 1 from public.profiles where id = p_teacher and school_id = v_school
                                             and role::text in ('school_teacher', 'school_admin')) then
    raise exception 'not our teacher' using errcode = '22023', hint = 'school.error.teacher';
  end if;
  if exists (select 1 from public.school_sections where year_id = v_year and class_id = p_class and lower(name) = lower(v_name) and id is distinct from p_id) then
    raise exception 'exists' using errcode = '23505', hint = 'school.error.sectionExists';
  end if;
  if p_id is null then
    insert into public.school_sections (school_id, year_id, class_id, name, group_code, class_teacher_id)
    values (v_school, v_year, p_class, v_name, v_group, p_teacher) returning id into v_id;
  else
    update public.school_sections set class_id = p_class, name = v_name, group_code = v_group, class_teacher_id = p_teacher
     where id = p_id and school_id = v_school returning id into v_id;
    if v_id is null then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  end if;
  return v_id;
end $$;

-- A section with students on its roster cannot be deleted.
create or replace function public.delete_school_section(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if exists (select 1 from public.school_roster where section_id = p_id) then
    raise exception 'has students' using errcode = '23503', hint = 'school.error.sectionHasStudents';
  end if;
  delete from public.school_sections where id = p_id and school_id = public.my_school_id();
  if not found then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
end $$;

-- ---------------------------------------------------- roster from Excel ----
-- p_rows: [{class, section, roll, name, code?, group?, phones: [...]}], phones already as 8801XXXXXXXXX.
-- Sections missing in the current year are created. A row with the same section
-- and roll is updated (name, code, phones); the student link is kept.
-- Returns {added, updated, sections_added, errors: [{row, error}]}; rows with errors are skipped.
create or replace function public.import_school_roster(p_rows jsonb)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; v_yname text; v_prefix text;
        r jsonb; i int := 0; v_class int; v_sec text; v_roll int; v_name text; v_code text; v_group text;
        v_phones text[]; v_section uuid; v_existing public.school_roster;
        n_add int := 0; n_upd int := 0; n_sec int := 0; v_errors jsonb := '[]'::jsonb;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  select id, name into v_year, v_yname from public.school_years where school_id = v_school and is_current;
  if v_year is null then raise exception 'no year' using errcode = 'P0002', hint = 'school.error.noYear'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 3000 then
    raise exception 'too many rows' using errcode = '22023', hint = 'school.error.rosterSize';
  end if;
  select coalesce(code, 'SCH') into v_prefix from public.schools where id = v_school;
  for r in select * from jsonb_array_elements(p_rows) loop
    i := i + 1;
    begin
      v_class := (r ->> 'class')::int;
      v_sec   := btrim(coalesce(r ->> 'section', ''));
      v_roll  := (r ->> 'roll')::int;
      v_name  := btrim(coalesce(r ->> 'name', ''));
      v_group := nullif(btrim(coalesce(r ->> 'group', '')), '');
      v_phones := array(select distinct x from jsonb_array_elements_text(coalesce(r -> 'phones', '[]'::jsonb)) x where x <> '');
      if v_class is null or v_class not between 6 and 12 then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.class'); continue; end if;
      if char_length(v_sec) not between 1 and 20 then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.section'); continue; end if;
      if v_roll is null or v_roll not between 1 and 999 then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.roll'); continue; end if;
      if char_length(v_name) not between 1 and 120 then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.name'); continue; end if;
      if cardinality(v_phones) > 3 or exists (select 1 from unnest(v_phones) x where x !~ '^8801[3-9][0-9]{8}$') then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.phone'); continue; end if;
      if v_group is not null and (v_class < 9 or v_group not in ('science', 'commerce', 'arts')) then v_group := null; end if;

      select id into v_section from public.school_sections where year_id = v_year and class_id = v_class and lower(name) = lower(v_sec);
      if v_section is null then
        insert into public.school_sections (school_id, year_id, class_id, name, group_code)
        values (v_school, v_year, v_class, v_sec, v_group) returning id into v_section;
        n_sec := n_sec + 1;
      end if;

      v_code := public.norm_school_code(r ->> 'code');
      if v_code = '' then
        v_code := v_prefix || '-' || right(regexp_replace(v_yname, '\D', '', 'g'), 2) || '-'
                  || lpad(v_class::text, 2, '0') || v_sec || '-' || v_roll::text;
        v_code := public.norm_school_code(v_code);
      end if;
      if char_length(v_code) not between 3 and 40 then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.code'); continue; end if;

      select * into v_existing from public.school_roster where section_id = v_section and roll = v_roll;
      if exists (select 1 from public.school_roster where school_id = v_school and school_code = v_code
                   and id is distinct from v_existing.id) then
        v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.codeTaken'); continue; end if;
      if v_existing.id is null then
        insert into public.school_roster (school_id, section_id, roll, name, school_code, guardian_phones)
        values (v_school, v_section, v_roll, v_name, v_code, v_phones);
        n_add := n_add + 1;
      else
        update public.school_roster set name = v_name, school_code = v_code, guardian_phones = v_phones, updated_at = now()
         where id = v_existing.id;
        n_upd := n_upd + 1;
      end if;
    exception when invalid_text_representation or numeric_value_out_of_range then
      v_errors := v_errors || jsonb_build_object('row', i, 'error', 'school.roster.err.number');
    end;
  end loop;
  return jsonb_build_object('added', n_add, 'updated', n_upd, 'sections_added', n_sec, 'errors', v_errors);
end $$;

-- The roster of one section (or all of the current year), with who is linked.
create or replace function public.school_roster_list(p_section uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_admin boolean := public.is_school_admin(); v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'section_id', c.id, 'class_id', c.class_id, 'section', c.name, 'roll', r.roll, 'name', r.name,
           'school_code', r.school_code,
           -- guardian numbers are for SMS: only the school admin sees them
           'phones', case when v_admin then to_jsonb(r.guardian_phones) else '[]'::jsonb end,
           'student_id', r.student_id, 'student_name', p.full_name, 'student_code', p.student_code
         ) order by c.class_id, c.sort, c.name, r.roll), '[]'::jsonb) into v
    from public.school_roster r
    join public.school_sections c on c.id = r.section_id
    join public.school_years y on y.id = c.year_id and y.is_current
    left join public.profiles p on p.id = r.student_id
   where r.school_id = v_school and (p_section is null or c.id = p_section);
  return v;
end $$;

create or replace function public.delete_roster_row(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare v public.school_roster;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  delete from public.school_roster where id = p_id and school_id = public.my_school_id() returning * into v;
  if v.id is null then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  -- the student stays in the school, only the roster line goes
  update public.profiles set roster_id = null where roster_id = p_id;
end $$;

-- ------------------------------------------------ student: join a school ----
-- Picking a registered school asks to join it; the link waits for the school.
create or replace function public.set_my_school(p_school_id uuid, p_name text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.schools; me public.profiles; v_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if auth.uid() is null or public.current_user_role()::text <> 'student' then
    raise exception 'students only' using errcode = '42501';
  end if;
  select * into me from public.profiles where id = auth.uid();
  if p_school_id is not null then
    select * into s from public.schools where id = p_school_id;
    if not found then raise exception 'no such school' using errcode = 'P0002', hint = 'school.error.notFound'; end if;
    if me.school_id = s.id then
      return jsonb_build_object('school_id', s.id, 'name', s.name, 'registered', s.is_registered, 'status', 'approved');
    end if;
    -- leaving the old school: drop the roster link and any old request
    update public.school_roster set student_id = null where student_id = me.id;
    delete from public.school_join_requests where student_id = me.id;
    if s.is_registered then
      update public.profiles set school_id = null, roster_id = null, requested_school_id = s.id, school_name = s.name where id = me.id;
      insert into public.school_join_requests (student_id, school_id) values (me.id, s.id);
      return jsonb_build_object('school_id', null, 'name', s.name, 'registered', true, 'status', 'pending');
    end if;
    update public.profiles set school_id = null, roster_id = null, requested_school_id = null, school_name = s.name where id = me.id;
    return jsonb_build_object('school_id', null, 'name', s.name, 'registered', false, 'status', null);
  end if;
  if v_name is not null and char_length(v_name) > 150 then
    raise exception 'name too long' using errcode = '22023', hint = 'school.error.name';
  end if;
  update public.school_roster set student_id = null where student_id = me.id;
  delete from public.school_join_requests where student_id = me.id;
  update public.profiles set school_id = null, roster_id = null, requested_school_id = null, school_name = v_name where id = me.id;
  return jsonb_build_object('school_id', null, 'name', v_name, 'registered', false, 'status', null);
end $$;

-- Link a student to a roster line (or to the school only) and close the request.
create or replace function public.link_school_student(p_student uuid, p_school uuid, p_roster uuid, p_how text, p_by uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_roster is not null then
    update public.school_roster set student_id = null where student_id = p_student and id <> p_roster;
    update public.school_roster set student_id = p_student, updated_at = now() where id = p_roster;
  end if;
  update public.profiles set school_id = p_school, requested_school_id = null, roster_id = p_roster where id = p_student;
  update public.school_join_requests set status = 'approved', roster_id = p_roster, how = p_how, decided_by = p_by, decided_at = now()
   where student_id = p_student;
end $$;
revoke all on function public.link_school_student(uuid, uuid, uuid, text, uuid) from public, anon, authenticated;

-- The student tells the school who they are: the school ID from the list
-- (joins at once), or section + roll (the school approves).
create or replace function public.request_school_match(p_section uuid default null, p_roll integer default null, p_code text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me public.profiles; r public.school_roster; c public.school_sections; v_code text := public.norm_school_code(p_code);
begin
  select * into me from public.profiles where id = auth.uid() and is_active;
  if not found or me.role::text <> 'student' then raise exception 'students only' using errcode = '42501'; end if;
  if me.requested_school_id is null then raise exception 'no request' using errcode = 'P0002', hint = 'school.join.err.noSchool'; end if;
  if v_code <> '' then
    select r2.* into r from public.school_roster r2
      join public.school_sections c2 on c2.id = r2.section_id
      join public.school_years y on y.id = c2.year_id and y.is_current
     where r2.school_id = me.requested_school_id and r2.school_code = v_code;
    if r.id is null then raise exception 'no such id' using errcode = 'P0002', hint = 'school.join.err.code'; end if;
    select * into c from public.school_sections where id = r.section_id;
    if c.class_id <> me.class_id then raise exception 'other class' using errcode = '22023', hint = 'school.join.err.class'; end if;
    if r.student_id is not null and r.student_id <> me.id then
      raise exception 'taken' using errcode = '23505', hint = 'school.join.err.taken';
    end if;
    update public.school_join_requests set section_id = r.section_id, roll = r.roll where student_id = me.id;
    perform public.link_school_student(me.id, me.requested_school_id, r.id, 'code', null);
    return jsonb_build_object('status', 'approved', 'section', c.name, 'roll', r.roll);
  end if;
  select * into c from public.school_sections where id = p_section and school_id = me.requested_school_id;
  if c.id is null or c.class_id <> me.class_id then raise exception 'bad section' using errcode = '22023', hint = 'school.join.err.section'; end if;
  if p_roll is null or p_roll not between 1 and 999 then raise exception 'bad roll' using errcode = '22023', hint = 'school.join.err.roll'; end if;
  select * into r from public.school_roster where section_id = c.id and roll = p_roll and student_id is null;
  insert into public.school_join_requests (student_id, school_id, section_id, roll, roster_id, status)
  values (me.id, me.requested_school_id, c.id, p_roll, r.id, 'pending')
  on conflict (student_id) do update set school_id = excluded.school_id, section_id = excluded.section_id, roll = excluded.roll,
     roster_id = excluded.roster_id, status = 'pending', decided_by = null, decided_at = null, created_at = now();
  return jsonb_build_object('status', 'pending', 'section', c.name, 'roll', p_roll);
end $$;

-- The student's school, the join state, and the sections of their class (for the form).
create or replace function public.my_school()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'school_id', p.school_id,
           'name', coalesce(s.name, rq.name, p.school_name),
           'registered', coalesce(s.is_registered, rq.is_registered, false),
           'status', case when p.school_id is not null then 'approved'
                          when p.requested_school_id is not null then coalesce(j.status, 'pending') end,
           'requested_school_id', p.requested_school_id,
           'section', coalesce(rc.name, jc.name), 'roll', coalesce(r.roll, j.roll), 'school_code', r.school_code,
           'request', case when j.student_id is not null then jsonb_build_object('status', j.status, 'section', jc.name, 'roll', j.roll, 'how', j.how) end,
           'sections', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.sort, c.name), '[]'::jsonb)
                          from public.school_sections c join public.school_years y on y.id = c.year_id and y.is_current
                         where c.school_id = coalesce(p.requested_school_id, p.school_id) and c.class_id = p.class_id))
    from public.profiles p
    left join public.schools s on s.id = p.school_id
    left join public.schools rq on rq.id = p.requested_school_id
    left join public.school_roster r on r.id = p.roster_id
    left join public.school_sections rc on rc.id = r.section_id
    left join public.school_join_requests j on j.student_id = p.id
    left join public.school_sections jc on jc.id = j.section_id
   where p.id = auth.uid()
$$;

-- ----------------------------------------------- school: approve requests ----
create or replace function public.school_join_list()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'student_id', p.id, 'name', p.full_name, 'student_code', p.student_code, 'class_id', p.class_id,
           'section_id', j.section_id, 'section', c.name, 'roll', j.roll, 'created_at', j.created_at,
           -- the roster line with that section and roll, if the Excel list has one
           'roster', case when r.id is not null then jsonb_build_object('id', r.id, 'name', r.name, 'school_code', r.school_code) end
         ) order by j.created_at), '[]'::jsonb) into v
    from public.school_join_requests j
    join public.profiles p on p.id = j.student_id and p.requested_school_id = v_school
    left join public.school_sections c on c.id = j.section_id
    left join public.school_roster r on r.section_id = j.section_id and r.roll = j.roll and r.student_id is null
   where j.school_id = v_school and j.status = 'pending';
  return v;
end $$;

-- Approve (linking to the roster line of that section and roll when there is one) or refuse.
create or replace function public.decide_school_join(p_student uuid, p_approve boolean)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); j public.school_join_requests; p public.profiles; v_roster uuid;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into j from public.school_join_requests where student_id = p_student and school_id = v_school and status = 'pending';
  select * into p from public.profiles where id = p_student and requested_school_id = v_school;
  if j.student_id is null or p.id is null then raise exception 'no request' using errcode = 'P0002', hint = 'school.join.err.gone'; end if;
  if not p_approve then
    update public.school_join_requests set status = 'rejected', decided_by = auth.uid(), decided_at = now() where student_id = p_student;
    update public.profiles set requested_school_id = null where id = p_student;
    return jsonb_build_object('status', 'rejected');
  end if;
  select r.id into v_roster from public.school_roster r
   where r.section_id = j.section_id and r.roll = j.roll and r.student_id is null;
  perform public.link_school_student(p_student, v_school, v_roster, 'school', auth.uid());
  return jsonb_build_object('status', 'approved', 'roster_id', v_roster);
end $$;

-- ---------------------------------------------------------------- grants ----
revoke all on function public.norm_school_code(text) from public;
grant execute on function public.norm_school_code(text) to authenticated, service_role;
revoke all on function public.school_current_year(uuid) from public, anon;
grant execute on function public.school_current_year(uuid) to authenticated, service_role;
do $$
declare f text;
begin
  foreach f in array array[
    'public.set_school_code(uuid, text)', 'public.admin_schools()', 'public.school_setup()',
    'public.save_school_year(text, date, date)', 'public.save_school_section(uuid, smallint, text, text, uuid)',
    'public.delete_school_section(uuid)', 'public.import_school_roster(jsonb)', 'public.school_roster_list(uuid)',
    'public.delete_roster_row(uuid)', 'public.set_my_school(uuid, text)', 'public.request_school_match(uuid, integer, text)',
    'public.my_school()', 'public.school_join_list()', 'public.decide_school_join(uuid, boolean)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
grant execute on function public.link_school_student(uuid, uuid, uuid, text, uuid) to service_role;
