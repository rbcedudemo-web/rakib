-- =============================================================================
-- School homework from question banks (D14): own bank, RBC bank, MCQ auto marks,
-- AI marks for written answers, teacher override.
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
  ('00000000-0000-0000-0000-0000000000d1', 'admin5@test.local', null, '{"role":"admin"}', '{"full_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000d2', null, '8801800000041', '{"role":"school_admin"}', '{"full_name":"প্রধান শিক্ষক"}'),
  ('00000000-0000-0000-0000-0000000000d3', null, '8801800000042', '{"role":"school_teacher"}', '{"full_name":"রিনা ম্যাডাম"}'),
  ('00000000-0000-0000-0000-0000000000d4', null, '8801800000043', '{}', '{}'),
  ('00000000-0000-0000-0000-0000000000d5', null, '8801800000044', '{"role":"school_teacher"}', '{"full_name":"অন্য স্কুলের শিক্ষক"}'),
  ('00000000-0000-0000-0000-0000000000d6', null, '8801800000045', '{"role":"school_teacher"}', '{"full_name":"করিম স্যার"}');
create temp table ids (k text primary key, v uuid);
grant all on ids to authenticated, anon, service_role;

-- two schools, staff, one class 9 student; an RBC lesson with one MCQ and one written question
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d1');
insert into ids values ('a', public.save_school(null, 'প্রশ্নব্যাংক স্কুল', null, true));
insert into ids values ('b', public.save_school(null, 'আরেক স্কুল', null, true));
reset role;
update public.profiles set school_id = (select v from ids where k = 'a') where id in ('00000000-0000-0000-0000-0000000000d2', '00000000-0000-0000-0000-0000000000d3', '00000000-0000-0000-0000-0000000000d6');
update public.profiles set school_id = (select v from ids where k = 'b') where id = '00000000-0000-0000-0000-0000000000d5';
insert into ids values ('subj', (select id from public.subjects where class_id = 9 and version = 'bangla' order by sort limit 1));
insert into ids values ('subj10', (select id from public.subjects where class_id = 10 order by sort limit 1));
insert into public.chapters (subject_id, title, sort) values ((select v from ids where k = 'subj'), 'প্রথম অধ্যায়: উচ্চারণ', 1);
insert into ids values ('ch', (select id from public.chapters where title = 'প্রথম অধ্যায়: উচ্চারণ'));
insert into public.lessons (subject_id, chapter_id, sequence, title, video_url, duration_seconds, is_published, status)
values ((select v from ids where k = 'subj'), (select v from ids where k = 'ch'), 901, 'ম-ফলা', 'https://youtu.be/demo', 600, true, 'ready');
insert into ids values ('lesson', (select id from public.lessons where title = 'ম-ফলা' and sequence = 901));
insert into public.questions (lesson_id, type, prompt, options, correct_index, source)
values ((select v from ids where k = 'lesson'), 'mcq', 'পদ্ম শব্দের উচ্চারণ কোনটি?', '["পদ্‌মো","পদ্দোঁ","পোদ্‌মো","পদমো"]', 1, 'teacher');
insert into public.questions (lesson_id, type, prompt, model_answer, rubric, marking_params, source)
values ((select v from ids where k = 'lesson'), 'written', 'ম-ফলার উচ্চারণ ব্যাখ্যা করো।', 'ম-ফলা আগের বর্ণকে দ্বিত্ব করে।', 'ক-১ খ-২',
        '{"points":[{"text":"ক","marks":1},{"text":"খ","marks":2},{"text":"গ","marks":3},{"text":"ঘ","marks":4}],"partial":true,"language_marks":0,"strictness":"normal","notes":""}', 'teacher');
insert into ids values ('rbc_mcq', (select id from public.questions where prompt = 'পদ্ম শব্দের উচ্চারণ কোনটি?'));
insert into ids values ('rbc_cq', (select id from public.questions where prompt = 'ম-ফলার উচ্চারণ ব্যাখ্যা করো।'));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
select public.enroll_student('সুমি', 9::smallint, 'bangla', 'science');
select public.set_my_school((select v from ids where k = 'a'));
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select public.decide_school_join('00000000-0000-0000-0000-0000000000d4', true);
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');

