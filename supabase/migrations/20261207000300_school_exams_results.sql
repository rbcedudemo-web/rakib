-- =============================================================================
-- School LMS part 3: exams, marks, results with GPA, and the exam routine.
--
-- Rakib, 7 Dec: "GPA is the default, but each school decides its own rules."
-- So every school gets the usual Bangladesh grade table on its first exam and
-- can change the marks, the letters and the points itself.
-- =============================================================================

create table if not exists public.school_grades (
  id           uuid primary key default gen_random_uuid(),
  school_id    uuid not null references public.schools(id) on delete cascade,
  letter       text not null check (char_length(btrim(letter)) between 1 and 6),
  min_percent  numeric(5,2) not null check (min_percent between 0 and 100),
  point        numeric(3,2) not null check (point between 0 and 5),
  sort         integer not null default 0,
  unique (school_id, letter)
);

create table if not exists public.school_exams (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  year_id     uuid not null references public.school_years(id) on delete cascade,
  name        text not null check (char_length(btrim(name)) between 2 and 60),
  starts_on   date not null,
  ends_on     date not null check (ends_on >= starts_on),
  published   boolean not null default false,   -- results visible to students
  created_at  timestamptz not null default now(),
  unique (year_id, name)
);

-- One subject of one section in one exam: when it is held and what it is marked out of.
create table if not exists public.school_exam_papers (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  exam_id     uuid not null references public.school_exams(id) on delete cascade,
  section_id  uuid not null references public.school_sections(id) on delete cascade,
  subject     text not null check (char_length(btrim(subject)) between 1 and 60),
  full_marks  smallint not null default 100 check (full_marks between 1 and 200),
  pass_marks  smallint not null default 33 check (pass_marks between 0 and 200),
  on_date     date,
  starts_at   time,
  room        text check (room is null or char_length(btrim(room)) <= 20),
  sort        integer not null default 0,
  unique (exam_id, section_id, subject)
);
create index if not exists exam_papers_section_idx on public.school_exam_papers (section_id);

create table if not exists public.school_exam_marks (
  id          uuid primary key default gen_random_uuid(),
  paper_id    uuid not null references public.school_exam_papers(id) on delete cascade,
  roster_id   uuid not null references public.school_roster(id) on delete cascade,
  marks       numeric(5,2) check (marks is null or marks >= 0),
  absent      boolean not null default false,
  given_by    uuid references public.profiles(id) on delete set null,
  given_at    timestamptz not null default now(),
  unique (paper_id, roster_id)
);

alter table public.school_grades enable row level security;
alter table public.school_exams enable row level security;
alter table public.school_exam_papers enable row level security;
alter table public.school_exam_marks enable row level security;
revoke all on public.school_grades, public.school_exams, public.school_exam_papers, public.school_exam_marks from anon, authenticated;
grant all on public.school_grades, public.school_exams, public.school_exam_papers, public.school_exam_marks to service_role;

-- --------------------------------------------------------------- grades ----
-- The usual Bangladesh table, put in once per school and editable after.
create or replace function public.seed_school_grades(p_school uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.school_grades where school_id = p_school) then return; end if;
  insert into public.school_grades (school_id, letter, min_percent, point, sort) values
    (p_school, 'A+', 80, 5.00, 1), (p_school, 'A', 70, 4.00, 2), (p_school, 'A-', 60, 3.50, 3),
    (p_school, 'B', 50, 3.00, 4), (p_school, 'C', 40, 2.00, 5), (p_school, 'D', 33, 1.00, 6),
    (p_school, 'F', 0, 0.00, 7);
end $$;
revoke all on function public.seed_school_grades(uuid) from public, anon, authenticated;

create or replace function public.school_grade_table()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id();
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', g.id, 'letter', g.letter, 'min_percent', g.min_percent, 'point', g.point)
                   order by g.min_percent desc), '[]'::jsonb)
            from public.school_grades g where g.school_id = v_school);
end $$;

