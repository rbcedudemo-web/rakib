-- =============================================================================
-- D9: Live classes and SSC/HSC preparation (YouTube Unlisted links).
--
--   live_classes.stream_url   hidden from the browser; only a student with the
--                             right package (or staff) gets it, via live_stream()
--   live_stream(id)           the YouTube link for one class, or an error hint
--   live_admin_list()         admin: every class with its link
--
-- Safe to run more than once. Needs the 5 Dec update (my_packages).
-- =============================================================================

-- Everyone may see the schedule, but not the link.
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

create or replace function public.live_stream(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v public.live_classes;
begin
  select * into v from public.live_classes where id = p_id;
  if not found then
    raise exception 'live class not found' using errcode = 'P0002', hint = 'live.error.notFound';
  end if;
  if not public.live_allowed(v.kind, v.class_id) then
    raise exception 'package needed' using errcode = '42501', hint = 'live.error.locked';
  end if;
  return jsonb_build_object('id', v.id, 'kind', v.kind, 'title', v.title, 'starts_at', v.starts_at,
                            'duration_minutes', v.duration_minutes, 'stream_url', v.stream_url);
end $$;

create or replace function public.live_admin_list()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'kind', l.kind, 'class_id', l.class_id, 'title', l.title, 'starts_at', l.starts_at,
           'duration_minutes', l.duration_minutes, 'stream_url', l.stream_url) order by l.starts_at desc), '[]'::jsonb)
    into v from public.live_classes l;
  return v;
end $$;

revoke all on function public.live_allowed(public.paid_service, smallint) from public;
revoke all on function public.live_stream(uuid) from public;
revoke all on function public.live_admin_list() from public;
grant execute on function public.live_allowed(public.paid_service, smallint) to authenticated, service_role;
grant execute on function public.live_stream(uuid) to authenticated, service_role;
grant execute on function public.live_admin_list() to authenticated, service_role;
