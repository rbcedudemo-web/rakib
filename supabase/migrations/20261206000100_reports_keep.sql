-- =============================================================================
-- D10: Reports (Rakib, 6 Dec):
--   * answer-sheet photos are deleted after photo_keep_days (default 30) to save space;
--     the answer, its marks and feedback stay;
--   * results (marks) stay report_keep_days (default 365, one year) for student,
--     teacher and admin, then the exam is deleted;
--   * everyone can download results (Excel / PDF), see the web app.
--   report_keep_days(), photo_keep_days()   the numbers (signed-in users may read them)
--   report_cutoff()         results submitted before this time are gone
--   my_report_attempts()    a student's every exam in the window (for download)
--   old_report_photos()     photo paths past photo_keep_days (server only)
--   clear_old_report_photos(paths)  forgets those paths once removed from storage (server only)
--   purge_old_reports()     deletes exams past report_keep_days (server only)
-- my_report, results_overview and lesson_results now show only the window.
-- Safe to run more than once.
-- =============================================================================

insert into public.settings (key, value) values ('report_keep_days', '365'), ('photo_keep_days', '30')
  on conflict (key) do nothing;

create or replace function public.report_keep_days()
returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(1, public.setting_int('report_keep_days', 365))
$$;

create or replace function public.photo_keep_days()
returns integer
language sql stable security definer set search_path = '' as $$
  select greatest(1, public.setting_int('photo_keep_days', 30))
$$;

create or replace function public.report_cutoff()
returns timestamptz
language sql stable security definer set search_path = '' as $$
  select now() - make_interval(days => public.report_keep_days())
$$;

create or replace function public.old_report_photos()
returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce(array_agg(p.path), '{}')
    from public.exam_attempts a
    join public.attempt_answers aa on aa.attempt_id = a.id
    cross join lateral unnest(aa.image_paths) as p(path)
   where coalesce(a.submitted_at, a.started_at) < now() - make_interval(days => public.photo_keep_days())
$$;

-- After the files are removed from storage, the answers stop pointing at them.
create or replace function public.clear_old_report_photos(p_paths text[])
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  update public.attempt_answers aa
     set image_paths = '{}'
   where aa.image_paths && p_paths;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.purge_old_reports()
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer;
begin
  delete from public.exam_attempts a
   where coalesce(a.submitted_at, a.started_at) < public.report_cutoff();
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- A student's every finished exam in the window, newest first (for the download).
create or replace function public.my_report_attempts()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'subject_bn',   s.name_bn,
           'subject_en',   s.name_en,
           'sequence',     l.sequence,
           'lesson_title', l.title,
           'submitted_at', a.submitted_at,
           'attempt_no',   a.attempt_no,
           'score',        a.score,
           'max_score',    a.max_score,
           'percent',      case when a.max_score > 0 then round(100 * a.score / a.max_score) end,
           'pending',      exists (select 1 from public.attempt_answers aa
                                    where aa.attempt_id = a.id and aa.marking_status = 'pending_teacher')
         ) order by a.submitted_at desc), '[]'::jsonb)
    from public.exam_attempts a
    join public.lessons l on l.id = a.lesson_id
    join public.subjects s on s.id = l.subject_id
   where a.student_id = auth.uid() and a.status <> 'in_progress'
     and a.submitted_at >= public.report_cutoff()
$$;

-- A student's own results: one row per lesson they took an exam in.
create or replace function public.my_report()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(r.j order by r.subject_bn, r.sequence), '[]'::jsonb) from (
    select s.name_bn as subject_bn, l.sequence,
           jsonb_build_object(
             'lesson_id',     l.id,
             'subject_id',    s.id,
             'lesson_title',  l.title,
             'sequence',      l.sequence,
             'subject_bn',    s.name_bn,
             'subject_en',    s.name_en,
             'attempts',      count(*),
             'best_score',    max(a.score),
             'best_max',      (array_agg(a.max_score order by a.score desc nulls last))[1],
             'best_percent',  max(case when a.max_score > 0 then round(100 * a.score / a.max_score) end),
             'last_at',       max(a.submitted_at),
             'first_at',      min(a.submitted_at),
             'last_attempt',  (array_agg(a.id order by a.submitted_at desc))[1],
             'pending',       bool_or(exists (select 1 from public.attempt_answers aa
                                               where aa.attempt_id = a.id and aa.marking_status = 'pending_teacher'))
           ) as j
      from public.exam_attempts a
      join public.lessons l on l.id = a.lesson_id
      join public.subjects s on s.id = l.subject_id
     where a.student_id = auth.uid() and a.status <> 'in_progress' and a.submitted_at >= public.report_cutoff()
     group by l.id, s.id
  ) r