-- p_rows: [{letter, min_percent, point}] — replaces the school's whole table.
create or replace function public.save_school_grades(p_rows jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); r jsonb; n int := 0;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 2 and 12 then
    raise exception 'bad grades' using errcode = '22023', hint = 'school.error.grades';
  end if;
  delete from public.school_grades where school_id = v_school;
  for r in select * from jsonb_array_elements(p_rows) loop
    n := n + 1;
    insert into public.school_grades (school_id, letter, min_percent, point, sort)
    values (v_school, btrim(r ->> 'letter'), (r ->> 'min_percent')::numeric, (r ->> 'point')::numeric, n);
  end loop;
  return n;
end $$;

-- The letter and point of a percentage, by this school's own table.
create or replace function public.grade_of(p_school uuid, p_percent numeric)
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('letter', g.letter, 'point', g.point)
    from public.school_grades g
   where g.school_id = p_school and p_percent >= g.min_percent
   order by g.min_percent desc limit 1
$$;

-- ----------------------------------------------------------------- exams ----
create or replace function public.save_school_exam(p_id uuid, p_name text, p_starts date, p_ends date)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid; v_id uuid; v_old text;
        v_name text := btrim(coalesce(p_name, ''));
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  if v_year is null then raise exception 'no year' using errcode = 'P0002', hint = 'school.error.noYear'; end if;
  if char_length(v_name) < 2 or char_length(v_name) > 60 or p_starts is null or p_ends is null or p_ends < p_starts then
    raise exception 'bad exam' using errcode = '22023', hint = 'school.error.exam';
  end if;
  perform public.seed_school_grades(v_school);
  if p_id is null then
    insert into public.school_exams (school_id, year_id, name, starts_on, ends_on)
    values (v_school, v_year, v_name, p_starts, p_ends) returning id into v_id;
    insert into public.school_calendar (school_id, year_id, starts_on, ends_on, title, kind)
    values (v_school, v_year, p_starts, p_ends, v_name, 'exam');
  else
    select name into v_old from public.school_exams where id = p_id and school_id = v_school;
    update public.school_exams set name = v_name, starts_on = p_starts, ends_on = p_ends
     where id = p_id and school_id = v_school returning id into v_id;
    if v_id is null then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
    -- keep the exam's line on the academic calendar in step with it
    update public.school_calendar set title = v_name, starts_on = p_starts, ends_on = p_ends
     where school_id = v_school and kind = 'exam' and title = v_old;
  end if;
  return v_id;
end $$;

create or replace function public.publish_school_exam(p_id uuid, p_published boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  update public.school_exams set published = coalesce(p_published, false)
   where id = p_id and school_id = public.my_school_id();
  if not found then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
end $$;

create or replace function public.delete_school_exam(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if exists (select 1 from public.school_exam_marks m join public.school_exam_papers p on p.id = m.paper_id where p.exam_id = p_id) then
    raise exception 'has marks' using errcode = '23503', hint = 'school.error.examHasMarks';
  end if;
  delete from public.school_exams where id = p_id and school_id = public.my_school_id();
  if not found then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
end $$;

-- Every exam of the current year, with how many papers and how far the marking is.
create or replace function public.school_exams_list()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_year uuid;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  v_year := public.school_current_year(v_school);
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'id', e.id, 'name', e.name, 'starts_on', e.starts_on, 'ends_on', e.ends_on, 'published', e.published,
            'papers', (select count(*) from public.school_exam_papers p where p.exam_id = e.id),
            'sections', (select count(distinct p.section_id) from public.school_exam_papers p where p.exam_id = e.id),
            'marked', (select count(*) from public.school_exam_marks m join public.school_exam_papers p on p.id = m.paper_id where p.exam_id = e.id),
            'expected', (select coalesce(sum((select count(*) from public.school_roster r where r.section_id = p.section_id)), 0)
                           from public.school_exam_papers p where p.exam_id = e.id)
          ) order by e.starts_on desc), '[]'::jsonb)
            from public.school_exams e where e.year_id = v_year);
end $$;

