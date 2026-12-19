-- Smart Attendance Manager — Phase 1 Initial Database Schema
-- Run this file in: Supabase Dashboard -> SQL Editor -> New query -> Run
-- (Or via Supabase CLI: `supabase db push`)
--
-- Core design principles:
--   1. Regular weekly rules (`timetable_slots`) are separate from actual
--      class occurrences (`class_sessions`).
--   2. Theory and Practical subjects are stored as separate rows in `subjects`
--      so their calculations never mix.
--   3. Session-based attendance is the default (`weight = 1`), while still
--      supporting custom hour/unit weights when needed.
--   4. Every table is protected by Row Level Security (RLS) so each user can
--      only access their own records.
--   5. Class generation uses an idempotent database function (`ON CONFLICT DO NOTHING`)
--      so refreshing or using multiple devices never creates duplicates.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. ENUM TYPES
-- ---------------------------------------------------------------------------

do $$ begin
  create type public.subject_type as enum ('theory', 'practical');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.session_origin_type as enum ('regular', 'extra', 'rescheduled');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.session_status as enum (
    'pending',
    'present',
    'absent',
    'cancelled',
    'rescheduled'
  );
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.import_status as enum (
    'processing',
    'needs_review',
    'applied',
    'failed'
  );
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- 2. SHARED TRIGGER HELPERS
-- ---------------------------------------------------------------------------

-- Automatically refreshes `updated_at` whenever a row is modified.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. TABLES
-- ---------------------------------------------------------------------------

-- 3.1 User profiles & global preferences
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  timezone text not null default 'Asia/Kolkata',
  default_min_attendance smallint not null default 75
    check (default_min_attendance between 1 and 100),
  reminder_enabled boolean not null default true,
  reminder_delay_minutes smallint not null default 5
    check (reminder_delay_minutes between 0 and 180),
  week_starts_on smallint not null default 1
    check (week_starts_on in (0, 1)), -- 1 = Monday, 0 = Sunday
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Auto-create a profile row whenever a new student signs up via Supabase Auth.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3.2 Semesters (complete isolation between semesters)
create table if not exists public.semesters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  start_date date not null,
  end_date date not null,
  min_attendance_pct smallint not null default 75
    check (min_attendance_pct between 1 and 100),
  is_active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint semesters_valid_dates check (end_date >= start_date)
);

-- At most one active semester per user.
create unique index if not exists uq_semesters_one_active_per_user
  on public.semesters (user_id)
  where is_active = true;

-- 3.3 Subjects (Theory and Practical stored as separate rows)
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  semester_id uuid not null references public.semesters (id) on delete cascade,
  name text not null check (char_length(trim(name)) > 0),
  short_code text not null check (char_length(trim(short_code)) > 0),
  subject_type public.subject_type not null default 'theory',
  -- Optional link between a theory subject and its matching lab for visual grouping only.
  paired_subject_id uuid references public.subjects (id) on delete set null,
  color_hex text not null default '#1a73e8'
    check (color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  -- NULL inherits the semester's `min_attendance_pct`.
  min_attendance_pct smallint
    check (min_attendance_pct is null or min_attendance_pct between 1 and 100),
  -- Session-based attendance by default (1 entry per class, even for 2-3 hr labs).
  default_weight smallint not null default 1
    check (default_weight >= 1),
  default_room text,
  teacher_name text,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subjects_no_self_pair check (paired_subject_id is null or paired_subject_id <> id)
);

-- 3.4 Weekly timetable blueprint (`effective_from` / `effective_until` protect past records)
create table if not exists public.timetable_slots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  semester_id uuid not null references public.semesters (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  day_of_week smallint not null check (day_of_week between 1 and 7), -- ISO: 1=Mon .. 7=Sun
  start_time time not null,
  end_time time not null,
  room text,
  weight smallint not null default 1 check (weight >= 1),
  effective_from date not null,
  effective_until date,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint timetable_slots_valid_time check (end_time > start_time),
  constraint timetable_slots_valid_effective_dates check (
    effective_until is null or effective_until >= effective_from
  )
);

-- 3.5 Entire-day cancellations / holidays
create table if not exists public.day_cancellations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  semester_id uuid not null references public.semesters (id) on delete cascade,
  cancel_date date not null,
  reason text not null default 'Cancelled',
  created_at timestamptz not null default now(),
  constraint uq_day_cancellations_semester_date unique (semester_id, cancel_date)
);

