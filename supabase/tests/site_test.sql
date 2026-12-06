-- =============================================================================
-- Site pages (D13): terms/contact/community texts, contact messages.
-- =============================================================================
\set ON_ERROR_STOP 1
begin;

create or replace function pg_temp.check(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAIL: %', label; end if;
  raise notice 'ok   %', label;
end $$;
create or replace function pg_temp.refused(stmt text, label text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when others then
    raise notice 'ok   % (refused: %)', label, sqlerrm;
    return;
  end;
  raise exception 'FAIL: % (statement was allowed)', label;
end $$;
create or replace function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
end $$;
create or replace function pg_temp.act_as_anon() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

insert into auth.users (id, email, phone, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin4@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000a2', null, '8801900000031', '{}', '{}');

-- admin writes the texts
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select public.admin_save_site_content(jsonb_build_object(
  'terms', E'# ১. সাধারণ\nএকটি নিয়ম', 'contact_phone', '09600000000', 'contact_email', 'info@example.com',
  'community_url', 'https://www.facebook.com/groups/demo', 'community_url_9', 'https://facebook.com/groups/class9')) = 5),
  'admin saves terms, contact and community links');
select pg_temp.refused($$select public.admin_save_site_content('{"community_url": "https://evil.example.com/x"}')$$, 'only Facebook/WhatsApp/Telegram links');
select pg_temp.refused($$select public.admin_save_site_content('{"contact_email": "not an email"}')$$, 'a wrong email is refused');
select pg_temp.refused($$select public.admin_save_site_content('{"secret": "x"}')$$, 'an unknown key is refused');
select pg_temp.refused($$select public.admin_save_site_content('{"terms": 5}')$$, 'text only');

-- everyone reads
select pg_temp.act_as_anon();
select pg_temp.check((select value like '# ১.%' from public.site_content where key = 'terms'), 'a visitor reads the terms');
select pg_temp.refused($$insert into public.site_content (key, value) values ('terms', 'x')$$, 'a visitor cannot write');
select pg_temp.refused($$select public.admin_save_site_content('{"terms": "x"}')$$, 'a visitor cannot use the admin function');

-- contact messages
select public.send_contact_message('অতিথি', '01711-000000', 'ভর্তি সম্পর্কে জানতে চাই');
select pg_temp.refused($$select public.send_contact_message('অতিথি', '', 'হ্যালো')$$, 'a visitor must give a mobile number');
select pg_temp.refused($$select public.send_contact_message('', '01711000000', 'হ্যালো')$$, 'a name is needed');
select pg_temp.refused($$select * from public.contact_messages$$, 'a visitor cannot read messages');
select public.send_contact_message('অতিথি', '01711000000', 'আবার') from generate_series(1, 4);
select pg_temp.refused($$select public.send_contact_message('অতিথি', '01711000000', 'ষষ্ঠ বার')$$, 'at most 5 a day from one number');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select public.send_contact_message('মিম', null, 'লগইন হয়ে আছি, নম্বর না দিলেও চলে');
select pg_temp.refused($$select public.admin_contact_messages()$$, 'a student cannot read the messages');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select jsonb_array_length(public.admin_contact_messages()) = 6), 'admin reads all messages');
select pg_temp.check((select public.admin_contact_messages() @> '[{"name":"মিম","phone":"8801900000031"}]'), 'a signed-in sender shows their account number');
select public.admin_mark_message((select (m ->> 'id')::uuid from jsonb_array_elements(public.admin_contact_messages()) m where m ->> 'name' = 'মিম'), true);
select pg_temp.check((select public.admin_contact_messages() @> '[{"name":"মিম","is_read":true}]'), 'admin marks a message read');

reset role;
select pg_temp.check((select public.purge_old_contact_messages() = 0), 'clean-up keeps new messages');
rollback;
\echo ALL SITE TESTS PASSED
