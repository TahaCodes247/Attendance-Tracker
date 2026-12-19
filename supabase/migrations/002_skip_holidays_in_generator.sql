-- Smart Attendance Manager — Update `generate_class_sessions` to skip non-teaching dates
-- Run this in: Supabase Dashboard -> SQL Editor -> New query -> Run
--
-- Effect:
--   Regular weekly sessions are skipped on dates present in `day_cancellations`
--   (holidays, mid-sem exam weeks, breaks) so they are never created or counted
--   toward remaining scheduled classes. Existing pending sessions cancelled by
--   adding a holiday remain linked via `day_cancellation_id` so removing that
--   holiday restores them cleanly.

create or replace function public.generate_class_sessions(
  p_semester_id uuid,
  p_start_date date,
  p_end_date date
)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_sem_start date;
  v_sem_end date;
  v_range_start date;
  v_range_end date;
  v_inserted_count integer := 0;
begin
  if p_end_date < p_start_date then
    return 0;
  end if;

  select s.start_date, s.end_date
    into v_sem_start, v_sem_end
  from public.semesters s
  where s.id = p_semester_id
    and s.user_id = auth.uid();

  if v_sem_start is null then
    raise exception 'Semester not found or access denied.';
  end if;

  v_range_start := greatest(p_start_date, v_sem_start);
  v_range_end := least(p_end_date, v_sem_end);

  if v_range_end < v_range_start then
    return 0;
  end if;

  with inserted as (
    insert into public.class_sessions (
      user_id,
      semester_id,
      subject_id,
      timetable_slot_id,
      origin_type,
      original_date,
      session_date,
      start_time,
      end_time,
      room,
      weight,
      status
    )
    select
      ts.user_id,
      ts.semester_id,
      ts.subject_id,
      ts.id,
      'regular'::public.session_origin_type,
      d.day_date,
      d.day_date,
      ts.start_time,
      ts.end_time,
      coalesce(ts.room, subj.default_room),
      ts.weight,
      'pending'::public.session_status
    from generate_series(v_range_start, v_range_end, interval '1 day') as gs(ts_val)
    cross join lateral (select gs.ts_val::date as day_date) as d
    join public.timetable_slots ts
      on ts.semester_id = p_semester_id
     and ts.user_id = auth.uid()
     and ts.is_active = true
     and ts.day_of_week = extract(isodow from d.day_date)::smallint
     and d.day_date >= ts.effective_from
     and (ts.effective_until is null or d.day_date <= ts.effective_until)
    join public.subjects subj
      on subj.id = ts.subject_id
    left join public.day_cancellations dc
      on dc.semester_id = p_semester_id
     and dc.cancel_date = d.day_date
    where dc.id is null
    on conflict (timetable_slot_id, original_date)
      where timetable_slot_id is not null and original_date is not null
    do nothing
    returning 1
  )
  select count(*)::integer into v_inserted_count from inserted;

  return v_inserted_count;
end;
$$;