-- 3.6 Actual class occurrences (Single Source of Truth for attendance math)
create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  semester_id uuid not null references public.semesters (id) on delete cascade,
  subject_id uuid not null references public.subjects (id) on delete cascade,
  timetable_slot_id uuid references public.timetable_slots (id) on delete set null,
  origin_type public.session_origin_type not null default 'regular',
  -- Original date the weekly rule generated this row (used for deduplication).
  original_date date,
  session_date date not null,
  start_time time not null,
  end_time time not null,
  room text,
  weight smallint not null default 1 check (weight >= 1),
  status public.session_status not null default 'pending',
  cancelled_reason text,
  -- Set ONLY when cancelled by a full-day holiday, so undoing that holiday
  -- does not accidentally restore classes cancelled individually earlier.
  day_cancellation_id uuid references public.day_cancellations (id) on delete set null,
  -- Links a moved replacement session back to the old `rescheduled` row.
  rescheduled_from_id uuid references public.class_sessions (id) on delete set null,
  notes text,
  marked_at timestamptz,
  reminder_sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint class_sessions_valid_time check (end_time > start_time),
  constraint class_sessions_no_self_reschedule check (
    rescheduled_from_id is null or rescheduled_from_id <> id
  )
);

-- Prevents duplicate class generation across refreshes and multiple devices.
create unique index if not exists uq_class_sessions_slot_original_date
  on public.class_sessions (timetable_slot_id, original_date)
  where timetable_slot_id is not null and original_date is not null;

-- Guarantees a rescheduled class can only spawn ONE replacement session.
create unique index if not exists uq_class_sessions_rescheduled_from
  on public.class_sessions (rescheduled_from_id)
  where rescheduled_from_id is not null;

-- 3.7 Attendance modification history (automatically populated via trigger)
create table if not exists public.attendance_audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  session_id uuid not null references public.class_sessions (id) on delete cascade,
  previous_status public.session_status not null,
  new_status public.session_status not null,
  changed_at timestamptz not null default now()
);

-- Automatically records every status change on `class_sessions`.
create or replace function public.log_class_session_status_change()
returns trigger
language plpgsql
as $$
begin
  if old.status is distinct from new.status then
    insert into public.attendance_audit_logs (
      user_id,
      session_id,
      previous_status,
      new_status,
      changed_at
    )
    values (
      new.user_id,
      new.id,
      old.status,
      new.status,
      now()
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_log_class_session_status on public.class_sessions;
create trigger trg_log_class_session_status
  after update of status on public.class_sessions
  for each row execute function public.log_class_session_status_change();

-- 3.8 Timetable uploads & AI extraction staging (used in Phase 6)
create table if not exists public.timetable_imports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  semester_id uuid not null references public.semesters (id) on delete cascade,
  file_path text not null,
  file_type text not null,
  status public.import_status not null default 'processing',
  raw_ai_json jsonb,
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3.9 Browser push notification subscriptions (used in Phase 7)
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device_label text,
  created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- 4. UPDATED_AT TRIGGERS
-- ---------------------------------------------------------------------------

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_semesters_updated_at on public.semesters;
create trigger trg_semesters_updated_at
  before update on public.semesters
  for each row execute function public.set_updated_at();

drop trigger if exists trg_subjects_updated_at on public.subjects;
create trigger trg_subjects_updated_at
  before update on public.subjects
  for each row execute function public.set_updated_at();

drop trigger if exists trg_timetable_slots_updated_at on public.timetable_slots;
create trigger trg_timetable_slots_updated_at
  before update on public.timetable_slots
  for each row execute function public.set_updated_at();

drop trigger if exists trg_class_sessions_updated_at on public.class_sessions;
create trigger trg_class_sessions_updated_at
  before update on public.class_sessions
  for each row execute function public.set_updated_at();

drop trigger if exists trg_timetable_imports_updated_at on public.timetable_imports;
create trigger trg_timetable_imports_updated_at
  before update on public.timetable_imports
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 5. PERFORMANCE INDEXES
-- ---------------------------------------------------------------------------

create index if not exists idx_semesters_user on public.semesters (user_id);
create index if not exists idx_subjects_semester on public.subjects (semester_id);
create index if not exists idx_timetable_slots_semester_day
  on public.timetable_slots (semester_id, day_of_week)
  where is_active = true;
create index if not exists idx_class_sessions_semester_date
  on public.class_sessions (semester_id, session_date);
create index if not exists idx_class_sessions_semester_pending
  on public.class_sessions (semester_id, session_date, start_time)
  where status = 'pending';
create index if not exists idx_class_sessions_subject_status
  on public.class_sessions (subject_id, status);
create index if not exists idx_audit_logs_session_changed
  on public.attendance_audit_logs (session_id, changed_at desc);

-- ---------------------------------------------------------------------------
-- 6. ROW LEVEL SECURITY (RLS)
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.semesters enable row level security;
alter table public.subjects enable row level security;
alter table public.timetable_slots enable row level security;
alter table public.day_cancellations enable row level security;
alter table public.class_sessions enable row level security;
alter table public.attendance_audit_logs enable row level security;
alter table public.timetable_imports enable row level security;
alter table public.push_subscriptions enable row level security;

-- Profiles (matched by `id = auth.uid()`)
drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own" on public.profiles
  for select using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Semesters
drop policy if exists "semesters_all_own" on public.semesters;
create policy "semesters_all_own" on public.semesters
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Subjects
drop policy if exists "subjects_all_own" on public.subjects;
create policy "subjects_all_own" on public.subjects
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Timetable slots
drop policy if exists "timetable_slots_all_own" on public.timetable_slots;
create policy "timetable_slots_all_own" on public.timetable_slots
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Day cancellations
drop policy if exists "day_cancellations_all_own" on public.day_cancellations;
create policy "day_cancellations_all_own" on public.day_cancellations
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Class sessions
drop policy if exists "class_sessions_all_own" on public.class_sessions;
create policy "class_sessions_all_own" on public.class_sessions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Attendance audit logs (read-only history for clients; written via trigger)
drop policy if exists "audit_logs_select_own" on public.attendance_audit_logs;
create policy "audit_logs_select_own" on public.attendance_audit_logs
  for select using (auth.uid() = user_id);

drop policy if exists "audit_logs_insert_own" on public.attendance_audit_logs;
create policy "audit_logs_insert_own" on public.attendance_audit_logs
  for insert with check (auth.uid() = user_id);

-- Timetable imports
drop policy if exists "timetable_imports_all_own" on public.timetable_imports;
create policy "timetable_imports_all_own" on public.timetable_imports
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Push subscriptions
drop policy if exists "push_subscriptions_all_own" on public.push_subscriptions;
create policy "push_subscriptions_all_own" on public.push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ---------------------------------------------------------------------------
-- 7. IDEMPOTENT CLASS GENERATION RPC (Used in Phase 2+)
-- ---------------------------------------------------------------------------

-- Generates missing `class_sessions` for a semester within [p_start_date, p_end_date].
-- Safe to call repeatedly from multiple tabs or devices: duplicates are impossible.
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
      status,
      cancelled_reason,
      day_cancellation_id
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
      case
        when dc.id is not null then 'cancelled'::public.session_status
        else 'pending'::public.session_status
      end,
      dc.reason,
      dc.id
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
    on conflict (timetable_slot_id, original_date)
      where timetable_slot_id is not null and original_date is not null
    do nothing
    returning 1
  )
  select count(*)::integer into v_inserted_count from inserted;

  return v_inserted_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. SUBJECT ATTENDANCE SUMMARY VIEW (Separates sessions from attendance units)
