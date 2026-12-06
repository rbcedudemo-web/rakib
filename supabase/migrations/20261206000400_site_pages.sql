-- =============================================================================
-- D13: Community, Terms, Contact (texts the RBC admin writes) and contact messages.
--   site_content            key -> text; everyone reads, the admin writes (admin_save_site_content)
--     terms                 ব্যবহারের নিয়ম (lines starting "# " are headings)
--     contact_phone, contact_whatsapp, contact_email, contact_address, contact_hours
--     community_url         Facebook group for everyone; community_url_6 .. community_url_12 per class
--     community_note        rules shown on the community page
--   contact_messages        "send us a message" from the contact page (visitors too);
--                           only the admin reads them (admin_contact_messages, admin_mark_message)
-- Safe to run more than once.
-- =============================================================================

create table if not exists public.site_content (
  key         text primary key check (key in (
                'terms', 'contact_phone', 'contact_whatsapp', 'contact_email', 'contact_address', 'contact_hours',
                'community_url', 'community_note',
                'community_url_6', 'community_url_7', 'community_url_8', 'community_url_9',
                'community_url_10', 'community_url_11', 'community_url_12')),
  value       text not null default '' check (char_length(value) <= 20000),
  updated_at  timestamptz not null default now(),
  updated_by  uuid references public.profiles(id) on delete set null
);
alter table public.site_content enable row level security;
revoke all on public.site_content from anon, authenticated;
grant select (key, value) on public.site_content to anon, authenticated;
grant all on public.site_content to service_role;
drop policy if exists "site_content: everyone reads" on public.site_content;
create policy "site_content: everyone reads" on public.site_content for select to anon, authenticated using (true);

create table if not exists public.contact_messages (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references public.profiles(id) on delete set null,
  name        text not null check (char_length(btrim(name)) between 1 and 120),
  phone       text check (phone is null or char_length(phone) <= 30),
  message     text not null check (char_length(btrim(message)) between 1 and 2000),
  is_read     boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists contact_messages_created_idx on public.contact_messages (created_at desc);
alter table public.contact_messages enable row level security;
revoke all on public.contact_messages from anon, authenticated;
grant all on public.contact_messages to service_role;

-- p_values: {"terms": "...", "contact_phone": "...", ...}; unknown keys are refused.
create or replace function public.admin_save_site_content(p_values jsonb)
returns integer
language plpgsql security definer set search_path = '' as $$
declare k text; v text; n integer := 0;
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  if jsonb_typeof(coalesce(p_values, '{}'::jsonb)) <> 'object' then
    raise exception 'bad input' using errcode = '22023', hint = 'admin.site.error.value';
  end if;
  for k in select jsonb_object_keys(p_values) loop
    if jsonb_typeof(p_values -> k) <> 'string' then
      raise exception 'bad value for %', k using errcode = '22023', hint = 'admin.site.error.value';
    end if;
    v := btrim(p_values ->> k);
    if k like 'community_url%' and v <> '' and v !~* '^https://([a-z0-9-]+\.)*(facebook\.com|fb\.com|fb\.me|whatsapp\.com|t\.me)/' then
      raise exception 'bad link for %', k using errcode = '22023', hint = 'admin.site.error.link';
    end if;
    if k = 'contact_email' and v <> '' and v !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
      raise exception 'bad email' using errcode = '22023', hint = 'admin.site.error.email';
    end if;
    insert into public.site_content (key, value, updated_by) values (k, v, auth.uid())
      on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
    n := n + 1;
  end loop;
  return n;
exception when check_violation then
  raise exception 'bad value' using errcode = '22023', hint = 'admin.site.error.value';
end $$;

-- A message from the contact page. Visitors may send too; at most 5 per mobile number
-- (or per account) in a day, to keep it tidy.
create or replace function public.send_contact_message(p_name text, p_phone text, p_message text)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_phone text := nullif(regexp_replace(coalesce(p_phone, ''), '[^0-9+]', '', 'g'), '');
  v_msg text := btrim(coalesce(p_message, ''));
  v_uid uuid := auth.uid();
begin
  if v_name = '' or char_length(v_name) > 120 then raise exception 'name' using errcode = '22023', hint = 'contact.error.name'; end if;
  if v_msg = '' or char_length(v_msg) > 2000 then raise exception 'message' using errcode = '22023', hint = 'contact.error.message'; end if;
  if v_uid is null and (v_phone is null or char_length(v_phone) < 10) then
    raise exception 'phone' using errcode = '22023', hint = 'contact.error.phone';
  end if;
  if (select count(*) from public.contact_messages m
       where m.created_at > now() - interval '1 day'
         and ((v_uid is not null and m.user_id = v_uid) or (v_phone is not null and m.phone = v_phone))) >= 5 then
    raise exception 'too many' using errcode = '54000', hint = 'contact.error.tooMany';
  end if;
  insert into public.contact_messages (user_id, name, phone, message) values (v_uid, v_name, left(v_phone, 30), v_msg);
end $$;

create or replace function public.admin_contact_messages()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
            'id', m.id, 'name', m.name, 'phone', coalesce(m.phone, p.phone), 'message', m.message, 'is_read', m.is_read,
            'created_at', m.created_at, 'student_code', p.student_code, 'role', p.role) order by m.created_at desc), '[]'::jsonb)
          from (select * from public.contact_messages order by created_at desc limit 300) m
          left join public.profiles p on p.id = m.user_id);
end $$;

create or replace function public.admin_mark_message(p_id uuid, p_read boolean)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'admin only' using errcode = '42501'; end if;
  update public.contact_messages set is_read = coalesce(p_read, true) where id = p_id;
end $$;

-- Messages older than a year go with the nightly clean-up of old reports.
create or replace function public.purge_old_contact_messages()
returns integer
language sql security definer set search_path = '' as $$
  with d as (delete from public.contact_messages where created_at < now() - interval '365 days' returning 1)
  select count(*)::integer from d
$$;

do $$
declare f text;
begin
  foreach f in array array['public.admin_save_site_content(jsonb)', 'public.admin_contact_messages()', 'public.admin_mark_message(uuid, boolean)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  revoke all on function public.send_contact_message(text, text, text) from public;
  grant execute on function public.send_contact_message(text, text, text) to anon, authenticated, service_role;
  revoke all on function public.purge_old_contact_messages() from public, anon, authenticated;
  grant execute on function public.purge_old_contact_messages() to service_role;
end $$;
