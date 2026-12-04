-- =============================================================================
-- AI Tutor bank + AI marking tests (D6). Run by npm run db:test after marking_test.sql.
-- No AI is called here: this checks the database rules around it.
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

create or replace function pg_temp.act_as_admin_db() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;

-- position of the option with this text in a question of an attempt view
create or replace function pg_temp.pos(v jsonb, qn int, txt text) returns int language sql as $$
  select (o.p - 1)::int
    from jsonb_array_elements(v -> 'questions') q,
         jsonb_array_elements_text(q -> 'options') with ordinality o(t, p)
   where (q ->> 'n')::int = qn and o.t = txt
$$;
grant execute on all functions in schema pg_temp to authenticated;
create temp table t (k text primary key, v jsonb);
grant all on t to authenticated;

-- ------------------------------------------------------------- set up ----

create or replace function pg_temp.act_as_server() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;
grant all on t to service_role;

-- ------------------------------------------------------------- set up ----
insert into auth.users (id, email, phone, raw_app_meta_data, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', null, '8801700000001', '{"role":"teacher"}', '{"full_name":"Bangla Teacher"}'),
  ('00000000-0000-0000-0000-0000000000a2', null, '8801700000002', '{"role":"teacher"}', '{"full_name":"Math Teacher"}'),
  ('00000000-0000-0000-0000-0000000000b1', null, '8801800000001', '{}', '{}');
insert into public.teacher_subjects (teacher_id, subject_id)
select '00000000-0000-0000-0000-0000000000a1', id from public.subjects where class_id = 9 and version = 'bangla' and code = 'bangla-1';
insert into public.teacher_subjects (teacher_id, subject_id)
select '00000000-0000-0000-0000-0000000000a2', id from public.subjects where class_id = 9 and version = 'bangla' and code = 'math';
insert into public.lessons (id, subject_id, sequence, title, video_url, duration_seconds, is_published, status)
select x.id::uuid, s.id, x.seq, x.title, 'https://youtu.be/demo', 600, true, 'ready'
  from public.subjects s,
       (values ('10000000-0000-0000-0000-000000000001', 1, 'পাঠ ১'), ('10000000-0000-0000-0000-000000000002', 2, 'পাঠ ২')) x(id, seq, title)
 where s.class_id = 9 and s.version = 'bangla' and s.code = 'bangla-1';
insert into public.exam_settings (lesson_id, mcq_count, written_count, duration_minutes, mcq_marks, written_marks)
values ('10000000-0000-0000-0000-000000000001', 1, 1, 5, 1, 5);
insert into public.questions (lesson_id, type, prompt, options, correct_index, model_answer, marking_params) values
  ('10000000-0000-0000-0000-000000000001', 'mcq', 'প্রশ্ন ১', '["ঠিক","ভুল ক","ভুল খ","ভুল গ"]', 0, null, null),
  ('10000000-0000-0000-0000-000000000001', 'written', 'লিখিত প্রশ্ন', null, null, 'আদর্শ উত্তর',
   '{"points":[{"text":"সংজ্ঞা","marks":2},{"text":"উদাহরণ","marks":3}],"partial":true,"language_marks":0,"strictness":"normal","notes":""}');
select pg_temp.refused($$insert into public.questions (lesson_id, type, prompt, model_answer, marking_params)
                         values ('10000000-0000-0000-0000-000000000001', 'written', 'x', 'y', '[1]')$$,
                       'marking form must be an object');

-- ------------------------------------------------------------- tutor ----
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select public.enroll_student('রাফি', 9::smallint, 'bangla', 'science');
select pg_temp.refused($$select public.tutor_start('10000000-0000-0000-0000-000000000002', 'পাঠ ২ নিয়ে প্রশ্ন')$$,
                       'tutor will not open for a locked lesson');
select pg_temp.refused($$select public.tutor_start('10000000-0000-0000-0000-000000000001', 'ক')$$, 'a one-letter question is refused');
select pg_temp.refused(format($$select public.tutor_start('10000000-0000-0000-0000-000000000001', %L)$$, repeat('ক', 501)),
                       'a question over 500 letters is refused');
insert into t select 'c1', public.tutor_start('10000000-0000-0000-0000-000000000001', 'বিশেষ্য কী?');
insert into t select 'c2', public.tutor_start('10000000-0000-0000-0000-000000000001', 'উদাহরণ দাও');
select pg_temp.check((select (a.v ->> 'conversation_id') = (b.v ->> 'conversation_id') and (b.v ->> 'used')::int = 2
                         and (b.v ->> 'limit')::int = 30
                        from t a, t b where a.k = 'c1' and b.k = 'c2'),
                     'questions of one day and lesson go in one conversation, counted against the limit');
select pg_temp.refused($$insert into public.tutor_messages (conversation_id, role, content)
                         select (v ->> 'conversation_id')::uuid, 'assistant', 'fake' from t where k = 'c1'$$,
                       'a student cannot write the tutor''s answers');
select pg_temp.refused($$select public.save_ai_mark(gen_random_uuid(), 1, '', '{}')$$,
                       'a student cannot save AI marks');
select pg_temp.check((select count(*) = 0 from public.lesson_qa), 'a student cannot read the answer bank');

-- the server (service role) answers and saves into the bank
select pg_temp.act_as_server();
insert into public.tutor_messages (conversation_id, role, content, attachments)
select (v ->> 'conversation_id')::uuid, 'assistant', 'বিশেষ্য হলো নাম।', '{"source":"ai"}' from t where k = 'c1';
insert into public.lesson_qa (lesson_id, question, answer, source, approved)
values ('10000000-0000-0000-0000-000000000001', 'বিশেষ্য কী?', 'বিশেষ্য হলো নাম।', 'ai', false);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select jsonb_array_length(d -> 'messages') = 3 and d -> 'messages' -> 0 ->> 'role' = 'user'
                         and d -> 'messages' -> 2 ->> 'source' = 'ai' and (d ->> 'used')::int = 2
                        from public.tutor_today('10000000-0000-0000-0000-000000000001') d),
                     'student sees today''s chat with the tutor''s answer');

