import { supabase } from '@/lib/supabase'
import { ensureSessionsForRange } from '@/lib/attendance/sessionGenerator'
import {
  expandDateRangeClamped,
  type GroupedNonTeachingRange,
} from '@/lib/attendance/nonTeachingDates'
import { formatDateShort } from '@/lib/dates'
import type { Semester } from '@/types/domain'

export interface RangeMutationResult {
  error: string | null
  daysAffected?: number
  message?: string
}

/** Counts already-marked Present/Absent sessions within a date range (for safe confirmation). */
export async function countMarkedSessionsInRange(
  userId: string,
  semesterId: string,
  startDate: string,
  endDate: string,
): Promise<number> {
  if (!supabase) return 0
  const { count, error } = await supabase
    .from('class_sessions')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('semester_id', semesterId)
    .gte('session_date', startDate)
    .lte('session_date', endDate)
    .in('status', ['present', 'absent'])

  if (error) return 0
  return count ?? 0
}

/**
 * Adds a single holiday or multi-day exam/break range (clamped to semester dates):
 * - Upserts rows into `day_cancellations` on `(semester_id, cancel_date)` so existing
 *   holidays never crash.
 * - Cancels existing `pending` sessions (and optionally marked ones) linked via
 *   `day_cancellation_id`, leaving individually cancelled classes untouched.
 */
export async function upsertNonTeachingRange(
  userId: string,
  semester: Pick<Semester, 'id' | 'start_date' | 'end_date'>,
  startDate: string,
  endDate: string,
  reason: string,
  includeMarked: boolean,
): Promise<RangeMutationResult> {
  if (!supabase) return { error: 'Supabase is not configured.' }

  const dates = expandDateRangeClamped(
    startDate,
    endDate,
    semester.start_date,
    semester.end_date,
  )

  if (dates.length === 0) {
    return {
      error: `Selected date(s) fall outside ${formatDateShort(semester.start_date)} – ${formatDateShort(semester.end_date)}.`,
    }
  }

  const cleanReason = reason.trim() || 'Holiday'

  const rowsToUpsert = dates.map((cancel_date) => ({
    user_id: userId,
    semester_id: semester.id,
    cancel_date,
    reason: cleanReason,
  }))

  const { data: upserted, error: upsertError } = await supabase
    .from('day_cancellations')
    .upsert(rowsToUpsert, { onConflict: 'semester_id,cancel_date' })
    .select('id, cancel_date')

  if (upsertError) {
    return { error: upsertError.message }
  }

  const idByDate = new Map<string, string>()
  for (const row of upserted ?? []) {
    idByDate.set(row.cancel_date, row.id)
  }

  const statusesToCancel = includeMarked
    ? (['pending', 'present', 'absent'] as const)
    : (['pending'] as const)
  const markedAt = new Date().toISOString()

  // Link any existing sessions on each date to its exact `day_cancellation_id`.
  const updateResults = await Promise.all(
    dates.map(async (dateIso) => {
      const dcId = idByDate.get(dateIso)
      if (!dcId || !supabase) return null

      const { error } = await supabase
        .from('class_sessions')
        .update({
          status: 'cancelled',
          cancelled_reason: cleanReason,
          day_cancellation_id: dcId,
          marked_at: markedAt,
        })
        .eq('user_id', userId)
        .eq('semester_id', semester.id)
        .eq('session_date', dateIso)
        .in('status', [...statusesToCancel])

      return error ? error.message : null
    }),
  )

  const firstUpdateError = updateResults.find((msg) => msg !== null)
  if (firstUpdateError) {
    return { error: firstUpdateError }
  }

  const label =
    dates.length === 1
      ? formatDateShort(dates[0])
      : `${formatDateShort(dates[0])} – ${formatDateShort(dates[dates.length - 1])}`

  return {
    error: null,
    daysAffected: dates.length,
    message: `Saved non-teaching date${dates.length === 1 ? '' : 's'}: ${label} (${cleanReason}).`,
  }
}

/**
 * Removes a grouped holiday / exam range:
 * - Restores ONLY sessions linked via `day_cancellation_id` back to `pending`.
 * - Deletes the `day_cancellations` rows.
 * - Re-runs the idempotent session generator so any previously skipped teaching
 *   days automatically populate again.
 */
export async function removeNonTeachingGroup(
  userId: string,
  semester: Pick<Semester, 'id' | 'start_date' | 'end_date'>,
  group: GroupedNonTeachingRange,
): Promise<RangeMutationResult> {
  if (!supabase) return { error: 'Supabase is not configured.' }

  const { error: restoreError } = await supabase
    .from('class_sessions')
    .update({
      status: 'pending',
      cancelled_reason: null,
      day_cancellation_id: null,
      marked_at: null,
    })
    .eq('user_id', userId)
    .in('day_cancellation_id', group.ids)
    .eq('status', 'cancelled')

  if (restoreError) {
    return { error: restoreError.message }
  }

  const { error: deleteError } = await supabase
    .from('day_cancellations')
    .delete()
    .eq('user_id', userId)
    .in('id', group.ids)

  if (deleteError) {
    return { error: deleteError.message }
  }

  // Regenerate regular sessions in case those dates were skipped while blocked as holidays.
  await ensureSessionsForRange(semester, group.startDate, group.endDate)

  const label =
    group.dayCount === 1
      ? formatDateShort(group.startDate)
      : `${formatDateShort(group.startDate)} – ${formatDateShort(group.endDate)}`

  return {
    error: null,
    daysAffected: group.dayCount,
    message: `Removed ${label} (${group.reason}). Teaching classes are restored.`,
  }
}
