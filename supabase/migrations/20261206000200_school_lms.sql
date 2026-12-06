-- =============================================================================
-- D11: School LMS demo ("আমার স্কুল").
--   schools                     RBC admin adds schools; names are public (signup / settings list)
--   roles school_admin, school_teacher   accounts of one school (profiles.school_id);
--                               they get none of RBC's staff rights
--   homework, homework_submissions       a school teacher sets homework for a class; students
--                               of that school and class answer (text and/or photos); the
--                               teacher (or school admin) gives marks and a comment
-- Everything goes through the functions below; the new tables have no direct grants.
-- Photos: answer-sheets/<student id>/hw-<homework id>/..., removed after photo_keep_days
-- like exam photos; homework older than report_keep_days is deleted.
-- Safe to run more than once.
-- =============================================================================

alter type public.user_role add value if not exists 'school_admin';
alter type public.user_role add value if not exists 'school_teacher';

create table if not exists public.schools (
  id             uuid primary key default gen_random_uuid(),
  name           text not null check (char_length(btrim(name)) between 2 and 150),
  district       text check (district is null or char_length(district) <= 60),
  is_registered  boolean not null default true,   -- on the LMS (false: listed but not joined)
  created_at     timestamptz not null default now()
);
create unique index if not exists schools_name_key on public.schools (lower(btrim(name)));
alter table public.schools enable row level security;
revoke all on public.schools from anon, authenticated;
grant select (id, name, district, is_registered) on public.schools to anon, authenticated;
drop policy if exists "schools: everyone reads" on public.schools;
create policy "schools: everyone reads" on public.schools for select to anon, authenticated using (true);

alter table public.profiles add column if not exists school_id uuid references public.schools(id) on delete set null;
create index if not exists profiles_school_idx on public.profiles (school_id) where school_id is not null;

create table if not exists public.homework (
  id            uuid primary key default gen_random_uuid(),
  school_id     uuid not null references public.schools(id) on delete cascade,
  teacher_id    uuid references public.profiles(id) on delete set null,
  class_id      smallint not null check (class_id between 6 and 12),
  subject       text not null check (char_length(btrim(subject)) between 1 and 80),
  title         text not null check (char_length(btrim(title)) between 1 and 150),
  instructions  text check (instructions is null or char_length(instructions) <= 4000),
  total_marks   numeric(5,1) not null default 10 check (total_marks > 0 and total_marks <= 200),
  due_at        timestamptz not null,
  created_at    timestamptz not null default now()
);
create index if not exists homework_school_idx on public.homework (school_id, class_id, due_at desc);

create table if not exists public.homework_submissions (
  id            uuid primary key default gen_random_uuid(),
  homework_id   uuid not null references public.homework(id) on delete cascade,
  student_id    uuid not null references public.profiles(id) on delete cascade,
  answer_text   text check (answer_text is null or char_length(answer_text) <= 5000),
  image_paths   text[] not null default '{}' check (cardinality(image_paths) <= 4),
  submitted_at  timestamptz not null default now(),
  marks         numeric(5,1),
  feedback      text check (feedback is null or char_length(feedback) <= 2000),
  marked_by     uuid references public.profiles(id) on delete set null,
  marked_at     timestamptz,
  unique (homework_id, student_id)
);
alter table public.homework enable row level security;
alter table public.homework_submissions enable row level security;
revoke all on public.homework, public.homework_submissions from anon, authenticated;

-- ------------------------------------------------------------- helpers ----
create or replace function public.my_school_id()
returns uuid
language sql stable security definer set search_path = '' as $$
  select p.school_id from public.profiles p where p.id = auth.uid() and p.is_active
$$;

create or replace function public.is_school_staff()
returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_user_role()::text in ('school_admin', 'school_teacher'), false)
     and public.my_school_id() is not null
$$;

create or replace function public.is_school_admin()
returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.current_user_role()::text = 'school_admin', false) and public.my_school_id() is not null
$$;

-- Can the signed-in school staff member see this student's files? (storage policy)
create or replace function public.school_staff_sees(p_folder text)
returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_school_staff() and exists (
    select 1 from public.profiles s
     where s.id::text = p_folder and s.school_id = public.my_school_id())
$$;

drop policy if exists "answer-sheets: school staff read their students" on storage.objects;
create policy "answer-sheets: school staff read their students" on storage.objects for select to authenticated
  using (bucket_id = 'answer-sheets' and public.school_staff_sees((storage.foldername(name))[1]));