-- One exam: its papers for one section (or all), with the exam routine.
create or replace function public.school_exam_papers_list(p_exam uuid, p_section uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id();
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'id', p.id, 'section_id', c.id, 'class_id', c.class_id, 'section', c.name, 'subject', p.subject,
            'full_marks', p.full_marks, 'pass_marks', p.pass_marks, 'on_date', p.on_date, 'starts_at', p.starts_at, 'room', p.room,
            'students', (select count(*) from public.school_roster r where r.section_id = c.id),
            'marked', (select count(*) from public.school_exam_marks m where m.paper_id = p.id)
          ) order by p.on_date nulls last, p.starts_at nulls last, c.class_id, c.name, p.sort), '[]'::jsonb)
            from public.school_exam_papers p join public.school_sections c on c.id = p.section_id
           where p.exam_id = p_exam and p.school_id = v_school and (p_section is null or c.id = p_section));
end $$;

create or replace function public.save_exam_paper(p_id uuid, p_exam uuid, p_section uuid, p_subject text,
  p_full smallint default 100, p_pass smallint default 33, p_date date default null, p_time time default null, p_room text default null)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v_id uuid; v_subject text := btrim(coalesce(p_subject, ''));
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if char_length(v_subject) < 1 or char_length(v_subject) > 60 then
    raise exception 'bad subject' using errcode = '22023', hint = 'school.error.subject';
  end if;
  if coalesce(p_full, 100) < 1 or coalesce(p_pass, 33) > coalesce(p_full, 100) then
    raise exception 'bad marks' using errcode = '22023', hint = 'school.error.fullMarks';
  end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school)
     or not exists (select 1 from public.school_exams where id = p_exam and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  if p_id is null then
    insert into public.school_exam_papers (school_id, exam_id, section_id, subject, full_marks, pass_marks, on_date, starts_at, room)
    values (v_school, p_exam, p_section, v_subject, coalesce(p_full, 100), coalesce(p_pass, 33), p_date, p_time, nullif(btrim(coalesce(p_room, '')), ''))
    on conflict (exam_id, section_id, subject) do update
      set full_marks = excluded.full_marks, pass_marks = excluded.pass_marks, on_date = excluded.on_date,
          starts_at = excluded.starts_at, room = excluded.room
    returning id into v_id;
  else
    update public.school_exam_papers set subject = v_subject, full_marks = coalesce(p_full, 100), pass_marks = coalesce(p_pass, 33),
           on_date = p_date, starts_at = p_time, room = nullif(btrim(coalesce(p_room, '')), '')
     where id = p_id and school_id = v_school returning id into v_id;
    if v_id is null then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.delete_exam_paper(p_id uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  delete from public.school_exam_papers where id = p_id and school_id = public.my_school_id();
  if not found then raise exception 'not found' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
end $$;

-- ----------------------------------------------------------------- marks ----
create or replace function public.exam_paper_marks(p_paper uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); p public.school_exam_papers;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into p from public.school_exam_papers where id = p_paper and school_id = v_school;
  if p.id is null then raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  return jsonb_build_object(
    'paper', jsonb_build_object('id', p.id, 'subject', p.subject, 'full_marks', p.full_marks, 'pass_marks', p.pass_marks,
               'section', (select jsonb_build_object('id', c.id, 'class_id', c.class_id, 'name', c.name) from public.school_sections c where c.id = p.section_id),
               'exam', (select e.name from public.school_exams e where e.id = p.exam_id)),
    'students', (select coalesce(jsonb_agg(jsonb_build_object('roster_id', r.id, 'roll', r.roll, 'name', r.name,
                   'marks', m.marks, 'absent', coalesce(m.absent, false)) order by r.roll), '[]'::jsonb)
                   from public.school_roster r left join public.school_exam_marks m on m.roster_id = r.id and m.paper_id = p.id
                  where r.section_id = p.section_id));
end $$;

-- p_marks: [{roster_id, marks, absent}]
create or replace function public.save_exam_marks(p_paper uuid, p_marks jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); p public.school_exam_papers; m jsonb; v numeric; n int := 0;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  select * into p from public.school_exam_papers where id = p_paper and school_id = v_school;
  if p.id is null then raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours'; end if;
  for m in select * from jsonb_array_elements(coalesce(p_marks, '[]'::jsonb)) loop
    if not exists (select 1 from public.school_roster r where r.id = (m ->> 'roster_id')::uuid and r.section_id = p.section_id) then
      continue;
    end if;
    v := nullif(m ->> 'marks', '')::numeric;
    if v is not null and (v < 0 or v > p.full_marks) then
      raise exception 'marks out of range' using errcode = '22023', hint = 'school.error.markRange';
    end if;
    insert into public.school_exam_marks (paper_id, roster_id, marks, absent, given_by)
    values (p.id, (m ->> 'roster_id')::uuid, v, coalesce((m ->> 'absent')::boolean, false), auth.uid())
    on conflict (paper_id, roster_id) do update set marks = excluded.marks, absent = excluded.absent, given_by = auth.uid(), given_at = now();
    n := n + 1;
  end loop;
  return n;
end $$;

-- ------------------------------------------------------------- the result ----
-- One section's result sheet: every student's subjects, total, percent, GPA and place.
create or replace function public.school_exam_result(p_exam uuid, p_section uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); v jsonb;
begin
  if not public.is_school_staff() then raise exception 'school staff only' using errcode = '42501'; end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = v_school) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  with papers as (
    select * from public.school_exam_papers where exam_id = p_exam and section_id = p_section
  ), sheet as (
    select r.id as roster_id, r.roll, r.name,
           sum(coalesce(m.marks, 0)) as got,
           sum(p.full_marks) as out_of,
           bool_or(coalesce(m.marks, 0) < p.pass_marks or coalesce(m.absent, false)) as failed,
           count(m.id) as marked,
           jsonb_agg(jsonb_build_object('subject', p.subject, 'marks', m.marks, 'full', p.full_marks,
             'absent', coalesce(m.absent, false),
             'pass', coalesce(m.marks, 0) >= p.pass_marks and not coalesce(m.absent, false),
             'grade', public.grade_of(v_school, case when coalesce(m.absent, false) then 0 else round(100 * coalesce(m.marks, 0) / p.full_marks, 2) end))
             order by p.sort, p.subject) as subjects
      from public.school_roster r
      cross join papers p
      left join public.school_exam_marks m on m.paper_id = p.id and m.roster_id = r.id
     where r.section_id = p_section
     group by r.id, r.roll, r.name
  ), placed as (
    -- a failed subject means no GPA, the usual rule here, and the failed go last
    select s.*,
           case when s.out_of > 0 then round(100 * s.got / s.out_of, 2) end as percent,
           case when s.failed then 0 else (select round(avg((public.grade_of(v_school,
               case when (e ->> 'absent')::boolean then 0 else round(100 * coalesce((e ->> 'marks')::numeric, 0) / (e ->> 'full')::numeric, 2) end)
               ->> 'point')::numeric), 2) from jsonb_array_elements(s.subjects) e) end as gpa,
           case when s.failed then 'F' else (public.grade_of(v_school,
               case when s.out_of > 0 then round(100 * s.got / s.out_of, 2) else 0 end) ->> 'letter') end as letter,
           rank() over (order by case when s.failed then 1 else 0 end, s.got desc) as place
      from sheet s
  )
  select jsonb_build_object(
    'exam', (select jsonb_build_object('id', e.id, 'name', e.name, 'published', e.published) from public.school_exams e where e.id = p_exam),
    'section', (select jsonb_build_object('id', c.id, 'class_id', c.class_id, 'name', c.name) from public.school_sections c where c.id = p_section),
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'roster_id', x.roster_id, 'roll', x.roll, 'name', x.name, 'subjects', x.subjects,
      'got', x.got, 'full', x.out_of, 'marked', x.marked, 'percent', x.percent,
      'failed', x.failed, 'gpa', x.gpa, 'grade', x.letter, 'place', x.place
    ) order by x.place, x.roll), '[]'::jsonb)
  ) into v from placed x;
  return v;
