-- RBC admin tidy-up (8 Dec 2026):
--  * deleting a login no longer fails or wipes school records:
--      mark_changes.changed_by       -> kept, name cleared (a teacher who changed marks can be deleted)
--      homework_submissions.student_id -> kept, link cleared; the school roster line is remembered
--    (RBC data of a deleted student still goes: exams, progress, packages, tutor chats cascade as before;
--     the school roster, attendance and exam marks were already kept)
--  * admin_badges():    red numbers in the admin menu (AI Tutor answers to check, unread messages)
--  * admin_dashboard(): the numbers and lists of the new admin dashboard

-- 1. mark changes keep their history when the teacher is deleted
alter table public.mark_changes alter column changed_by drop not null;
alter table public.mark_changes drop constraint if exists mark_changes_changed_by_fkey;
alter table public.mark_changes add constraint mark_changes_changed_by_fkey
  foreign key (changed_by) references public.profiles(id) on delete set null;

-- 2. school homework answers stay with the school when the student's login is deleted
alter table public.homework_submissions add column if not exists roster_id uuid references public.school_roster(id) on delete set null;
alter table public.homework_submissions alter column student_id drop not null;
alter table public.homework_submissions drop constraint if exists homework_submissions_student_id_fkey;
alter table public.homework_submissions add constraint homework_submissions_student_id_fkey
  foreign key (student_id) references public.profiles(id) on delete set null;

create or replace function public.keep_school_link_on_delete()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_roster uuid;
begin
  if old.role = 'student' then
    v_roster := coalesce(old.roster_id, (select r.id from public.school_roster r where r.student_id = old.id limit 1));
    if v_roster is not null then
      update public.homework_submissions set roster_id = v_roster where student_id = old.id and roster_id is null;
    end if;
  end if;
  return old;
end $$;
revoke all on function public.keep_school_link_on_delete() from public, anon, authenticated;
drop trigger if exists profiles_keep_school_link on public.profiles;
create trigger profiles_keep_school_link before delete on public.profiles
  for each row execute function public.keep_school_link_on_delete();

-- 3. menu numbers
create or replace function public.admin_badges()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'tutor', (select count(*) from public.lesson_qa where not approved),
    'messages', (select count(*) from public.contact_messages where not is_read)
  );
end $$;

-- 4. dashboard: today is the Bangladesh day
create or replace function public.admin_dashboard()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  v_from timestamptz := (v_today::timestamp at time zone 'Asia/Dhaka');
  v_to timestamptz := v_from + interval '1 day';
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'students', (select count(*) from public.profiles where role = 'student'),
    'students_today', (select count(*) from public.profiles where role = 'student' and created_at >= v_from and created_at < v_to),
    'exams_today', (select count(*) from public.exam_attempts where submitted_at >= v_from and submitted_at < v_to),
    'exams_avg_today', (select round(avg(100 * score / nullif(max_score, 0))) from public.exam_attempts
                          where submitted_at >= v_from and submitted_at < v_to and score is not null),
    'tutor_today', (select count(*) from public.tutor_messages where role = 'user' and created_at >= v_from and created_at < v_to),
    'tutor_unchecked', (select count(*) from public.lesson_qa where not approved),
    'messages_unread', (select count(*) from public.contact_messages where not is_read),
    'schools', (select count(*) from public.schools where is_registered),
    'school_students', (select count(*) from public.school_roster),
    'live_today', coalesce((select jsonb_agg(jsonb_build_object('id', l.id, 'title', l.title, 'kind', l.kind,
                      'class_id', l.class_id, 'starts_at', l.starts_at, 'minutes', l.duration_minutes) order by l.starts_at)
                    from public.live_classes l where l.starts_at >= v_from and l.starts_at < v_to), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(x order by x.created_at desc) from (
                  select p.id, p.full_name as name, p.class_id, p.group_code, p.created_at,
                    exists (select 1 from public.subject_passes sp where sp.student_id = p.id and sp.ends_on >= v_today) as subjects,
                    exists (select 1 from public.subscriptions s where s.student_id = p.id and s.ends_on >= v_today) as live
                  from public.profiles p where p.role = 'student'
                  order by p.created_at desc limit 6) x), '[]'::jsonb)
  );
end $$;

revoke all on function public.admin_badges() from public, anon;
revoke all on function public.admin_dashboard() from public, anon;
grant execute on function public.admin_badges() to authenticated, service_role;
grant execute on function public.admin_dashboard() to authenticated, service_role;
