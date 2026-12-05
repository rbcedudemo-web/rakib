-- =============================================================================
-- D8: password login with at most 2 devices, package lock, notices, class change.
--
--   user_devices              the devices a student is signed in on (max 2)
--   session_check(device)     every page: is this device still allowed, is the
--                             student blocked? ('ok' | 'device' | 'blocked')
--   subject_passes            "আমার দূরশিক্ষণ" package: exams + AI Tutor for one
--                             class (videos and notes stay free)
--   demo_buy(kind)            UI-only payment: switches a package on for 30 days
--   my_packages()             what the student has, for the home cards
--   class_change_requests     student asks for a higher class; admin decides
--   request_class_change(...) upward only; a lower class is refused, and the
--                             3rd try blocks the account for 7 days
--   class_requests(status), decide_class_change(id, approve, note)   admin
--   profiles.school_name      the student's school or college (LMS later)
--   notices.is_active         admin can hide a notice
--
-- Safe to run more than once. Needs the earlier updates (up to 30 Nov).
-- =============================================================================

alter table public.profiles add column if not exists school_name text;
do $$ begin
  alter table public.profiles add constraint school_name_len check (school_name is null or char_length(school_name) <= 150);
exception when duplicate_object then null; end $$;

alter table public.notices add column if not exists is_active boolean not null default true;
drop policy if exists "read: everyone" on public.notices;
create policy "read: everyone" on public.notices for select
  using ((is_active and published_at <= now()) or public.is_admin());

insert into public.settings (key, value) values
  ('max_devices', '2'),
  ('subjects_paid', 'true'),
  ('subjects_price_bdt', '200'),
  ('class_down_tries', '3'),
  ('class_block_days', '7')
on conflict (key) do nothing;

-- ------------------------------------------------------------- devices ----
create table if not exists public.user_devices (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  device_id     text not null check (char_length(device_id) between 16 and 64),
  label         text,
  created_at    timestamptz not null default now(),
  last_seen_at  timestamptz not null default now(),
  unique (user_id, device_id)
);
alter table public.user_devices enable row level security;
drop policy if exists "read: self or admin" on public.user_devices;
drop policy if exists "delete: self" on public.user_devices;
create policy "read: self or admin" on public.user_devices for select using (user_id = auth.uid() or public.is_admin());
create policy "delete: self" on public.user_devices for delete using (user_id = auth.uid() or public.is_admin());
-- Devices are added by the website server at login (service role), never by the browser.
revoke insert, update on public.user_devices from anon, authenticated;
grant select, delete on public.user_devices to authenticated;
grant all on public.user_devices to service_role;

-- --------------------------------------------------------------- blocks ----
create table if not exists public.student_blocks (
  student_id     uuid primary key references public.profiles(id) on delete cascade,
  blocked_until  timestamptz not null,
  reason         text not null default 'class_down',
  created_at     timestamptz not null default now()
);
alter table public.student_blocks enable row level security;
drop policy if exists "read: self or admin" on public.student_blocks;
drop policy if exists "write: admin" on public.student_blocks;
create policy "read: self or admin" on public.student_blocks for select using (student_id = auth.uid() or public.is_admin());
create policy "write: admin" on public.student_blocks for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.student_blocks to authenticated, service_role;