-- own question bank
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d3');
insert into ids values ('q1', public.save_school_question(null, jsonb_build_object(
  'class_id', 9, 'subject_id', (select v from ids where k = 'subj'), 'chapter_id', (select v from ids where k = 'ch'),
  'type', 'mcq', 'prompt', 'বাংলাদেশের রাজধানী কোথায়?', 'options', jsonb_build_array('ঢাকা', 'খুলনা', 'রাজশাহী', 'সিলেট'), 'correct_index', 0)));
select pg_temp.check((select count(*) = 1 from jsonb_array_elements(public.school_bank(9::smallint)) ), 'a teacher writes a question into the school bank');
select pg_temp.refused($$select public.save_school_question(null, jsonb_build_object('class_id', 9, 'subject_id', (select v from ids where k = 'subj10'), 'type', 'mcq', 'prompt', 'x', 'options', jsonb_build_array('a','b'), 'correct_index', 0))$$, 'the subject must belong to the class');
select pg_temp.refused($$select public.save_school_question(null, jsonb_build_object('class_id', 9, 'subject_id', (select v from ids where k = 'subj'), 'type', 'mcq', 'prompt', 'x', 'options', jsonb_build_array('a','b'), 'correct_index', 5))$$, 'the correct option must exist');
select pg_temp.refused($$select public.save_school_question(null, jsonb_build_object('class_id', 9, 'subject_id', (select v from ids where k = 'subj'), 'type', 'written', 'prompt', 'x'))$$, 'a written question needs a model answer');
select pg_temp.check((select public.import_school_questions(
  jsonb_build_object('class_id', 9, 'subject_id', (select v from ids where k = 'subj'), 'chapter', 'নিজের অধ্যায়'),
  jsonb_build_array(
    jsonb_build_object('type', 'written', 'prompt', 'উদ্দীপকটি পড়ে উত্তর দাও: ক. খ. গ. ঘ.', 'model_answer', 'ক. ... খ. ...', 'rubric', 'ক-১ খ-২ গ-৩ ঘ-৪', 'marks', 10),
    jsonb_build_object('type', 'mcq', 'prompt', 'দুই আর দুই কত?', 'options', jsonb_build_array('৩', '৪'), 'correct_index', 1))) = 2), 'Word import saves many questions at once');
select pg_temp.refused($$select public.import_school_questions(jsonb_build_object('class_id', 9, 'subject_id', (select v from ids where k = 'subj')),
  jsonb_build_array(jsonb_build_object('type', 'mcq', 'prompt', 'ঠিক', 'options', jsonb_build_array('a','b'), 'correct_index', 0), jsonb_build_object('type', 'mcq', 'prompt', '')))$$, 'one broken question saves nothing');
select pg_temp.check((select count(*) = 3 from jsonb_array_elements(public.school_bank(9::smallint, (select v from ids where k = 'subj')))), 'the bank has 3 questions after the import');
select pg_temp.check((select count(*) = 1 from jsonb_array_elements(public.school_bank(null, null, null, 'রাজধানী'))), 'the bank is searchable by text');
insert into ids values ('q2', (select (e ->> 'id')::uuid from jsonb_array_elements(public.school_bank()) e where e ->> 'type' = 'written'));

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select pg_temp.check((select count(*) = 3 from jsonb_array_elements(public.school_bank())), 'another teacher of the school uses the same bank');
select pg_temp.refused($$select public.delete_school_question((select v from ids where k = 'q1'))$$, 'only the writer (or the school admin) deletes a question');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d5');
select pg_temp.check((select jsonb_array_length(public.school_bank()) = 0), 'another school cannot see this bank');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
select pg_temp.refused($$select public.school_bank()$$, 'students cannot open the school bank');
select pg_temp.refused($$select public.school_rbc_bank(9::smallint)$$, 'students cannot open the RBC bank with answers');
select pg_temp.refused($$select * from public.school_questions$$, 'nobody reads the bank table directly');
select pg_temp.refused($$select public.save_homework_ai_mark((select v from ids where k = 'q1'), 1, 'x', '{}')$$, 'only the server saves AI marks');

