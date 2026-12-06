-- =============================================================================
-- D12: RBC admin — student list and settings.
--   admin_students(class, search)      every student with class, school, packages,
--                                      devices, exams; newest first, at most 1000
--   admin_set_student_active(id, on)   switch a student's account off / on
--   admin_clear_devices(id)            sign the student out of all devices
--                                      (so they can sign in on a new phone)
--   admin_settings()                   the settings the admin may change, with limits,
--                                      and the package prices
--   admin_save_settings(values, prices)  checks every value against its limits
-- Admin only. Safe to run more than once.
-- =============================================================================

-- The settings an admin may change, with their type and limits.
create or replace function public.setting_rules()
returns table (key text, kind text, min_value integer, max_value integer, default_value jsonb, sort smallint)
language sql immutable set search_path = '' as $$
  values
    ('subjects_paid',            'bool', null::integer, null::integer, 'true'::jsonb, 1::smallint),
    ('subjects_price_bdt',       'int',  0,    100000, '200'::jsonb,  2::smallint),
    ('exam_attempts_per_day',    'int',  1,    20,     '3'::jsonb,    3::smallint),
    ('tutor_daily_limit',        'int',  0,    500,    '30'::jsonb,   4::smallint),
    ('max_devices',              'int',  1,    10,     '2'::jsonb,    5::smallint),
    ('unlock_percent',           'int',  0,    100,    '50'::jsonb,   6::smallint),
    ('default_mcq_count',        'int',  0,    100,    '10'::jsonb,   7::smallint),
    ('default_written_count',    'int',  0,    20,     '2'::jsonb,    8::smallint),
    ('default_exam_minutes',     'int',  1,    180,    '15'::jsonb,   9::smallint),
    ('max_answer_images',        'int',  1,    10,     '4'::jsonb,   10::smallint),
    ('class_down_tries',         'int',  1,    10,     '3'::jsonb,   11::smallint),
    ('class_block_days',         'int',  1,    60,     '7'::jsonb,   12::smallint),
    ('photo_keep_days',          'int',  7,    365,    '30'::jsonb,  13::smallint),
    ('report_keep_days',         'int',  30,   1095,   '365'::jsonb, 14::smallint)
$$;

create or replace function public.admin_settings()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'settings', (select coalesce(jsonb_agg(jsonb_build_object(
                   'key', r.key, 'kind', r.kind, 'min', r.min_value, 'max', r.max_value,
                   'value', coalesce(s.value, r.default_value)) order by r.sort), '[]'::jsonb)
                 from public.setting_rules() r left join public.settings s on s.key = r.key),
    'packages', (select coalesce(jsonb_agg(jsonb_build_object(
                   'id', k.id, 'service', k.service, 'name_bn', k.name_bn, 'name_en', k.name_en,
                   'price', k.price_bdt, 'active', k.is_active) order by k.sort), '[]'::jsonb)
                 from public.packages k));
end $$;