-- Students may not move themselves into a school by editing the row; staff never change school.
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
    or new.school_id   is distinct from old.school_id then
      raise exception 'only an admin can change these profile fields' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;

-- --------------------------------------------------- student: my school ----
-- p_school_id: a school from the list; or null with p_name for "Others" (not on the LMS).
create or replace function public.set_my_school(p_school_id uuid, p_name text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.schools; v_name text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if auth.uid() is null or public.current_user_role()::text <> 'student' then
    raise exception 'students only' using errcode = '42501';
  end if;
  if p_school_id is not null then
    select * into s from public.schools where id = p_school_id;
    if not found then raise exception 'no such school' using errcode = 'P0002', hint = 'school.error.notFound'; end if;
    update public.profiles set school_id = s.id, school_name = s.name where id = auth.uid();
    return jsonb_build_object('school_id', s.id, 'name', s.name, 'registered', s.is_registered);
  end if;
  if v_name is not null and char_length(v_name) > 150 then
    raise exception 'name too long' using errcode = '22023', hint = 'school.error.name';
  end if;
  update public.profiles set school_id = null, school_name = v_name where id = auth.uid();
  return jsonb_build_object('school_id', null, 'name', v_name, 'registered', false);
end $$;

-- The student's school and whether it is on the LMS.
create or replace function public.my_school()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
           'school_id', p.school_id,
           'name', coalesce(s.name, p.school_name),
           'registered', coalesce(s.is_registered, false))
    from public.profiles p left join public.schools s on s.id = p.school_id
   where p.id = auth.uid()
$$;

-- Homework for the student's class at their (registered) school, with their answer.
create or replace function public.my_homework()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', h.id, 'subject', h.subject, 'title', h.title, 'instructions', h.instructions,
           'total_marks', h.total_marks, 'due_at', h.due_at, 'created_at', h.created_at,
           'teacher_name', t.full_name, 'open', h.due_at > now(),
           'submitted_at', x.submitted_at, 'answer_text', x.answer_text, 'image_paths', coalesce(to_jsonb(x.image_paths), '[]'::jsonb),
           'marks', x.marks, 'feedback', x.feedback, 'marked_at', x.marked_at
         ) order by h.due_at desc), '[]'::jsonb)
    from public.profiles p
    join public.schools s on s.id = p.school_id and s.is_registered
    join public.homework h on h.school_id = p.school_id and h.class_id = p.class_id
    left join public.profiles t on t.id = h.teacher_id
    left join public.homework_submissions x on x.homework_id = h.id and x.student_id = p.id
   where p.id = auth.uid() and public.current_user_role()::text = 'student'
     and h.created_at >= public.report_cutoff()
$$;

create or replace function public.submit_homework(p_homework_id uuid, p_text text, p_paths text[])
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare h public.homework; p public.profiles; x public.homework_submissions;
        v_text text := nullif(btrim(coalesce(p_text, '')), ''); v_paths text[] := coalesce(p_paths, '{}'); v_path text;
begin
  select * into p from public.profiles where id = auth.uid() and is_active;
  if not found or p.role::text <> 'student' then raise exception 'students only' using errcode = '42501'; end if;
  select * into h from public.homework where id = p_homework_id;
  if not found or h.school_id is distinct from p.school_id or h.class_id is distinct from p.class_id
     or not exists (select 1 from public.schools s where s.id = h.school_id and s.is_registered) then
    raise exception 'not your homework' using errcode = '42501', hint = 'school.error.notYours';
  end if;
  if h.due_at <= now() then raise exception 'closed' using errcode = '22023', hint = 'school.error.closed'; end if;
  if v_text is null and cardinality(v_paths) = 0 then raise exception 'empty' using errcode = '22023', hint = 'school.error.empty'; end if;
  if cardinality(v_paths) > 4 then raise exception 'too many photos' using errcode = '22023', hint = 'exam.error.tooManyPhotos'; end if;
  if v_text is not null and char_length(v_text) > 5000 then raise exception 'too long' using errcode = '22023', hint = 'school.error.tooLong'; end if;
  foreach v_path in array v_paths loop
    if v_path not like p.id::text || '/hw-' || h.id::text || '/%' or v_path like '%..%' then
      raise exception 'bad photo path' using errcode = '22023';
    end if;
  end loop;
  select * into x from public.homework_submissions where homework_id = h.id and student_id = p.id;
  if found and x.marks is not null then raise exception 'already marked' using errcode = '22023', hint = 'school.error.marked'; end if;
  insert into public.homework_submissions as s (homework_id, student_id, answer_text, image_paths, submitted_at)
  values (h.id, p.id, v_text, v_paths, now())
  on conflict (homework_id, student_id) do update
    set answer_text = excluded.answer_text, image_paths = excluded.image_paths, submitted_at = now()
  returning * into x;
  return jsonb_build_object('id', x.id, 'submitted_at', x.submitted_at);
