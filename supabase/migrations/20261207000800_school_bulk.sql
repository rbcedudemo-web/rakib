-- Tick several lines and delete them together; empty one section's whole week of routine.
-- Each line goes through the same single-line function, so the same rules apply. All or nothing.

create or replace function public.school_bulk_delete(p_kind text, p_ids uuid[])
returns integer
language plpgsql security invoker set search_path = '' as $$
declare i uuid; n integer := 0;
begin
  if p_ids is null or cardinality(p_ids) = 0 then return 0; end if;
  if cardinality(p_ids) > 600 then raise exception 'too many' using errcode = '22023', hint = 'school.import.tooMany'; end if;
  foreach i in array (select array_agg(distinct x) from unnest(p_ids) x) loop
    case p_kind
      when 'roster'   then perform public.delete_roster_row(i);
      when 'calendar' then perform public.delete_school_calendar(i);
      when 'notice'   then perform public.delete_school_notice(i);
      when 'paper'    then perform public.delete_exam_paper(i);
      else raise exception 'bad kind' using errcode = '22023';
    end case;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.clear_routine_week(p_section uuid)
returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.is_school_admin() then raise exception 'school admin only' using errcode = '42501'; end if;
  if not exists (select 1 from public.school_sections where id = p_section and school_id = public.my_school_id()) then
    raise exception 'not ours' using errcode = 'P0002', hint = 'school.error.notYours';
  end if;
  delete from public.school_routine where section_id = p_section;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.school_bulk_delete(text, uuid[]) from public, anon;
revoke all on function public.clear_routine_week(uuid) from public, anon;
grant execute on function public.school_bulk_delete(text, uuid[]) to authenticated, service_role;
grant execute on function public.clear_routine_week(uuid) to authenticated, service_role;