-- teachers manage the bank of their own lessons only
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a2');
select pg_temp.check((select count(*) = 0 from public.lesson_qa), 'teacher of another subject cannot see this bank');
select pg_temp.refused($$insert into public.lesson_qa (lesson_id, question, answer) values ('10000000-0000-0000-0000-000000000001', 'প্রশ্ন', 'উত্তর')$$,
                       'teacher of another subject cannot add to this bank');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
update public.lesson_qa set approved = true, approved_by = auth.uid(), answer = 'বিশেষ্য হলো কোনো কিছুর নাম।' where source = 'ai';
insert into public.lesson_qa (lesson_id, question, answer, approved, created_by)
values ('10000000-0000-0000-0000-000000000001', 'সর্বনাম কী?', 'বিশেষ্যের বদলে বসে।', true, auth.uid());
select pg_temp.refused($$insert into public.lesson_qa (lesson_id, question, answer, source, hits) values ('10000000-0000-0000-0000-000000000001', 'প্র', 'উ', 'ai', 0)$$,
                       'a teacher cannot add an entry pretending to be from AI');
select pg_temp.check((select (r -> 0 ->> 'approved')::int = 2 and (r -> 0 ->> 'to_check')::int = 0 from public.tutor_bank_counts() r
                       where r -> 0 ->> 'lesson_id' = '10000000-0000-0000-0000-000000000001'),
                     'teacher approves the AI answer and adds one; counts show 2 approved');
select pg_temp.check((select public.tutor_start('10000000-0000-0000-0000-000000000002', 'শিক্ষক হিসেবে দেখছি') ->> 'limit' is null),
                     'the subject''s teacher may try the tutor on any lesson, with no limit');

-- the daily limit
select pg_temp.act_as_admin_db();
insert into public.settings (key, value) values ('tutor_daily_limit', '2') on conflict (key) do update set value = excluded.value;
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.refused($$select public.tutor_start('10000000-0000-0000-0000-000000000001', 'তৃতীয় প্রশ্ন')$$,
                       'the third question of the day is refused when the limit is 2');