-- ---------------------------------------------------------------------------

create or replace view public.subject_attendance_summary
with (security_invoker = true) as
select
  subj.id as subject_id,
  subj.user_id,
  subj.semester_id,
  subj.name as subject_name,
  subj.short_code,
  subj.subject_type,
  subj.color_hex,
  coalesce(subj.min_attendance_pct, sem.min_attendance_pct) as effective_target_pct,
  subj.is_archived,
  -- Session counts (number of class entries)
  count(cs.id) filter (where cs.status = 'present')::integer as present_sessions,
  count(cs.id) filter (where cs.status = 'absent')::integer as absent_sessions,
  count(cs.id) filter (where cs.status in ('present', 'absent'))::integer as conducted_sessions,
  count(cs.id) filter (where cs.status = 'cancelled')::integer as cancelled_sessions,
  count(cs.id) filter (where cs.status = 'pending')::integer as pending_sessions,
  count(cs.id) filter (where cs.status = 'rescheduled')::integer as rescheduled_sessions,
  -- Attendance unit totals (sum of session weights)
  coalesce(sum(cs.weight) filter (where cs.status = 'present'), 0)::integer as present_units,
  coalesce(sum(cs.weight) filter (where cs.status = 'absent'), 0)::integer as absent_units,
  coalesce(sum(cs.weight) filter (where cs.status in ('present', 'absent')), 0)::integer as conducted_units,
  coalesce(sum(cs.weight) filter (where cs.status = 'pending'), 0)::integer as pending_units,
  -- Exact percentage (NULL when no classes have been conducted yet)
  case
    when coalesce(sum(cs.weight) filter (where cs.status in ('present', 'absent')), 0) = 0 then null
    else round(
      (
        coalesce(sum(cs.weight) filter (where cs.status = 'present'), 0)::numeric
        / sum(cs.weight) filter (where cs.status in ('present', 'absent'))::numeric
      ) * 100,
      2
    )
  end as attendance_pct
from public.subjects subj
join public.semesters sem on sem.id = subj.semester_id
left join public.class_sessions cs on cs.subject_id = subj.id
group by
  subj.id,
  subj.user_id,
  subj.semester_id,
  subj.name,
  subj.short_code,
  subj.subject_type,
  subj.color_hex,
  subj.min_attendance_pct,
  sem.min_attendance_pct,
  subj.is_archived;