end $$;

-- ---------------------------------------------------- student: my results ----
-- Only published exams, and only this student's own line.
create or replace function public.my_exam_results()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; v_section uuid;
begin
  select * into me from public.profiles where id = auth.uid() and is_active;
  if not found or me.role::text <> 'student' or me.roster_id is null then return '[]'::jsonb; end if;
  select section_id into v_section from public.school_roster where id = me.roster_id;
  return (select coalesce(jsonb_agg(x.j order by x.starts_on desc), '[]'::jsonb) from (
    select e.starts_on, jsonb_build_object(
      'exam', e.name, 'starts_on', e.starts_on,
      'subjects', (select coalesce(jsonb_agg(jsonb_build_object('subject', p.subject, 'marks', m.marks, 'full', p.full_marks,
                      'absent', coalesce(m.absent, false), 'pass', coalesce(m.marks, 0) >= p.pass_marks and not coalesce(m.absent, false),
                      'grade', public.grade_of(me.school_id, case when coalesce(m.absent, false) then 0 else round(100 * coalesce(m.marks, 0) / p.full_marks, 2) end))
                      order by p.sort, p.subject), '[]'::jsonb)
                     from public.school_exam_papers p
                     left join public.school_exam_marks m on m.paper_id = p.id and m.roster_id = me.roster_id
                    where p.exam_id = e.id and p.section_id = v_section),
      'routine', (select coalesce(jsonb_agg(jsonb_build_object('subject', p.subject, 'on_date', p.on_date, 'starts_at', p.starts_at, 'room', p.room)
                      order by p.on_date nulls last, p.starts_at nulls last), '[]'::jsonb)
                     from public.school_exam_papers p where p.exam_id = e.id and p.section_id = v_section and p.on_date is not null)
    ) as j
      from public.school_exams e
     where e.school_id = me.school_id and e.published
       and exists (select 1 from public.school_exam_papers p where p.exam_id = e.id and p.section_id = v_section)
  ) x);