-- RBC bank for school teachers
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d3');
select pg_temp.check((select count(*) = 2 from jsonb_array_elements(public.school_rbc_bank(9::smallint, (select v from ids where k = 'subj')))), 'the RBC bank lists the lesson questions of the subject');
select pg_temp.check((select count(*) = 1 from jsonb_array_elements(public.school_rbc_bank(9::smallint, null, null, 'পদ্ম'))), 'the RBC bank is searchable by keyword');
select pg_temp.check((select count(*) = 2 from jsonb_array_elements(public.school_rbc_bank(9::smallint, null, 'প্রথম অধ্যায়: উচ্চারণ'))), 'the RBC bank filters by chapter name');
select pg_temp.check((select count(*) = 2 from jsonb_array_elements(public.school_rbc_bank(9::smallint, null, 'উচ্চারণ'))), 'part of the chapter name is enough');
select pg_temp.check((select count(*) = 2 from jsonb_array_elements(public.school_bank(9::smallint, (select v from ids where k = 'subj'), 'নিজের'))), 'the school bank filters by a typed chapter');
select pg_temp.check((select count(*) = 1 from jsonb_array_elements(public.school_bank(9::smallint, null, 'প্রথম অধ্যায়'))), 'the school bank filters by an RBC chapter');
create temp table chs as select public.school_chapters(9::smallint, (select v from ids where k = 'subj')) as c;
select pg_temp.check((select jsonb_array_length(c) = 2 from chs), 'the chapter list has the RBC chapter and the typed one');
select pg_temp.check((select c -> 0 ->> 'name' = 'প্রথম অধ্যায়: উচ্চারণ' and (c -> 0 ->> 'rbc')::int = 2 and (c -> 0 ->> 'own')::int = 1 from chs), 'RBC chapters come first, with both banks'' counts');
select pg_temp.check((select c -> 1 ->> 'name' = 'নিজের অধ্যায়' and (c -> 1 ->> 'own')::int = 2 and (c -> 1 ->> 'rbc')::int = 0 from chs), 'the typed chapter shows its own questions');
insert into ids values ('q3', public.save_school_question(null, jsonb_build_object(
  'class_id', 9, 'subject_id', (select v from ids where k = 'subj'), 'chapter', ' প্রথম অধ্যায়: উচ্চারণ ',
  'type', 'mcq', 'prompt', 'টাইপ করা অধ্যায়', 'options', jsonb_build_array('ক', 'খ'), 'correct_index', 0)));
reset role;
select pg_temp.check((select chapter_id = (select v from ids where k = 'ch') and chapter is null from public.school_questions where id = (select v from ids where k = 'q3')), 'a typed RBC chapter name is saved as that chapter');
delete from public.school_questions where id = (select v from ids where k = 'q3');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d3');
select pg_temp.check((select (e ->> 'marks')::numeric = 10 and e ->> 'model_answer' is not null from jsonb_array_elements(public.school_rbc_bank(9::smallint)) e where e ->> 'type' = 'written'), 'teachers see the model answer and the full marks from the marking form');

-- give homework from both banks plus a typed question
insert into ids values ('hw', public.give_homework(jsonb_build_object(
  'class_id', 9, 'subject_id', (select v from ids where k = 'subj'), 'chapter_id', (select v from ids where k = 'ch'),
  'title', 'প্রথম অধ্যায়: উচ্চারণ', 'instructions', 'সব প্রশ্নের উত্তর দাও', 'due_at', now() + interval '2 days',
  'items', jsonb_build_array(
    jsonb_build_object('source', 'own', 'id', (select v from ids where k = 'q1')),
    jsonb_build_object('source', 'rbc', 'id', (select v from ids where k = 'rbc_mcq'), 'marks', 2),
    jsonb_build_object('source', 'rbc', 'id', (select v from ids where k = 'rbc_cq')),
    jsonb_build_object('source', 'own', 'id', (select v from ids where k = 'q2'), 'marks', 5),
    jsonb_build_object('source', 'new', 'prompt', 'নিজের ভাষায় একটি অনুচ্ছেদ লেখো।', 'marks', 4)))));
insert into ids values ('hw2', public.give_homework(jsonb_build_object('class_id', 9, 'subject_id', (select v from ids where k = 'subj'),
  'chapter', 'নিজের অধ্যায়', 'title', 'নিজের অধ্যায়', 'due_at', now() + interval '1 day',
  'items', jsonb_build_array(jsonb_build_object('source', 'own', 'id', (select v from ids where k = 'q1'))))));
