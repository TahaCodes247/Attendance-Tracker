import { supabase } from '@/lib/supabase'
import {
  addDaysIso,
  clampDateRange,
  getIsoDayOfWeek,
  getTodayIsoDate,
} from '@/lib/dates'
import type {
  DayCancellation,
  Semester,
  SessionStatus,
  TimetableSlot,
} from '@/types/domain'

export interface SessionCandidate {
  user_id: string
  semester_id: string
  subject_id: string
  timetable_slot_id: string
  origin_type: 'regular'
  original_date: string
  session_date: string
  start_time: string
  end_time: string
  room: string | null
  weight: number
  status: SessionStatus
  cancelled_reason: string | null
  day_cancellation_id: string | null
}

export interface GenerateSessionsResult {
  insertedCount: number
  error: string | null
}

/** Returns the Monday–Sunday ISO date range containing `referenceIso` (defaults to today). */
export function getWeekDateRange(referenceIso = getTodayIsoDate()): {
  start: string
  end: string
} {
  const isoDay = getIsoDayOfWeek(referenceIso) // 1 = Mon .. 7 = Sun
  const start = addDaysIso(referenceIso, -(isoDay - 1))
  const end = addDaysIso(start, 6)
  return { start, end }
}

/**
 * Pure helper that expands active `timetable_slots` into concrete session candidates
 * for a date range clamped strictly inside `[semesterStart, semesterEnd]`.
 * Respects `day_cancellations` so holiday classes start out `cancelled` with their link.
 */
export function buildSessionCandidates(
  slots: ReadonlyArray<TimetableSlot>,
  dayCancellations: ReadonlyArray<DayCancellation>,
  startDate: string,
  endDate: string,
  semesterStart: string,
  semesterEnd: string,
): SessionCandidate[] {
  const range = clampDateRange(startDate, endDate, semesterStart, semesterEnd)
  if (!range) return []

  const cancellationByDate = new Map<string, DayCancellation>()
  for (const dc of dayCancellations) {
    cancellationByDate.set(dc.cancel_date, dc)
  }

  const activeSlots = slots.filter((slot) => slot.is_active)
  const candidates: SessionCandidate[] = []

  for (let current = range.start; current <= range.end; current = addDaysIso(current, 1)) {
    const weekday = getIsoDayOfWeek(current)
    const dayCancel = cancellationByDate.get(current)

    for (const slot of activeSlots) {
      if (slot.day_of_week !== weekday) continue
      if (current < slot.effective_from) continue
      if (slot.effective_until !== null && current > slot.effective_until) continue
      // Skip generating regular classes on non-teaching dates (holidays / exam weeks / breaks).
      if (dayCancel) continue

      candidates.push({
        user_id: slot.user_id,
        semester_id: slot.semester_id,
        subject_id: slot.subject_id,
        timetable_slot_id: slot.id,
        origin_type: 'regular',
        original_date: current,
        session_date: current,
        start_time: slot.start_time,
        end_time: slot.end_time,
        room: slot.room,
        weight: slot.weight,
        status: 'pending',
        cancelled_reason: null,
        day_cancellation_id: null,
      })
    }
  }

  return candidates
}

/**
 * Idempotently generates missing `class_sessions` rows for a semester within [startDate, endDate]
 * using our PostgreSQL RPC (`INSERT ... ON CONFLICT DO NOTHING`).
 *
 * Safe to invoke repeatedly across refreshes, tabs, and devices:
 * duplicates are mathematically impossible thanks to `uq_class_sessions_slot_original_date`.
 */
export async function ensureSessionsForRange(
  semester: Pick<Semester, 'id' | 'start_date' | 'end_date'>,
  startDate: string,
  endDate: string,
): Promise<GenerateSessionsResult> {
  if (!supabase) {
    return { insertedCount: 0, error: 'Supabase is not configured.' }
  }

  const clamped = clampDateRange(startDate, endDate, semester.start_date, semester.end_date)
  if (!clamped) {
    return { insertedCount: 0, error: null }
  }

  const { data, error } = await supabase.rpc('generate_class_sessions', {
    p_semester_id: semester.id,
    p_start_date: clamped.start,
    p_end_date: clamped.end,
  })

  if (error) {
    return { insertedCount: 0, error: error.message }
  }

  return { insertedCount: typeof data === 'number' ? data : 0, error: null }
}

/** Convenience wrapper generating missing sessions across the entire active semester. */
export async function ensureSessionsForSemester(
  semester: Pick<Semester, 'id' | 'start_date' | 'end_date'>,
): Promise<GenerateSessionsResult> {
  return ensureSessionsForRange(semester, semester.start_date, semester.end_date)
}