$$;

-- Staff: per lesson of the subjects they teach (admin: all, or one subject).
create or replace function public.results_overview(p_subject_id uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_staff() then
    raise exception 'staff only' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(x.j order by x.class_id, x.subject_bn, x.sequence), '[]'::jsonb) into v from (
    select s.class_id, s.name_bn as subject_bn, l.sequence,
           jsonb_build_object(
             'lesson_id',    l.id,
             'subject_id',   s.id,
             'lesson_title', l.title,
             'sequence',     l.sequence,
             'subject_bn',   s.name_bn,
             'subject_en',   s.name_en,
             'class_id',     s.class_id,
             'version',      s.version,
             'students',     (select count(distinct a.student_id) from public.exam_attempts a where a.lesson_id = l.id and a.status <> 'in_progress' and a.submitted_at >= public.report_cutoff()),
             'attempts',     (select count(*) from public.exam_attempts a where a.lesson_id = l.id and a.status <> 'in_progress' and a.submitted_at >= public.report_cutoff()),
             'avg_best_percent', (
               select round(avg(b.pct)) from (
                 select max(case when a.max_score > 0 then 100 * a.score / a.max_score end) as pct
                   from public.exam_attempts a
                  where a.lesson_id = l.id and a.status <> 'in_progress' and a.submitted_at >= public.report_cutoff()
                  group by a.student_id) b),
             'pending',      (select count(*) from public.attempt_answers aa
                                join public.exam_attempts a on a.id = aa.attempt_id
                               where a.lesson_id = l.id and aa.marking_status = 'pending_teacher'
                                 and a.submitted_at >= public.report_cutoff())
           ) as j
      from public.lessons l
      join public.subjects s on s.id = l.subject_id
     where public.teaches_subject(s.id)
       and (p_subject_id is null or s.id = p_subject_id)
       and exists (select 1 from public.exam_attempts a where a.lesson_id = l.id and a.status <> 'in_progress' and a.submitted_at >= public.report_cutoff())
  ) x;
  return v;
end $$;

-- Staff: every student who took this lesson's exam, best score first.
create or replace function public.lesson_results(p_lesson_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not (public.is_staff() and public.teaches_lesson(p_lesson_id)) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(x.j order by x.pct desc nulls last, x.name), '[]'::jsonb) into v from (
    select max(case when a.max_score > 0 then 100 * a.score / a.max_score end) as pct, p.full_name as name,
           jsonb_build_object(
             'student_id',   p.id,
             'student_name', p.full_name,
             'student_code', p.student_code,
             'attempts',     count(*),
             'best_score',   max(a.score),
             'best_max',     (array_agg(a.max_score order by a.score desc nulls last))[1],
             'best_percent', round(max(case when a.max_score > 0 then 100 * a.score / a.max_score end)),
             'best_attempt', (array_agg(a.id order by a.score desc nulls last, a.submitted_at))[1],
             'last_at',      max(a.submitted_at),
             'pending',      bool_or(exists (select 1 from public.attempt_answers aa
                                              where aa.attempt_id = a.id and aa.marking_status = 'pending_teacher'))
           ) as j
      from public.exam_attempts a
      join public.profiles p on p.id = a.student_id
     where a.lesson_id = p_lesson_id and a.status <> 'in_progress' and a.submitted_at >= public.report_cutoff()
     group by p.id
  ) x;
  return v;
end $$;


revoke all on function public.report_keep_days() from public, anon;
revoke all on function public.report_cutoff() from public, anon;
revoke all on function public.photo_keep_days() from public, anon;
revoke all on function public.clear_old_report_photos(text[]) from public, anon, authenticated;
revoke all on function public.old_report_photos() from public, anon, authenticated;
revoke all on function public.purge_old_reports() from public, anon, authenticated;
revoke all on function public.my_report_attempts() from public, anon;
revoke all on function public.my_report() from public, anon;
revoke all on function public.results_overview(uuid) from public, anon;
revoke all on function public.lesson_results(uuid) from public, anon;
grant execute on function public.report_keep_days() to authenticated, service_role;
grant execute on function public.report_cutoff() to authenticated, service_role;
grant execute on function public.photo_keep_days() to authenticated, service_role;
grant execute on function public.clear_old_report_photos(text[]) to service_role;
grant execute on function public.old_report_photos() to service_role;
grant execute on function public.purge_old_reports() to service_role;
grant execute on function public.my_report_attempts() to authenticated, service_role;
grant execute on function public.my_report() to authenticated, service_role;
grant execute on function public.results_overview(uuid) to authenticated, service_role;
grant execute on function public.lesson_results(uuid) to authenticated, service_role;