select pg_temp.check((select public.homework_view((select v from ids where k = 'hw2')) -> 'homework' ->> 'chapter' = 'নিজের অধ্যায়'), 'a typed chapter is kept on the homework');
reset role;
select pg_temp.check((select total_marks = 1 + 2 + 10 + 5 + 4 and subject_id is not null from public.homework where id = (select v from ids where k = 'hw')), 'full marks are the sum of the question marks');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d3');
select pg_temp.refused($$select public.give_homework(jsonb_build_object('class_id', 10, 'title', 'x', 'subject', 'গণিত', 'due_at', now() + interval '1 day',
  'items', jsonb_build_array(jsonb_build_object('source', 'rbc', 'id', (select v from ids where k = 'rbc_mcq')))))$$, 'an RBC question of another class cannot be given');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d5');
select pg_temp.refused($$select public.give_homework(jsonb_build_object('class_id', 9, 'title', 'x', 'subject', 'বাংলা', 'due_at', now() + interval '1 day',
  'items', jsonb_build_array(jsonb_build_object('source', 'own', 'id', (select v from ids where k = 'q1')))))$$, 'another school cannot use this school''s questions');
select pg_temp.refused($$select public.homework_view((select v from ids where k = 'hw'))$$, 'another school cannot open the homework');

-- the student sees the questions without answers
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
create temp table seen as select e as h from jsonb_array_elements(public.my_homework()) e where (e ->> 'id')::uuid = (select v from ids where k = 'hw');
select pg_temp.check((select jsonb_array_length(h -> 'items') = 5 from seen), 'the student gets the 5 questions');
select pg_temp.check((select bool_and(i -> 'correct_index' = 'null'::jsonb and not (i ? 'model_answer')) from seen, jsonb_array_elements(h -> 'items') i), 'no correct answers or model answers before the due time');
select pg_temp.check((select h ->> 'chapter' = 'প্রথম অধ্যায়: উচ্চারণ' from seen), 'the chapter is shown');
reset role;
insert into ids select 'i' || sort, id from public.homework_items where homework_id = (select v from ids where k = 'hw');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
select pg_temp.refused($$select public.submit_homework((select v from ids where k = 'hw'), 'one box', '{}')$$, 'homework with questions is not answered in one box');
select pg_temp.refused($$select public.submit_homework_answers((select v from ids where k = 'hw'), '[]')$$, 'an empty answer is refused');
select pg_temp.refused($$select public.submit_homework_answers((select v from ids where k = 'hw'), jsonb_build_array(jsonb_build_object('item_id', (select v from ids where k = 'i3'), 'paths', jsonb_build_array('someone-else/hw-x/1.jpg'))))$$, 'photos must be in the student''s own folder');
select pg_temp.check((select (public.submit_homework_answers((select v from ids where k = 'hw'), jsonb_build_array(
  jsonb_build_object('item_id', (select v from ids where k = 'i1'), 'choice', 0),
  jsonb_build_object('item_id', (select v from ids where k = 'i2'), 'choice', 3),
  jsonb_build_object('item_id', (select v from ids where k = 'i3'), 'text', 'ম-ফলা আগের বর্ণকে দ্বিত্ব করে।',
                     'paths', jsonb_build_array('00000000-0000-0000-0000-0000000000d4/hw-' || (select v from ids where k = 'hw') || '/1.jpg')),
  jsonb_build_object('item_id', (select v from ids where k = 'i4'), 'text', 'আমার উত্তর')
)) ->> 'waiting')::int = 2), 'answers are sent; 2 written answers wait for marking');
select pg_temp.refused($$select public.submit_homework_answers((select v from ids where k = 'hw'), jsonb_build_array(jsonb_build_object('item_id', (select v from ids where k = 'i1'), 'choice', 1)))$$, 'answers are sent once');
create temp table seen2 as select e as h from jsonb_array_elements(public.my_homework()) e where (e ->> 'id')::uuid = (select v from ids where k = 'hw');
select pg_temp.check((select (i ->> 'got')::numeric = 1 from seen2, jsonb_array_elements(h -> 'items') i where i ->> 'id' = (select v from ids where k = 'i1')::text), 'a right MCQ gets its mark at once');
select pg_temp.check((select (i ->> 'got')::numeric = 0 from seen2, jsonb_array_elements(h -> 'items') i where i ->> 'id' = (select v from ids where k = 'i2')::text), 'a wrong MCQ gets 0');
select pg_temp.check((select (i ->> 'got')::numeric = 0 and i ->> 'status' = 'auto' from seen2, jsonb_array_elements(h -> 'items') i where i ->> 'id' = (select v from ids where k = 'i5')::text), 'an unanswered written question gets 0');
select pg_temp.check((select h -> 'marks' = 'null'::jsonb from seen2), 'no total while written answers wait');