end $$;

-- The exam routine of coming exams, shown to the student even before results.
create or replace function public.my_exam_routine()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me public.profiles; v_section uuid;
begin
  select * into me from public.profiles where id = auth.uid() and is_active;
  if not found or me.role::text <> 'student' or me.roster_id is null then return '[]'::jsonb; end if;
  select section_id into v_section from public.school_roster where id = me.roster_id;
  return (select coalesce(jsonb_agg(jsonb_build_object('exam', e.name, 'subject', p.subject, 'on_date', p.on_date,
            'starts_at', p.starts_at, 'room', p.room, 'full_marks', p.full_marks)
            order by p.on_date, p.starts_at), '[]'::jsonb)
            from public.school_exam_papers p join public.school_exams e on e.id = p.exam_id
           where p.section_id = v_section and p.on_date >= (now() at time zone 'Asia/Dhaka')::date);
end $$;

-- ---------------------------------------------------------------- grants ----
revoke all on function public.grade_of(uuid, numeric) from public, anon;
grant execute on function public.grade_of(uuid, numeric) to authenticated, service_role;
do $$
declare f text;
begin
  foreach f in array array[
    'public.school_grade_table()', 'public.save_school_grades(jsonb)',
    'public.save_school_exam(uuid, text, date, date)', 'public.publish_school_exam(uuid, boolean)',
    'public.delete_school_exam(uuid)', 'public.school_exams_list()', 'public.school_exam_papers_list(uuid, uuid)',
    'public.save_exam_paper(uuid, uuid, uuid, text, smallint, smallint, date, time, text)', 'public.delete_exam_paper(uuid)',
    'public.exam_paper_marks(uuid)', 'public.save_exam_marks(uuid, jsonb)', 'public.school_exam_result(uuid, uuid)',
    'public.my_exam_results()', 'public.my_exam_routine()'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
grant execute on function public.seed_school_grades(uuid) to service_role;
