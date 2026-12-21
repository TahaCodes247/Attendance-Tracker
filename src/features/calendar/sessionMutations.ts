import { supabase } from '@/lib/supabase'
import { ensureSessionsForRange } from '@/lib/attendance/sessionGenerator'
import { formatDateShort, normalizeTimeForDb } from '@/lib/dates'
import type { CalendarSession } from '@/features/calendar/calendarUtils'
import type { Semester } from '@/types/domain'

export interface MutationResult {
  error: string | null
  message?: string
}

export interface RescheduleTargetInput {
  session_date: string
  start_time: string
  end_time: string
  room: string | null
}

export interface ExtraClassInput {
  subject_id: string
  session_date: string
  start_time: string
  end_time: string
  room: string | null
  weight: number
}

/**
 * Cancels a single class occurrence.
 * Sets `day_cancellation_id = null` so undoing a full-day holiday never
 * accidentally restores a class that was cancelled individually.
 * Status change is automatically logged to `attendance_audit_logs` by DB trigger.
 */
export async function cancelSingleSession(
  userId: string,
  sessionId: string,
  reason: string,
): Promise<MutationResult> {
  if (!supabase) return { error: 'Supabase is not configured.' }

  const trimmedReason = reason.trim() || null
  const { error } = await supabase
    .from('class_sessions')
    .update({
      status: 'cancelled',
      cancelled_reason: trimmedReason,
      day_cancellation_id: null,
      marked_at: new Date().toISOString(),
    })
    .eq('id', sessionId)
    .eq('user_id', userId)

  if (error) return { error: error.message }
  return { error: null, message: 'Class cancelled and excluded from attendance calculations.' }
}

/** Restores a cancelled class back to `pending`. */
export async function restoreSingleSession(
  userId: string,
  sessionId: string,
): Promise<MutationResult> {
  if (!supabase) return { error: 'Supabase is not configured.' }

  const { error } = await supabase
    .from('class_sessions')
    .update({
      status: 'pending',
      cancelled_reason: null,
      day_cancellation_id: null,
      marked_at: null,
    })
    .eq('id', sessionId)
    .eq('user_id', userId)

  if (error) return { error: error.message }
  return { error: null, message: 'Class restored to pending.' }
}

/**
 * Cancels an entire day (holiday / college closure).
 * - Creates a `day_cancellations` row.
 * - Links ONLY the sessions turned off by this day cancellation (`day_cancellation_id`)
 *   so restoring the day later never accidentally un-cancels individually cancelled classes.
 * - If `includeMarked` is false, already-marked Present/Absent sessions are preserved.
 */
export async function cancelEntireDay(
  userId: string,
  semester: Pick<Semester, 'id' | 'start_date' | 'end_date'>,
  cancelDate: string,
  reason: string,
  includeMarked: boolean,
): Promise<MutationResult> {
  if (!supabase) return { error: 'Supabase is not configured.' }

  const cleanReason = reason.trim() || 'Holiday / Cancelled'

  // Ensure scheduled sessions for this day exist before creating the day cancellation.
  await ensureSessionsForRange(semester, cancelDate, cancelDate)

  const { data: dayCancel, error: insertError } = await supabase
    .from('day_cancellations')
    .insert({
      user_id: userId,
      semester_id: semester.id,
      cancel_date: cancelDate,
      reason: cleanReason,
    })
    .select('*')
    .single()

  if (insertError) {
    if (insertError.code === '23505') {
      return { error: 'This day is already marked cancelled.' }
    }
    return { error: insertError.message }
  }

  const statusesToCancel = includeMarked
    ? (['pending', 'present', 'absent'] as const)
    : (['pending'] as const)

  const { error: updateError } = await supabase
    .from('class_sessions')
    .update({
      status: 'cancelled',
      cancelled_reason: cleanReason,
      day_cancellation_id: dayCancel.id,
      marked_at: new Date().toISOString(),
    })
    .eq('user_id', userId)
    .eq('semester_id', semester.id)
    .eq('session_date', cancelDate)
    .in('status', [...statusesToCancel])

  if (updateError) {
    // Roll back the day cancellation record if updating sessions failed.
    await supabase.from('day_cancellations').delete().eq('id', dayCancel.id).eq('user_id', userId)
    return { error: updateError.message }
  }

  return {
    error: null,
    message: includeMarked
      ? `${formatDateShort(cancelDate)} cancelled (${cleanReason}). All active classes were marked cancelled.`
      : `${formatDateShort(cancelDate)} cancelled (${cleanReason}). Remaining pending classes were marked cancelled.`,
  }
}

/**
 * Safely undoes an entire-day cancellation.
 * Only sessions whose `day_cancellation_id` matches this holiday are restored to `pending`,
 * leaving individually cancelled classes and holiday extra classes untouched.
 */
export async function restoreEntireDay(
  userId: string,
  dayCancellationId: string,
  cancelDate: string,
): Promise<MutationResult> {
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
    .eq('day_cancellation_id', dayCancellationId)
    .eq('status', 'cancelled')

  if (restoreError) return { error: restoreError.message }

  const { error: deleteError } = await supabase
    .from('day_cancellations')
    .delete()
    .eq('id', dayCancellationId)
    .eq('user_id', userId)

  if (deleteError) return { error: deleteError.message }

  return {
    error: null,
    message: `${formatDateShort(cancelDate)} restored. Classes cancelled by this holiday are pending again.`,
  }
}