-- AI marks (the web server, service role)
reset role;
set local role service_role;
select pg_temp.check((select public.save_homework_ai_mark(a.id, 7.5, 'ভালো হয়েছে, গ অংশে উদাহরণ দাও।',
  '{"points":[{"text":"ক","max":1,"awarded":1,"comment":"ঠিক"}],"teacher_note":"হাতের লেখা অস্পষ্ট"}')
  from public.homework_answers a where a.item_id = (select v from ids where k = 'i3')), 'AI saves marks and advice');
select pg_temp.check((select public.save_homework_ai_mark(a.id, 3, 'ঠিক আছে', '{}') from public.homework_answers a where a.item_id = (select v from ids where k = 'i4')), 'AI marks the second written answer');
select pg_temp.check((select marks = 1 + 0 + 7.5 + 3 + 0 from public.homework_submissions where homework_id = (select v from ids where k = 'hw')), 'the total is added up once nothing waits');
reset role;
insert into ids select 'a' || i.sort, a.id from public.homework_answers a join public.homework_items i on i.id = a.item_id where i.homework_id = (select v from ids where k = 'hw');
insert into ids select 'sub', id from public.homework_submissions where homework_id = (select v from ids where k = 'hw');

select pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
select pg_temp.check((select i ->> 'feedback' = 'ভালো হয়েছে, গ অংশে উদাহরণ দাও।' and i ->> 'status' = 'ai' and jsonb_array_length(i -> 'points') = 1
                        from jsonb_array_elements(public.my_homework()) e, jsonb_array_elements(e -> 'items') i
                       where i ->> 'id' = (select v from ids where k = 'i3')::text), 'the student sees AI marks, advice and part comments');
select pg_temp.check((select not (public.my_homework()::text like '%হাতের লেখা অস্পষ্ট%')), 'the AI note for the teacher is not shown to the student');

-- the teacher sees everything and changes marks
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d3');
create temp table tv as select public.homework_view((select v from ids where k = 'hw')) as v;
select pg_temp.check((select jsonb_array_length(v -> 'items') = 5 and (v -> 'items' -> 2 ->> 'model_answer') is not null from tv), 'the teacher sees the questions with model answers');
select pg_temp.check((select (s -> 'answers' -> 0 ->> 'id') is not null and jsonb_array_length(s -> 'answers') = 5
                        from tv, jsonb_array_elements(v -> 'students') s where s ->> 'student_id' = '00000000-0000-0000-0000-0000000000d4'), 'the teacher sees every answer of the student');
select public.mark_homework_answer((select v from ids where k = 'a3'), 9, 'আমি দেখেছি: ভালো');
select pg_temp.refused($$select public.mark_homework_answer((select v from ids where k = 'a4'), 6, 'x')$$, 'marks above the question''s marks are refused');
select pg_temp.refused($$select public.mark_homework_answer((select v from ids where k = 'a4'), 2.3, 'x')$$, 'marks go in half steps');
select public.mark_homework_answer((select v from ids where k = 'a2'), 2, 'উত্তর ঠিকই ধরা যায়');
select public.mark_homework((select v from ids where k = 'sub'), null, 'সবাই মিলে ভালো করেছ');
reset role;
select pg_temp.check((select marks = 1 + 2 + 9 + 3 + 0 and feedback = 'সবাই মিলে ভালো করেছ' from public.homework_submissions where homework_id = (select v from ids where k = 'hw')), 'teacher marks change the total; overall comment saved');
set local role service_role;
select pg_temp.check((select not public.save_homework_ai_mark(a.id, 1, 'AI again', '{}') from public.homework_answers a where a.item_id = (select v from ids where k = 'i3')), 'AI never overwrites the teacher');
reset role;
select pg_temp.check((select marks = 9 and status = 'teacher' from public.homework_answers where item_id = (select v from ids where k = 'i3')), 'the teacher''s marks stay');