end $$;

-- ----------------------------------------------------- RBC admin: schools ----
create or replace function public.admin_schools()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.id, 'name', s.name, 'district', s.district, 'is_registered', s.is_registered,
           'students', (select count(*) from public.profiles p where p.school_id = s.id and p.role::text = 'student'),
           'teachers', (select count(*) from public.profiles p where p.school_id = s.id and p.role::text = 'school_teacher'),
           'homework', (select count(*) from public.homework h where h.school_id = s.id),
           'admins', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'active', p.is_active) order by p.full_name), '[]'::jsonb)
                        from public.profiles p where p.school_id = s.id and p.role::text = 'school_admin')
         ) order by s.name), '[]'::jsonb) into v
    from public.schools s;
  return v;
end $$;

create or replace function public.save_school(p_id uuid, p_name text, p_district text default null, p_registered boolean default true)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_name text := btrim(coalesce(p_name, ''));
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 150 then
    raise exception 'bad name' using errcode = '22023', hint = 'school.error.name';
  end if;
  if exists (select 1 from public.schools where lower(btrim(name)) = lower(v_name) and id is distinct from p_id) then
    raise exception 'exists' using errcode = '23505', hint = 'school.error.exists';
  end if;
  if p_id is null then
    insert into public.schools (name, district, is_registered) values (v_name, nullif(btrim(coalesce(p_district, '')), ''), coalesce(p_registered, true))
    returning id into v_id;
  else
    update public.schools set name = v_name, district = nullif(btrim(coalesce(p_district, '')), ''), is_registered = coalesce(p_registered, true)
     where id = p_id returning id into v_id;
    if v_id is null then raise exception 'no such school' using errcode = 'P0002', hint = 'school.error.notFound'; end if;
    update public.profiles set school_name = v_name where school_id = v_id;
  end if;
  return v_id;
end $$;

-- ----------------------------------------------- school admin / teacher ----
-- The school, its people and homework totals. School staff only.
create or replace function public.school_overview()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select jsonb_build_object(
    'school', (select jsonb_build_object('id', s.id, 'name', s.name, 'district', s.district) from public.schools s where s.id = v_school),
    'teachers', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name, 'phone', p.phone, 'active', p.is_active) order by p.full_name), '[]'::jsonb)
                   from public.profiles p where p.school_id = v_school and p.role::text = 'school_teacher'),
    'admins', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.full_name) order by p.full_name), '[]'::jsonb)
                   from public.profiles p where p.school_id = v_school and p.role::text = 'school_admin'),
    'students', (select count(*) from public.profiles p where p.school_id = v_school and p.role::text = 'student' and p.enrolled_at is not null),
    'homework', (select count(*) from public.homework h where h.school_id = v_school and h.created_at >= public.report_cutoff()),
    'submissions', (select count(*) from public.homework_submissions x join public.homework h on h.id = x.homework_id
                     where h.school_id = v_school and h.created_at >= public.report_cutoff()),
    'to_mark', (select count(*) from public.homework_submissions x join public.homework h on h.id = x.homework_id
                 where h.school_id = v_school and x.marks is null)
  ) into v;
  return v;
end $$;

-- Students of the school with their homework totals (school admin and teachers).
create or replace function public.school_students()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(x.j order by x.class_id, x.name), '[]'::jsonb) into v from (
    select p.class_id, p.full_name as name, jsonb_build_object(
             'id', p.id, 'name', p.full_name, 'code', p.student_code, 'phone', p.phone,
             'class_id', p.class_id, 'version', p.version,
             'given', (select count(*) from public.homework h where h.school_id = v_school and h.class_id = p.class_id
                          and h.created_at >= public.report_cutoff()),
             'given_week', (select count(*) from public.homework h where h.school_id = v_school and h.class_id = p.class_id
                          and h.created_at >= now() - interval '7 days'),
             'submitted', (select count(*) from public.homework_submissions x join public.homework h on h.id = x.homework_id
                            where x.student_id = p.id and h.school_id = v_school and h.created_at >= public.report_cutoff()),
             'submitted_week', (select count(*) from public.homework_submissions x join public.homework h on h.id = x.homework_id
                            where x.student_id = p.id and h.school_id = v_school and h.created_at >= now() - interval '7 days'),
             'avg_percent', (select round(avg(100 * x.marks / h.total_marks)) from public.homework_submissions x join public.homework h on h.id = x.homework_id
                              where x.student_id = p.id and h.school_id = v_school and x.marks is not null and h.created_at >= public.report_cutoff()),
             'avg_week', (select round(avg(100 * x.marks / h.total_marks)) from public.homework_submissions x join public.homework h on h.id = x.homework_id
                              where x.student_id = p.id and h.school_id = v_school and x.marks is not null and h.created_at >= now() - interval '7 days')
           ) as j
      from public.profiles p
     where p.school_id = v_school and p.role::text = 'student' and p.enrolled_at is not null and p.is_active
  ) x;
  return v;
