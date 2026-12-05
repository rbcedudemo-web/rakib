-- =============================================================================
-- D9: Live classes and SSC/HSC preparation, in a Daily.co video room
-- (Zoom/Meet style: the teacher teaches live, students ask in chat or, when the
-- teacher allows, on the microphone). Students never get a recording.
--
--   live_classes.room_name    the Daily room; hidden from the browser
--   live_join(id)             room + role (teacher/student) for one class, or an error hint
--   live_admin_list()         admin: every class with its room and teacher
--   live_staff_schedule()     teachers' portal: who teaches what, when
--
-- Safe to run more than once. Needs the 5 Dec update (my_packages).
-- =============================================================================

alter table public.live_classes add column if not exists room_name text;
-- an earlier draft of this update used 100ms
alter table public.live_classes drop column if exists hms_room_id;

-- Everyone may see the schedule, but not the room.
revoke select on public.live_classes from anon, authenticated;
grant select (id, kind, class_id, subject_id, teacher_id, title, starts_at, duration_minutes, created_at)
  on public.live_classes to anon, authenticated;
grant insert, update, delete on public.live_classes to authenticated;
grant all on public.live_classes to service_role;

create or replace function public.live_allowed(p_kind public.paid_service, p_class smallint)
returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when public.is_staff() then true
    when auth.uid() is null then false
    else exists (select 1 from public.profiles p where p.id = auth.uid() and p.role = 'student'
                   and (p_class is null or p.class_id = p_class))
         and (public.my_packages() ->> p_kind::text) is not null
  end
$$;

-- The earlier YouTube version.
drop function if exists public.live_stream(uuid);

-- Minutes before the start when students may enter (same as the web page).
create or replace function public.live_join(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v public.live_classes;
  me public.profiles;
  staff boolean := public.is_staff();
begin
  select * into v from public.live_classes where id = p_id;
  if not found then
    raise exception 'live class not found' using errcode = 'P0002', hint = 'live.error.notFound';
  end if;
  -- a teacher hosts only the classes given to them (or classes with no teacher yet)
  if staff and not public.is_admin() and v.teacher_id is not null and v.teacher_id <> auth.uid() then
    raise exception 'not your class' using errcode = '42501', hint = 'live.error.notYourClass';
  end if;
  if not public.live_allowed(v.kind, v.class_id) then
    raise exception 'package needed' using errcode = '42501', hint = 'live.error.locked';
  end if;
  if not staff then
    if now() < v.starts_at - interval '15 minutes' then
      raise exception 'too early' using errcode = '42501', hint = 'live.error.notOpen';
    end if;
    if now() > v.starts_at + make_interval(mins => v.duration_minutes) + interval '30 minutes' then
      raise exception 'class ended' using errcode = '42501', hint = 'live.error.ended';
    end if;
  end if;
  select * into me from public.profiles where id = auth.uid();
  return jsonb_build_object(
    'id', v.id, 'kind', v.kind, 'title', v.title, 'starts_at', v.starts_at,
    'duration_minutes', v.duration_minutes, 'room_name', v.room_name,
    'role', case when staff then 'teacher' else 'student' end,
    'name', coalesce(nullif(me.full_name, ''), me.phone, me.email, 'Student'),
    -- the watermark over the video: who is watching
    'mark', concat_ws(' · ', coalesce(me.student_code, me.full_name), me.phone, me.email));
end $$;

create or replace function public.live_admin_list()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'kind', l.kind, 'class_id', l.class_id, 'title', l.title, 'starts_at', l.starts_at,
           'duration_minutes', l.duration_minutes, 'room_name', l.room_name,
           'teacher_id', l.teacher_id, 'teacher_name', t.full_name) order by l.starts_at desc), '[]'::jsonb)
    into v from public.live_classes l left join public.profiles t on t.id = l.teacher_id;
  return v;
end $$;

-- Teachers' portal: every live class from today for 8 days, with the teacher's name.
create or replace function public.live_staff_schedule()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_staff() then raise exception 'staff only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'kind', l.kind, 'class_id', l.class_id, 'title', l.title, 'starts_at', l.starts_at,
           'duration_minutes', l.duration_minutes, 'teacher_id', l.teacher_id, 'teacher_name', t.full_name,
           'mine', l.teacher_id = auth.uid()) order by l.starts_at), '[]'::jsonb)
    into v
    from public.live_classes l left join public.profiles t on t.id = l.teacher_id
   where l.starts_at >= date_trunc('day', now() at time zone 'Asia/Dhaka') at time zone 'Asia/Dhaka'
     and l.starts_at < (date_trunc('day', now() at time zone 'Asia/Dhaka') + interval '8 days') at time zone 'Asia/Dhaka';
  return v;
end $$;

revoke all on function public.live_allowed(public.paid_service, smallint) from public;
revoke all on function public.live_join(uuid) from public;
revoke all on function public.live_admin_list() from public;
revoke all on function public.live_staff_schedule() from public;
grant execute on function public.live_allowed(public.paid_service, smallint) to authenticated, service_role;
grant execute on function public.live_join(uuid) to authenticated, service_role;
grant execute on function public.live_admin_list() to authenticated, service_role;
grant execute on function public.live_staff_schedule() to authenticated, service_role;
