-- =============================================================================
-- Investor demo: "শুধু আমন্ত্রিত" (invite only).
--   invite_only = true: a new mobile number or email can no longer make its own
--   student account on the login page; only accounts an admin made can sign in.
--   Existing accounts sign in as before. Default false (open, as before).
-- Safe to run more than once.
-- =============================================================================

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
    ('report_keep_days',         'int',  30,   1095,   '365'::jsonb, 14::smallint),
    ('invite_only',              'bool', null::integer, null::integer, 'false'::jsonb, 15::smallint)
$$;

insert into public.settings (key, value) values ('invite_only', 'false'::jsonb) on conflict (key) do nothing;