/**
 * Reschedules a class using the linked-chain pattern (zero double-counting):
 * - Marks the original session `status = 'rescheduled'` (excluded from attendance math).
 * - Creates a new `pending` session linked via `rescheduled_from_id` (unique in DB).
 * - Supports chained moves (Mon -> Wed -> Fri): only the final active session counts.
 */
export async function rescheduleSession(
  userId: string,
  original: Pick<
    CalendarSession,
    | 'id'
    | 'semester_id'
    | 'subject_id'
    | 'weight'
    | 'room'
    | 'status'
    | 'cancelled_reason'
    | 'marked_at'
  >,
  target: RescheduleTargetInput,
): Promise<MutationResult> {
  if (!supabase) return { error: 'Supabase is not configured.' }

  const movedLabel = `Moved to ${formatDateShort(target.session_date)}`

  const { error: updateOriginalError } = await supabase
    .from('class_sessions')
    .update({
      status: 'rescheduled',
      cancelled_reason: movedLabel,
      day_cancellation_id: null,
      marked_at: new Date().toISOString(),
    })
    .eq('id', original.id)
    .eq('user_id', userId)

  if (updateOriginalError) {
    return { error: updateOriginalError.message }
  }

  const { error: insertReplacementError } = await supabase.from('class_sessions').insert({
    user_id: userId,
    semester_id: original.semester_id,
    subject_id: original.subject_id,
    timetable_slot_id: null,
    origin_type: 'rescheduled',
    original_date: null,
    session_date: target.session_date,
    start_time: normalizeTimeForDb(target.start_time),
    end_time: normalizeTimeForDb(target.end_time),
    room: target.room?.trim() || original.room || null,
    weight: original.weight,
    status: 'pending',
    day_cancellation_id: null,
    rescheduled_from_id: original.id,
  })

  if (insertReplacementError) {
    // Roll back original session cleanly so no orphaned `rescheduled` row remains.
    await supabase
      .from('class_sessions')
      .update({
        status: original.status,
        cancelled_reason: original.cancelled_reason,
        marked_at: original.marked_at,
      })
      .eq('id', original.id)
      .eq('user_id', userId)

    if (insertReplacementError.code === '23505') {
      return { error: 'This class has already been rescheduled.' }
    }
    return { error: insertReplacementError.message }
  }

  return {
    error: null,
    message: `Class rescheduled to ${formatDateShort(target.session_date)}. The original slot is excluded from attendance math.`,
  }
}

/** Creates an extra class on any weekday, weekend, or holiday. */
export async function createExtraClass(
  userId: string,
  semesterId: string,
  input: ExtraClassInput,
): Promise<MutationResult> {
  if (!supabase) return { error: 'Supabase is not configured.' }

  const { error } = await supabase.from('class_sessions').insert({
    user_id: userId,
    semester_id: semesterId,
    subject_id: input.subject_id,
    timetable_slot_id: null,
    origin_type: 'extra',
    original_date: null,
    session_date: input.session_date,
    start_time: normalizeTimeForDb(input.start_time),
    end_time: normalizeTimeForDb(input.end_time),
    room: input.room?.trim() || null,
    weight: input.weight,
    status: 'pending',
    day_cancellation_id: null,
    rescheduled_from_id: null,
  })

  if (error) return { error: error.message }
  return {
    error: null,
    message: `Extra class added on ${formatDateShort(input.session_date)}.`,
  }
}

/**
 * Batch-marks a list of currently `pending` sessions as `present`.
 * Leaves any already-marked `absent`, `cancelled`, or `rescheduled` classes untouched.
 */
export async function markSessionsPresentBatch(
  userId: string,
  sessionIds: string[],
): Promise<MutationResult> {
  if (!supabase) return { error: 'Supabase is not configured.' }
  if (sessionIds.length === 0) return { error: null }

  const { error } = await supabase
    .from('class_sessions')
    .update({
      status: 'present',
      marked_at: new Date().toISOString(),
    })
    .eq('user_id', userId)
    .in('id', sessionIds)
    .eq('status', 'pending')

  if (error) return { error: error.message }
  return {
    error: null,
    message: `Marked ${sessionIds.length} class${sessionIds.length === 1 ? '' : 'es'} present today.`,
  }
}

/** Undoes a batch "Mark All Present Today" by resetting only those exact session IDs back to `pending`. */
export async function restoreSessionsToPendingBatch(
  userId: string,
  sessionIds: string[],
): Promise<MutationResult> {
  if (!supabase) return { error: 'Supabase is not configured.' }
  if (sessionIds.length === 0) return { error: null }

  const { error } = await supabase
    .from('class_sessions')
    .update({
      status: 'pending',
      marked_at: null,
    })
    .eq('user_id', userId)
    .in('id', sessionIds)

  if (error) return { error: error.message }
  return {
    error: null,
    message: `Undid batch mark — ${sessionIds.length} class${sessionIds.length === 1 ? '' : 'es'} reset to pending.`,
  }
}