-- p_values: {"key": value, ...}; p_prices: {"<package id>": price, ...}.
-- Nothing is saved when one value is wrong (hint names the key).
create or replace function public.admin_save_settings(p_values jsonb, p_prices jsonb default '{}'::jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v jsonb;
  n integer := 0;
  k text;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_values, '{}'::jsonb)) <> 'object' or jsonb_typeof(coalesce(p_prices, '{}'::jsonb)) <> 'object' then
    raise exception 'bad input' using errcode = '22023', hint = 'admin.settings.error.value';
  end if;
  for k in select jsonb_object_keys(coalesce(p_values, '{}'::jsonb)) loop
    if not exists (select 1 from public.setting_rules() x where x.key = k) then
      raise exception 'unknown setting %', k using errcode = '22023', hint = 'admin.settings.error.value';
    end if;
  end loop;
  for r in select * from public.setting_rules() loop
    if not (p_values ? r.key) then continue; end if;
    v := p_values -> r.key;
    if r.kind = 'bool' then
      if jsonb_typeof(v) <> 'boolean' then
        raise exception 'bad value for %', r.key using errcode = '22023', hint = 'admin.settings.error.value', detail = r.key;
      end if;
    else
      if jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric)
         or (v #>> '{}')::numeric < r.min_value or (v #>> '{}')::numeric > r.max_value then
        raise exception 'bad value for %', r.key using errcode = '22023', hint = 'admin.settings.error.value', detail = r.key;
      end if;
      v := to_jsonb((v #>> '{}')::integer);
    end if;
    insert into public.settings (key, value, updated_by) values (r.key, v, auth.uid())
      on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by
      where public.settings.value is distinct from excluded.value;
    n := n + 1;
  end loop;
  for k in select jsonb_object_keys(coalesce(p_prices, '{}'::jsonb)) loop
    v := p_prices -> k;
    if k !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or not exists (select 1 from public.packages where id = k::uuid)
       or jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric <> trunc((v #>> '{}')::numeric)
       or (v #>> '{}')::numeric < 0 or (v #>> '{}')::numeric > 100000 then
      raise exception 'bad price' using errcode = '22023', hint = 'admin.settings.error.price';
    end if;
    update public.packages set price_bdt = (v #>> '{}')::integer where id = k::uuid;
    n := n + 1;
  end loop;
  return n;
end $$;

-- ---------------------------------------------------------- students ----
create or replace function public.admin_students(p_class smallint default null, p_search text default null)
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(btrim(coalesce(p_search, '')), '');
  v_today date := (now() at time zone 'Asia/Dhaka')::date;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  v_q := left(v_q, 60);
  return (
    select coalesce(jsonb_agg(x.j order by x.created_at desc), '[]'::jsonb) from (
      select p.created_at, jsonb_build_object(
        'id', p.id,
        'name', p.full_name,
        'code', p.student_code,
        'phone', p.phone,
        'email', case when p.email like '%@phone.%' then null else p.email end,
        'class_id', p.class_id,
        'version', p.version,
        'group_code', p.group_code,
        'school', coalesce(sc.name, p.school_name),
        'school_on_lms', coalesce(sc.is_registered, false),
        'active', p.is_active,
        'enrolled', p.enrolled_at is not null,
        'joined_at', p.created_at,
        'blocked_until', (select b.blocked_until from public.student_blocks b where b.student_id = p.id and b.blocked_until > now()),
        'devices', (select count(*) from public.user_devices d where d.user_id = p.id),
        'exams', (select count(*) from public.exam_attempts a where a.student_id = p.id and a.submitted_at is not null),
        'last_exam_at', (select max(a.submitted_at) from public.exam_attempts a where a.student_id = p.id),
        'subjects_until', (select max(sp.ends_on) from public.subject_passes sp
                            where sp.student_id = p.id and sp.class_id = p.class_id and v_today between sp.starts_on and sp.ends_on),
        'live_until', (select max(s.ends_on) from public.subscriptions s
                        where s.student_id = p.id and s.service = 'live' and v_today between s.starts_on and s.ends_on),
        'prep_until', (select max(s.ends_on) from public.subscriptions s
                        where s.student_id = p.id and s.service in ('ssc_prep', 'hsc_prep') and v_today between s.starts_on and s.ends_on)
      ) as j
      from public.profiles p
      left join public.schools sc on sc.id = p.school_id
      where p.role = 'student'
        and (p_class is null or p.class_id = p_class)
        and (v_q is null
             or p.full_name ilike '%' || v_q || '%'
             or p.student_code ilike '%' || v_q || '%'
             or p.phone like '%' || regexp_replace(v_q, '\D', '', 'g') || '%' and regexp_replace(v_q, '\D', '', 'g') <> ''
             or coalesce(sc.name, p.school_name) ilike '%' || v_q || '%')
      order by p.created_at desc
      limit 1000
    ) x
  );
end $$;

create or replace function public.admin_set_student_active(p_id uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  update public.profiles set is_active = coalesce(p_active, true) where id = p_id and role = 'student';
  if not found then raise exception 'no such student' using errcode = 'P0002', hint = 'admin.students.error.notFound'; end if;
  if not coalesce(p_active, true) then
    delete from public.user_devices where user_id = p_id;
  end if;
end $$;

create or replace function public.admin_clear_devices(p_id uuid)
returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles where id = p_id and role = 'student') then
    raise exception 'no such student' using errcode = 'P0002', hint = 'admin.students.error.notFound';
  end if;
  delete from public.user_devices where user_id = p_id;
  get diagnostics n = row_count;
  return n;
end $$;

-- ---------------------------------------------------------------- grants ----
do $$
declare f text;
begin
  revoke all on function public.setting_rules() from public, anon;
  grant execute on function public.setting_rules() to authenticated, service_role;
  foreach f in array array[
    'public.admin_settings()', 'public.admin_save_settings(jsonb, jsonb)',
    'public.admin_students(smallint, text)', 'public.admin_set_student_active(uuid, boolean)',
    'public.admin_clear_devices(uuid)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