end $$;

-- Homework of the school (teacher: own; school admin: all), newest first.
create or replace function public.school_homework()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_admin boolean := public.is_school_admin(); v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', h.id, 'class_id', h.class_id, 'subject', h.subject, 'title', h.title, 'instructions', h.instructions,
           'total_marks', h.total_marks, 'due_at', h.due_at, 'created_at', h.created_at,
           'teacher_id', h.teacher_id, 'teacher_name', t.full_name, 'mine', h.teacher_id = auth.uid(),
           'students', (select count(*) from public.profiles p where p.school_id = v_school and p.class_id = h.class_id
                          and p.role::text = 'student' and p.enrolled_at is not null and p.is_active),
           'submitted', (select count(*) from public.homework_submissions x where x.homework_id = h.id),
           'marked', (select count(*) from public.homework_submissions x where x.homework_id = h.id and x.marks is not null)
         ) order by h.due_at desc), '[]'::jsonb) into v
    from public.homework h left join public.profiles t on t.id = h.teacher_id
   where h.school_id = v_school and (v_admin or h.teacher_id = auth.uid())
     and h.created_at >= public.report_cutoff();
  return v;
end $$;

-- A school teacher adds (p_id null) or edits their homework; a school admin may edit any of the school's.
create or replace function public.save_homework(p_id uuid, p_class smallint, p_subject text, p_title text,
                                                p_instructions text, p_total numeric, p_due timestamptz)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_id uuid; h public.homework;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  if p_class is null or p_class not between 6 and 12 then raise exception 'class' using errcode = '22023', hint = 'school.error.class'; end if;
  if char_length(btrim(coalesce(p_subject, ''))) not between 1 and 80 then raise exception 'subject' using errcode = '22023', hint = 'school.error.subject'; end if;
  if char_length(btrim(coalesce(p_title, ''))) not between 1 and 150 then raise exception 'title' using errcode = '22023', hint = 'school.error.title'; end if;
  if p_total is null or p_total <= 0 or p_total > 200 then raise exception 'marks' using errcode = '22023', hint = 'school.error.total'; end if;
  if p_due is null or (p_id is null and p_due <= now()) then raise exception 'due' using errcode = '22023', hint = 'school.error.due'; end if;
  if p_id is null then
    insert into public.homework (school_id, teacher_id, class_id, subject, title, instructions, total_marks, due_at)
    values (v_school, auth.uid(), p_class, btrim(p_subject), btrim(p_title), nullif(btrim(coalesce(p_instructions, '')), ''), p_total, p_due)
    returning id into v_id;
    return v_id;
  end if;
  select * into h from public.homework where id = p_id and school_id = v_school;
  if not found or not (public.is_school_admin() or h.teacher_id = auth.uid()) then
    raise exception 'not yours' using errcode = '42501', hint = 'school.error.notYours';
  end if;
  update public.homework set class_id = p_class, subject = btrim(p_subject), title = btrim(p_title),
         instructions = nullif(btrim(coalesce(p_instructions, '')), ''), total_marks = p_total, due_at = p_due
   where id = p_id;
  return p_id;
end $$;