-- Returns 'ok', 'device' (this device was signed out) or 'blocked'.
-- Teachers and admins have no device limit. Called by the website on every page.
create or replace function public.session_check(p_device text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_role public.user_role;
begin
  if v_uid is null then return 'ok'; end if;
  select role into v_role from public.profiles where id = v_uid;
  if v_role is distinct from 'student' then return 'ok'; end if;
  if exists (select 1 from public.student_blocks b where b.student_id = v_uid and b.blocked_until > now()) then
    return 'blocked';
  end if;
  if p_device is null or not exists (select 1 from public.user_devices d where d.user_id = v_uid and d.device_id = p_device) then
    return 'device';
  end if;
  update public.user_devices set last_seen_at = now()
   where user_id = v_uid and device_id = p_device and last_seen_at < now() - interval '10 minutes';
  return 'ok';
end $$;

-- ------------------------------------------------------ subject passes ----
create table if not exists public.subject_passes (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.profiles(id) on delete cascade,
  class_id    smallint not null references public.classes(id),
  starts_on   date not null default (now() at time zone 'Asia/Dhaka')::date,
  ends_on     date not null,
  is_demo     boolean not null default true,
  created_at  timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index if not exists subject_passes_student_idx on public.subject_passes (student_id, class_id, ends_on);
alter table public.subject_passes enable row level security;
drop policy if exists "read: self or admin" on public.subject_passes;
drop policy if exists "write: admin" on public.subject_passes;
create policy "read: self or admin" on public.subject_passes for select using (student_id = auth.uid() or public.is_admin());
create policy "write: admin" on public.subject_passes for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.subject_passes to authenticated, service_role;

-- Exams and AI Tutor are locked for a student without the package of their
-- current class (setting subjects_paid). Staff are never locked.
create or replace function public.subjects_locked(p_student_id uuid)
returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select (s.value #>> '{}')::boolean from public.settings s where s.key = 'subjects_paid'), true)
     and exists (select 1 from public.profiles p where p.id = p_student_id and p.role = 'student')
     and not exists (
       select 1 from public.subject_passes sp
         join public.profiles p on p.id = sp.student_id and p.class_id = sp.class_id
        where sp.student_id = p_student_id
          and (now() at time zone 'Asia/Dhaka')::date between sp.starts_on and sp.ends_on)
$$;

create or replace function public.guard_exam_package()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.subjects_locked(new.student_id) then
    raise exception 'exams need the subjects package' using errcode = '42501', hint = 'exam.error.noPackage';
  end if;
  return new;
end $$;
drop trigger if exists exam_attempts_package on public.exam_attempts;
create trigger exam_attempts_package before insert on public.exam_attempts
  for each row execute function public.guard_exam_package();

-- UI-only payment for the demo: no money moves, the package is just switched on.
create or replace function public.demo_buy(p_kind text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
  v_from date;
  v_until date;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null or p.role <> 'student' or p.enrolled_at is null then
    raise exception 'students only' using errcode = '42501', hint = 'pay.error.notStudent';
  end if;
  if p_kind = 'subjects' then
    select greatest(max(ends_on) + 1, v_today) into v_from from public.subject_passes
     where student_id = p.id and class_id = p.class_id and ends_on >= v_today;
    v_from := coalesce(v_from, v_today);
    v_until := v_from + 29;
    insert into public.subject_passes (student_id, class_id, starts_on, ends_on) values (p.id, p.class_id, v_from, v_until);
  elsif p_kind in ('live', 'ssc_prep', 'hsc_prep') then
    if (p_kind = 'ssc_prep' and p.class_id not in (9, 10)) or (p_kind = 'hsc_prep' and p.class_id not in (11, 12)) then
      raise exception 'not for this class' using errcode = '22023', hint = 'pay.error.class';
    end if;
    select greatest(max(ends_on) + 1, v_today) into v_from from public.subscriptions
     where student_id = p.id and service::text = p_kind and ends_on >= v_today;
    v_from := coalesce(v_from, v_today);
    v_until := v_from + 29;
    insert into public.subscriptions (student_id, service, package_id, starts_on, ends_on, is_demo)
    select p.id, p_kind::public.paid_service,
           (select k.id from public.packages k where k.service::text = p_kind and k.is_active order by k.sort limit 1),
           v_from, v_until, true;
  else
    raise exception 'unknown package' using errcode = '22023', hint = 'pay.error.kind';
  end if;
  return jsonb_build_object('kind', p_kind, 'ends_on', v_until);
end $$;

-- What the signed-in student has today: {subjects, live, ssc_prep, hsc_prep} = end date or null.
create or replace function public.my_packages()
returns jsonb
language sql stable security definer set search_path = '' as $$
  with me as (select * from public.profiles where id = auth.uid()),
       today as (select (now() at time zone 'Asia/Dhaka')::date as d)
  select jsonb_build_object(
    'subjects_paid', coalesce((select (s.value #>> '{}')::boolean from public.settings s where s.key = 'subjects_paid'), true),
    'subjects_price', coalesce((select (s.value #>> '{}')::int from public.settings s where s.key = 'subjects_price_bdt'), 200),
    'subjects', (select max(sp.ends_on) from public.subject_passes sp, me, today
                  where sp.student_id = me.id and sp.class_id = me.class_id and today.d between sp.starts_on and sp.ends_on),
    'live',     (select max(x.ends_on) from public.subscriptions x, me, today
                  where x.student_id = me.id and x.service = 'live' and today.d between x.starts_on and x.ends_on),
    'ssc_prep', (select max(x.ends_on) from public.subscriptions x, me, today
                  where x.student_id = me.id and x.service = 'ssc_prep' and today.d between x.starts_on and x.ends_on),
    'hsc_prep', (select max(x.ends_on) from public.subscriptions x, me, today
                  where x.student_id = me.id and x.service = 'hsc_prep' and today.d between x.starts_on and x.ends_on)
  )
$$;

-- ---------------------------------------------------------- tutor_start ----
-- Same as 30 Nov, plus the package lock.
create or replace function public.tutor_start(p_lesson_id uuid, p_question text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_staff boolean;
  v_text text := btrim(coalesce(p_question, ''));
  v_limit integer := public.setting_int('tutor_daily_limit', 30);
  v_used integer;
  v_conv uuid;
  v_msg uuid;
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if v_uid is null then raise exception 'sign in first' using errcode = '42501'; end if;
  if char_length(v_text) < 2 or char_length(v_text) > 500 then
    raise exception 'question must be 2 to 500 letters' using errcode = '22023', hint = 'tutor.error.length';
  end if;
  v_staff := public.is_staff() and public.teaches_lesson(p_lesson_id);
  if not v_staff then
    if public.current_user_role() is distinct from 'student'
       or not exists (select 1 from public.lessons l where l.id = p_lesson_id and l.is_published)
       or not public.lesson_is_unlocked(p_lesson_id) then
      raise exception 'lesson is not open' using errcode = '42501', hint = 'tutor.error.locked';
    end if;
    if public.subjects_locked(v_uid) then
      raise exception 'the AI Tutor needs the subjects package' using errcode = '42501', hint = 'tutor.error.noPackage';
    end if;
  end if;

  select count(*)::int into v_used
    from public.tutor_messages m
    join public.tutor_conversations c on c.id = m.conversation_id
   where c.user_id = v_uid and m.role = 'user'
     and (m.created_at at time zone 'Asia/Dhaka')::date = v_today;
  if not v_staff and v_used >= v_limit then
    raise exception 'daily tutor limit reached' using errcode = '22023', hint = 'tutor.error.limit';
  end if;

  select c.id into v_conv from public.tutor_conversations c
   where c.user_id = v_uid and c.lesson_id = p_lesson_id
     and (c.created_at at time zone 'Asia/Dhaka')::date = v_today
   order by c.created_at desc limit 1;
  if v_conv is null then
    insert into public.tutor_conversations (user_id, lesson_id) values (v_uid, p_lesson_id) returning id into v_conv;
  end if;
  insert into public.tutor_messages (conversation_id, role, content)
  values (v_conv, 'user', v_text) returning id into v_msg;

  return jsonb_build_object('conversation_id', v_conv, 'message_id', v_msg, 'used', v_used + 1,
                            'limit', case when v_staff then null else v_limit end);
end $$;

-- ------------------------------------------------------ class change ----
create table if not exists public.class_change_requests (
  id          uuid primary key default gen_random_uuid(),
  student_id  uuid not null references public.profiles(id) on delete cascade,
  from_class  smallint not null,
  to_class    smallint not null references public.classes(id),
  version     public.version_code not null,
  group_code  public.group_code,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  note        text,
  created_at  timestamptz not null default now(),
  decided_at  timestamptz,
  decided_by  uuid references public.profiles(id) on delete set null,
  check (to_class > from_class)
);
create unique index if not exists class_change_one_pending on public.class_change_requests (student_id) where status = 'pending';
create index if not exists class_change_status_idx on public.class_change_requests (status, created_at);

create table if not exists public.class_down_attempts (
  id          bigint generated always as identity primary key,
  student_id  uuid not null references public.profiles(id) on delete cascade,
  from_class  smallint not null,
  to_class    smallint not null,
  created_at  timestamptz not null default now()
);
create index if not exists class_down_attempts_student_idx on public.class_down_attempts (student_id, created_at);

alter table public.class_change_requests enable row level security;
alter table public.class_down_attempts enable row level security;
drop policy if exists "read: self or admin" on public.class_change_requests;
drop policy if exists "read: self or admin" on public.class_down_attempts;
create policy "read: self or admin" on public.class_change_requests for select using (student_id = auth.uid() or public.is_admin());
create policy "read: self or admin" on public.class_down_attempts for select using (student_id = auth.uid() or public.is_admin());
-- Written only through the functions below.
revoke insert, update, delete on public.class_change_requests, public.class_down_attempts from anon, authenticated;
grant select on public.class_change_requests, public.class_down_attempts to authenticated;
grant all on public.class_change_requests, public.class_down_attempts to service_role;

-- Returns {status: 'pending' | 'same' | 'warning' | 'blocked', tries_left, blocked_until}.
-- A wrong (lower class) try is counted, never raised, so that the count is kept.
create or replace function public.request_class_change(p_class smallint, p_version public.version_code, p_group public.group_code default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  p public.profiles;
  v_max_tries integer := public.setting_int('class_down_tries', 3);
  v_days integer := public.setting_int('class_block_days', 7);
  v_since timestamptz;
  v_tries integer;
  v_until timestamptz;
begin
  select * into p from public.profiles where id = auth.uid();
  if p.id is null or p.role <> 'student' or p.enrolled_at is null then
    raise exception 'students only' using errcode = '42501', hint = 'class.error.notStudent';
  end if;
  select blocked_until into v_until from public.student_blocks where student_id = p.id and blocked_until > now();
  if v_until is not null then
    return jsonb_build_object('status', 'blocked', 'blocked_until', v_until, 'tries_left', 0);
  end if;
  if p_class is null or p_class not between 6 and 12 then
    raise exception 'class must be 6 to 12' using errcode = '22023', hint = 'class.error.class';
  end if;

  if p_class < p.class_id then
    -- Tries count from the end of the last block (or ever, if never blocked).
    select max(blocked_until) into v_since from public.student_blocks where student_id = p.id;
    insert into public.class_down_attempts (student_id, from_class, to_class) values (p.id, p.class_id, p_class);
    select count(*)::int into v_tries from public.class_down_attempts
     where student_id = p.id and created_at > coalesce(v_since, '-infinity'::timestamptz);
    if v_tries >= v_max_tries then
      v_until := now() + make_interval(days => v_days);
      insert into public.student_blocks (student_id, blocked_until, reason) values (p.id, v_until, 'class_down')
      on conflict (student_id) do update set blocked_until = excluded.blocked_until, reason = excluded.reason, created_at = now();
      delete from public.user_devices where user_id = p.id;
      return jsonb_build_object('status', 'blocked', 'blocked_until', v_until, 'tries_left', 0);
    end if;
    return jsonb_build_object('status', 'warning', 'tries_left', v_max_tries - v_tries);
  end if;

  if p_class = p.class_id then
    return jsonb_build_object('status', 'same');
  end if;

  if p_version is null then
    raise exception 'version is required' using errcode = '22023', hint = 'class.error.version';
  end if;
  if (p_class >= 9) <> (p_group is not null) then
    raise exception 'group from class 9 only' using errcode = '22023', hint = 'class.error.group';
  end if;
  if exists (select 1 from public.class_change_requests where student_id = p.id and status = 'pending') then
    raise exception 'a request is already waiting' using errcode = '22023', hint = 'class.error.pending';
  end if;
  insert into public.class_change_requests (student_id, from_class, to_class, version, group_code)
  values (p.id, p.class_id, p_class, p_version, p_group);
  return jsonb_build_object('status', 'pending');
end $$;

-- The student's own class-change state for the account page.
create or replace function public.my_class_status()
returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'pending', (select jsonb_build_object('id', r.id, 'to_class', r.to_class, 'version', r.version, 'group_code', r.group_code, 'created_at', r.created_at)
                  from public.class_change_requests r where r.student_id = auth.uid() and r.status = 'pending'),
    'last', (select jsonb_build_object('status', r.status, 'to_class', r.to_class, 'note', r.note, 'decided_at', r.decided_at)
               from public.class_change_requests r where r.student_id = auth.uid() and r.status <> 'pending'
              order by r.decided_at desc nulls last limit 1),
    'blocked_until', (select b.blocked_until from public.student_blocks b where b.student_id = auth.uid() and b.blocked_until > now()),
    'tries_left', greatest(0, public.setting_int('class_down_tries', 3) - (
        select count(*)::int from public.class_down_attempts a
         where a.student_id = auth.uid()
           and a.created_at > coalesce((select max(b.blocked_until) from public.student_blocks b where b.student_id = auth.uid()), '-infinity'::timestamptz)))
  )
$$;

-- Admin: requests by status ('pending' | 'decided'), oldest first for pending.
create or replace function public.class_requests(p_status text default 'pending')
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  select coalesce(jsonb_agg(x.j order by x.sort_at), '[]'::jsonb) into v from (
    select jsonb_build_object(
             'id', r.id, 'student_id', r.student_id, 'student_name', p.full_name, 'student_code', p.student_code,
             'phone', p.phone, 'from_class', r.from_class, 'to_class', r.to_class, 'version', r.version,
             'group_code', r.group_code, 'status', r.status, 'note', r.note, 'created_at', r.created_at,
             'decided_at', r.decided_at, 'decided_by_name', d.full_name
           ) as j,
           case when p_status = 'pending' then extract(epoch from r.created_at) else -extract(epoch from r.decided_at) end as sort_at
      from public.class_change_requests r
      join public.profiles p on p.id = r.student_id
      left join public.profiles d on d.id = r.decided_by
     where case when p_status = 'pending' then r.status = 'pending' else r.status <> 'pending' end
     order by sort_at
     limit 200
  ) x;
  return v;
end $$;

create or replace function public.class_requests_pending_count()
returns integer
language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then (select count(*)::int from public.class_change_requests where status = 'pending') else 0 end
$$;

-- Admin approves (student moves up; packages of the old class end) or rejects.
create or replace function public.decide_class_change(p_id uuid, p_approve boolean, p_note text default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  r public.class_change_requests;
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501', hint = 'class.error.notAdmin'; end if;
  select * into r from public.class_change_requests where id = p_id for update;
  if r.id is null or r.status <> 'pending' then
    raise exception 'request is not waiting' using errcode = '22023', hint = 'class.error.notPending';
  end if;
  update public.class_change_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         note = nullif(btrim(coalesce(p_note, '')), ''), decided_at = now(), decided_by = auth.uid()
   where id = r.id;
  if p_approve then
    update public.profiles set class_id = r.to_class, version = r.version, group_code = r.group_code where id = r.student_id;
    -- No package carries over to the new class (Rakib, 2 Dec): end today's paid services.
    delete from public.subscriptions where student_id = r.student_id and starts_on > v_today;
    update public.subscriptions set ends_on = greatest(starts_on, v_today - 1) where student_id = r.student_id and ends_on >= v_today;
    delete from public.subscriptions where student_id = r.student_id and starts_on = v_today and ends_on = v_today;
  end if;
  return jsonb_build_object('id', r.id, 'status', case when p_approve then 'approved' else 'rejected' end);
end $$;

-- ------------------------------------------------------------- grants ----
revoke all on function public.session_check(text) from public, anon;
revoke all on function public.subjects_locked(uuid) from public, anon, authenticated;
revoke all on function public.guard_exam_package() from public, anon, authenticated;
revoke all on function public.demo_buy(text) from public, anon;
revoke all on function public.my_packages() from public, anon;
revoke all on function public.tutor_start(uuid, text) from public, anon;
revoke all on function public.request_class_change(smallint, public.version_code, public.group_code) from public, anon;
revoke all on function public.my_class_status() from public, anon;
revoke all on function public.class_requests(text) from public, anon;
revoke all on function public.class_requests_pending_count() from public, anon;
revoke all on function public.decide_class_change(uuid, boolean, text) from public, anon;

grant execute on function public.session_check(text) to authenticated, service_role;
grant execute on function public.subjects_locked(uuid) to service_role;
grant execute on function public.demo_buy(text) to authenticated, service_role;
grant execute on function public.my_packages() to authenticated, service_role;
grant execute on function public.tutor_start(uuid, text) to authenticated, service_role;
grant execute on function public.request_class_change(smallint, public.version_code, public.group_code) to authenticated, service_role;
grant execute on function public.my_class_status() to authenticated, service_role;
grant execute on function public.class_requests(text) to authenticated, service_role;
grant execute on function public.class_requests_pending_count() to authenticated, service_role;
grant execute on function public.decide_class_change(uuid, boolean, text) to authenticated, service_role;