-- ---------------------------------------------------------- AI marking ----
insert into t select 'a1', public.start_exam('10000000-0000-0000-0000-000000000001');
select public.save_exam_answer((v ->> 'id')::uuid, (v -> 'questions' -> 0 ->> 'id')::uuid, pg_temp.pos(v, 1, 'ঠিক')) from t where k = 'a1';
select public.save_exam_answer((v ->> 'id')::uuid, (q ->> 'id')::uuid, null,
                               array['00000000-0000-0000-0000-0000000000b1/' || (v ->> 'id') || '/1.jpg'])
  from t, jsonb_array_elements(v -> 'questions') q where k = 'a1' and q ->> 'type' = 'written';
select pg_temp.act_as_admin_db();
insert into t select 'ans', to_jsonb(aa.id) from public.attempt_answers aa join public.questions q on q.id = aa.question_id
 where q.type = 'written';
select pg_temp.act_as_server();
select pg_temp.refused(format($$select public.save_ai_mark(%L, 3, 'x', '{}')$$, v #>> '{}'), 'AI cannot mark while the exam is running')
  from t where k = 'ans';
select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select public.submit_exam((v ->> 'id')::uuid) from t where k = 'a1';

select pg_temp.act_as_server();
select pg_temp.refused(format($$select public.save_ai_mark(%L, 5.5, 'x', '{}')$$, v #>> '{}'), 'AI marks above full marks are refused')
  from t where k = 'ans';
select pg_temp.check((select public.save_ai_mark((v #>> '{}')::uuid, null, null, '{"readable":false}') ->> 'skipped' = 'unreadable'
                        from t where k = 'ans'),
                     'an unreadable photo stays with the teacher');
select pg_temp.check((select marking_status = 'pending_teacher' and ai_details ->> 'readable' = 'false'
                        from public.attempt_answers where id = (select (v #>> '{}')::uuid from t where k = 'ans')),
                     '... and the reason is kept for the teacher');
select pg_temp.check((select (public.save_ai_mark((v #>> '{}')::uuid, 3.5, 'ভালো হয়েছে', '{"readable":true,"points":[]}') ->> 'attempt_score')::numeric = 4.5
                        from t where k = 'ans'),
                     'AI gives 3.5: attempt score 1 + 3.5 = 4.5');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000b1');
select pg_temp.check((select (q ->> 'marks_awarded')::numeric = 3.5 and q ->> 'feedback' = 'ভালো হয়েছে' and q ->> 'marking_status' = 'ai'
                      from t, jsonb_array_elements(public.exam_attempt_view((select (v ->> 'id')::uuid from t where k = 'a1')) -> 'questions') q
                      where t.k = 'a1' and q ->> 'type' = 'written'),
                     'student sees the AI marks and comment straight away');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000a1');
select pg_temp.check((select q -> 0 ->> 'marking_status' = 'ai' and q -> 0 -> 'marking_params' -> 'points' -> 1 ->> 'text' = 'উদাহরণ'
                         and q -> 0 -> 'ai_details' ->> 'readable' = 'true'
                      from public.marking_queue('marked') q),
                     'teacher sees AI marks with the marking form and AI''s details');
select public.mark_answer((v #>> '{}')::uuid, 4, 'শিক্ষক দেখেছেন', 'AI কম দিয়েছিল') from t where k = 'ans';
select pg_temp.act_as_server();
select pg_temp.check((select public.save_ai_mark((v #>> '{}')::uuid, 1, 'x', '{}') ->> 'skipped' = 'teacher' from t where k = 'ans'),
                     'AI never changes marks a teacher gave');
select pg_temp.check((select marks_awarded = 4 and marking_status = 'teacher' from public.attempt_answers
                       where id = (select (v #>> '{}')::uuid from t where k = 'ans')),
                     '... the teacher''s 4 stays');

reset role;
rollback;
\echo ALL AI TESTS PASSED