create or replace function public.delete_homework(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare h public.homework;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into h from public.homework where id = p_id and school_id = public.my_school_id();
  if not found or not (public.is_school_admin() or h.teacher_id = auth.uid()) then
    raise exception 'not yours' using errcode = '42501', hint = 'school.error.notYours';
  end if;
  delete from public.homework where id = p_id;
end $$;

-- One homework with every student of that class and their answer.
create or replace function public.homework_view(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare h public.homework; v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into h from public.homework where id = p_id and school_id = public.my_school_id();
  if not found or not (public.is_school_admin() or h.teacher_id = auth.uid()) then
    raise exception 'not yours' using errcode = '42501', hint = 'school.error.notYours';
  end if;
  select jsonb_build_object(
    'homework', jsonb_build_object('id', h.id, 'class_id', h.class_id, 'subject', h.subject, 'title', h.title,
                  'instructions', h.instructions, 'total_marks', h.total_marks, 'due_at', h.due_at,
                  'teacher_name', (select full_name from public.profiles where id = h.teacher_id)),
    'students', coalesce((select jsonb_agg(jsonb_build_object(
                  'student_id', p.id, 'name', p.full_name, 'code', p.student_code,
                  'submission_id', x.id, 'submitted_at', x.submitted_at, 'answer_text', x.answer_text,
                  'image_paths', coalesce(to_jsonb(x.image_paths), '[]'::jsonb), 'marks', x.marks, 'feedback', x.feedback
                ) order by (x.id is null), x.marks is not null, p.full_name)
                  from public.profiles p
                  left join public.homework_submissions x on x.homework_id = h.id and x.student_id = p.id
                 where p.school_id = h.school_id and p.class_id = h.class_id and p.role::text = 'student'
                   and p.enrolled_at is not null and p.is_active), '[]'::jsonb)
  ) into v;
  return v;
end $$;

create or replace function public.mark_homework(p_submission_id uuid, p_marks numeric, p_feedback text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare h public.homework; x public.homework_submissions;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into x from public.homework_submissions where id = p_submission_id;
  select * into h from public.homework where id = x.homework_id and school_id = public.my_school_id();
  if x.id is null or h.id is null or not (public.is_school_admin() or h.teacher_id = auth.uid()) then
    raise exception 'not yours' using errcode = '42501', hint = 'school.error.notYours';
  end if;
  if p_marks is null or p_marks < 0 or p_marks > h.total_marks then
    raise exception 'marks' using errcode = '22023', hint = 'school.error.marks';
  end if;
  update public.homework_submissions
     set marks = p_marks, feedback = nullif(btrim(coalesce(p_feedback, '')), ''), marked_by = auth.uid(), marked_at = now()
   where id = x.id;
end $$;

-- ------------------------------------------------ retention (see D10) ----
create or replace function public.old_report_photos()
returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(t.path), '{}') from (
    select p.path
      from public.exam_attempts a
      join public.attempt_answers aa on aa.attempt_id = a.id
      cross join lateral unnest(aa.image_paths) as p(path)
     where coalesce(a.submitted_at, a.started_at) < now() - make_interval(days => public.photo_keep_days())
    union all
    select p.path
      from public.homework_submissions x
      cross join lateral unnest(x.image_paths) as p(path)
     where x.submitted_at < now() - make_interval(days => public.photo_keep_days())
  ) t
$$;

create or replace function public.clear_old_report_photos(p_paths text[])
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer; v_m integer;
begin
  update public.attempt_answers set image_paths = '{}' where image_paths && p_paths;
  get diagnostics v_n = row_count;
  update public.homework_submissions set image_paths = '{}' where image_paths && p_paths;
  get diagnostics v_m = row_count;
  return v_n + v_m;
end $$;

create or replace function public.purge_old_reports()
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer; v_m integer;
begin
  delete from public.exam_attempts a where coalesce(a.submitted_at, a.started_at) < public.report_cutoff();
  get diagnostics v_n = row_count;
  delete from public.homework h where h.created_at < public.report_cutoff();
  get diagnostics v_m = row_count;
  return v_n + v_m;
end $$;

-- ---------------------------------------------------------------- grants ----
do $$
declare f text;
begin
  foreach f in array array[
    'public.my_school_id()', 'public.is_school_staff()', 'public.is_school_admin()', 'public.school_staff_sees(text)',
    'public.set_my_school(uuid, text)', 'public.my_school()', 'public.my_homework()', 'public.submit_homework(uuid, text, text[])',
    'public.admin_schools()', 'public.save_school(uuid, text, text, boolean)', 'public.school_overview()',
    'public.school_students()', 'public.school_homework()',
    'public.save_homework(uuid, smallint, text, text, text, numeric, timestamptz)', 'public.delete_homework(uuid)',
    'public.homework_view(uuid)', 'public.mark_homework(uuid, numeric, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach f in array array['public.old_report_photos()', 'public.clear_old_report_photos(text[])', 'public.purge_old_reports()'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