-- unreadable answers stay for the teacher
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d6');
select pg_temp.refused($$select public.mark_homework_answer((select v from ids where k = 'a3'), 1, 'x')$$, 'another teacher cannot mark this homework');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d2');
select public.mark_homework_answer((select v from ids where k = 'a4'), 4, 'প্রধান শিক্ষক বদলালেন');
select pg_temp.check((select (public.homework_view((select v from ids where k = 'hw')) -> 'students' -> 0 ->> 'marks')::numeric = 1 + 2 + 9 + 4), 'the school admin may change marks too');

-- after the due time the student sees the right answers (never the model answer)
reset role;
update public.homework set due_at = now() - interval '1 minute' where id = (select v from ids where k = 'hw');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
select pg_temp.check((select (i ->> 'correct_index')::int = 0 and not (i ? 'model_answer')
                        from jsonb_array_elements(public.my_homework()) e, jsonb_array_elements(e -> 'items') i
                       where i ->> 'id' = (select v from ids where k = 'i1')::text), 'after the due time the right MCQ answer is shown');

-- photos of written answers go with the 30-day clean-up
reset role;
update public.homework_submissions set submitted_at = now() - interval '400 days' where homework_id = (select v from ids where k = 'hw');
select pg_temp.check((select ('00000000-0000-0000-0000-0000000000d4/hw-' || (select v from ids where k = 'hw') || '/1.jpg') = any(public.old_report_photos())), 'old answer photos are found for the clean-up');
select public.clear_old_report_photos(public.old_report_photos());
select pg_temp.check((select cardinality(image_paths) = 0 from public.homework_answers where item_id = (select v from ids where k = 'i3')), 'and removed from the answer');

-- deleting a bank question does not change homework already given
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d3');
select public.delete_school_question((select v from ids where k = 'q1'));
reset role;
select pg_temp.check((select count(*) = 5 from public.homework_items where homework_id = (select v from ids where k = 'hw')), 'given homework keeps its questions');


-- optional AI marking from a school package (6 Dec)
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d3');
select pg_temp.check((select (public.school_ai_status() ->> 'credits')::int = 0), 'a school starts with no AI credits');
select pg_temp.check((select jsonb_array_length(public.school_ai_status() -> 'packages') = 3), 'teachers see the AI packages');
select pg_temp.refused($$select public.buy_school_ai_package('nope')$$, 'an unknown package is refused');
select pg_temp.check((select public.buy_school_ai_package('p50') = 50), 'a teacher buys a package (demo payment adds credits)');
select pg_temp.check((select jsonb_array_length(public.school_ai_status() -> 'purchases') = 1), 'the purchase is listed');
select pg_temp.refused($$select public.school_ai_take_credit((select v from ids where k = 'a1'))$$, 'only the server takes a credit');
select pg_temp.refused($$select public.school_ai_refund((select v from ids where k = 'a'))$$, 'only the server gives a credit back');
select pg_temp.refused($$update public.schools set ai_credits = 999$$, 'nobody changes credits directly');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d5');
select pg_temp.check((select (public.school_ai_status() ->> 'credits')::int = 0), 'another school''s credits are separate');
select pg_temp.act_as('00000000-0000-0000-0000-0000000000d4');
select pg_temp.refused($$select public.buy_school_ai_package('p50')$$, 'students cannot buy AI packages');
select pg_temp.refused($$select public.school_ai_status()$$, 'students cannot see AI credits');
reset role;
set local role service_role;
select pg_temp.check((select public.school_ai_take_credit((select v from ids where k = 'a1')) = (select v from ids where k = 'a')), 'AI marking takes one credit from the homework''s school');
select public.school_ai_refund((select v from ids where k = 'a'));
reset role;
select pg_temp.check((select ai_credits = 50 from public.schools where id = (select v from ids where k = 'a')), 'a failed AI marking gives the credit back');
update public.schools set ai_credits = 0 where id = (select v from ids where k = 'a');
set local role service_role;
select pg_temp.refused($$select public.school_ai_take_credit((select v from ids where k = 'a1'))$$, 'no credits: AI marking is refused');
reset role;

reset role;
rollback;
\echo ALL SCHOOL BANK TESTS PASSED
