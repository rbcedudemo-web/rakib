-- =============================================================================
-- School AI marking is optional and paid by the school (Rakib, 6 Dec 2026).
-- Teachers mark written homework themselves. "AI দিয়ে দেখাও" uses one credit per
-- answer from the school's AI package; the demo "payment" adds credits without money.
-- Package sizes and prices below are placeholders until Rakib sets them.
-- =============================================================================

alter table public.schools add column if not exists ai_credits integer not null default 0 check (ai_credits >= 0);
-- column grants on schools stay as before (ai_credits is not readable directly)

create table if not exists public.school_ai_packages (
  code       text primary key check (code ~ '^[a-z0-9_]{2,30}$'),
  credits    integer not null check (credits > 0),
  price_bdt  integer not null check (price_bdt >= 0),
  sort       integer not null default 0,
  is_active  boolean not null default true
);
alter table public.school_ai_packages enable row level security;
revoke all on public.school_ai_packages from anon, authenticated;
grant all on public.school_ai_packages to service_role;

insert into public.school_ai_packages (code, credits, price_bdt, sort) values
  ('p50', 50, 300, 1), ('p200', 200, 1000, 2), ('p500', 500, 2200, 3)
on conflict (code) do nothing;

create table if not exists public.school_ai_purchases (
  id          uuid primary key default gen_random_uuid(),
  school_id   uuid not null references public.schools(id) on delete cascade,
  package     text not null,
  credits     integer not null,
  price_bdt   integer not null,
  bought_by   uuid references public.profiles(id) on delete set null,
  status      text not null default 'demo_paid' check (status in ('demo_paid', 'paid')),
  created_at  timestamptz not null default now()
);
create index if not exists school_ai_purchases_school_idx on public.school_ai_purchases (school_id, created_at desc);
alter table public.school_ai_purchases enable row level security;
revoke all on public.school_ai_purchases from anon, authenticated;
grant all on public.school_ai_purchases to service_role;

-- --------------------------------------------------------------- status ----
create or replace function public.school_ai_status()
returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id();
begin
  if not public.is_school_staff() then raise exception 'not school staff' using errcode = '42501', hint = 'school.error.notYours'; end if;
  return jsonb_build_object(
    'credits', (select ai_credits from public.schools where id = v_school),
    'used', (select count(*) from public.homework_answers a
               join public.homework_submissions s on s.id = a.submission_id
               join public.homework h on h.id = s.homework_id
              where h.school_id = v_school and a.details ? 'model'),
    'packages', coalesce((select jsonb_agg(jsonb_build_object('code', p.code, 'credits', p.credits, 'price', p.price_bdt) order by p.sort)
                            from public.school_ai_packages p where p.is_active), '[]'),
    'purchases', coalesce((select jsonb_agg(x order by x->>'at' desc) from (
                   select jsonb_build_object('credits', b.credits, 'price', b.price_bdt, 'status', b.status, 'at', b.created_at,
                                             'by', (select full_name from public.profiles where id = b.bought_by)) as x
                     from public.school_ai_purchases b where b.school_id = v_school
                    order by b.created_at desc limit 20) t), '[]')
  );
end $$;

-- Demo payment: no money moves; the package's credits are added at once.
create or replace function public.buy_school_ai_package(p_code text)
returns integer
language plpgsql security definer set search_path = '' as $$
declare v_school uuid := public.my_school_id(); p public.school_ai_packages; v integer;
begin
  if not public.is_school_staff() then raise exception 'not school staff' using errcode = '42501', hint = 'school.error.notYours'; end if;
  select * into p from public.school_ai_packages where code = p_code and is_active;
  if not found then raise exception 'package' using errcode = '22023', hint = 'school.ai.error.package'; end if;
  insert into public.school_ai_purchases (school_id, package, credits, price_bdt, bought_by)
  values (v_school, p.code, p.credits, p.price_bdt, auth.uid());
  update public.schools set ai_credits = ai_credits + p.credits where id = v_school returning ai_credits into v;
  return v;
end $$;

-- ------------------------------------------- credits for one AI marking ----
-- Server only (after it has checked the teacher may see this homework).
create or replace function public.school_ai_take_credit(p_answer_id uuid)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_school uuid; v_left integer;
begin
  select h.school_id into v_school
    from public.homework_answers a
    join public.homework_submissions s on s.id = a.submission_id
    join public.homework h on h.id = s.homework_id
   where a.id = p_answer_id;
  if v_school is null then raise exception 'answer' using errcode = '22023', hint = 'school.error.notYours'; end if;
  update public.schools set ai_credits = ai_credits - 1 where id = v_school and ai_credits > 0 returning ai_credits into v_left;
  if v_left is null then raise exception 'no credits' using errcode = '22023', hint = 'school.ai.error.noCredits'; end if;
  return v_school;
end $$;

create or replace function public.school_ai_refund(p_school uuid)
returns void
language sql security definer set search_path = '' as $$
  update public.schools set ai_credits = ai_credits + 1 where id = p_school;
$$;

do $$
declare f text;
begin
  foreach f in array array['public.school_ai_status()', 'public.buy_school_ai_package(text)'] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
  foreach f in array array['public.school_ai_take_credit(uuid)', 'public.school_ai_refund(uuid)'] loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;
