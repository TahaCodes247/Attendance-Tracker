import { supabase } from '@/lib/supabase'
import { ensureSessionsForSemester } from '@/lib/attendance/sessionGenerator'
import {
  buildNewSubjectKey,
  computeTimetableDiff,
  type IncomingDiffSlot,
} from '@/lib/attendance/timetableDiff'
import {
  addDaysIso,
  buildCloseSlotPayload,
  getTodayIsoDate,
  normalizeTimeForDb,
  resolveSlotEffectiveDates,
} from '@/lib/dates'
import {
  SUBJECT_COLORS,
  type ReviewedTimetableSlot,
  type Semester,
  type Subject,
  type TimetableSlot,
} from '@/types/domain'

export interface ApplyImportResult {
  error: string | null
  summary?: {
    subjectsCreated: number
    addedSlots: number
    changedSlots: number
    removedSlots: number
    generatedSessions: number
  }
}

export interface NewSubjectPreview {
  key: string
  name: string
  short_code: string
  subject_type: 'theory' | 'practical'
  color_hex: string
}

/** Collects unique new subjects that will be auto-created when applying a reviewed import. */
export function getNewSubjectsPreview(
  reviewedRows: ReadonlyArray<ReviewedTimetableSlot>,
  existingSubjectCount: number,
): NewSubjectPreview[] {
  const seen = new Map<string, NewSubjectPreview>()
  let colorIndex = existingSubjectCount

  for (const row of reviewedRows) {
    if (row.mappedSubjectId !== '__new__') continue
    const key = buildNewSubjectKey(row.short_code, row.subject_type)
    if (seen.has(key)) continue

    seen.set(key, {
      key,
      name: row.subject_name.trim() || row.short_code.trim().toUpperCase(),
      short_code: row.short_code.trim().toUpperCase(),
      subject_type: row.subject_type,
      color_hex: SUBJECT_COLORS[colorIndex % SUBJECT_COLORS.length].hex,
    })
    colorIndex += 1
  }

  return Array.from(seen.values())
}

/** Converts reviewed grid rows into diff-engine inputs using deterministic subject keys. */
export function toIncomingDiffSlots(
  reviewedRows: ReadonlyArray<ReviewedTimetableSlot>,
  subjectById: ReadonlyMap<string, Subject>,
): IncomingDiffSlot[] {
  return reviewedRows.map((row) => {
    const mapped =
      row.mappedSubjectId !== '__new__' ? subjectById.get(row.mappedSubjectId) : undefined
    const subjectKey = mapped
      ? mapped.id
      : buildNewSubjectKey(row.short_code, row.subject_type)
    const subjectLabel = mapped
      ? mapped.short_code
      : row.short_code.trim().toUpperCase() || row.subject_name.trim()

    return {
      localId: row.localId,
      subjectKey,
      subjectLabel,
      day_of_week: row.day_of_week,
      start_time: row.start_time,
      end_time: row.end_time,
      room: row.room?.trim() || null,
      weight: Math.max(1, Math.trunc(row.weight)),
    }
  })
}

/**
 * Safely applies reviewed AI timetable slots to the active semester:
 * 1. Creates any newly requested Theory / Practical subjects.
 * 2. Computes diff against active `timetable_slots`.
 * 3. Closes removed/changed old slots as of yesterday (preserving marked history)
 *    and deletes only future unmarked `pending` sessions tied to those slots.
 * 4. Inserts added/changed replacement slots starting today (or semester start date
 *    if this is the first import or semester hasn't started yet).
 * 5. Runs the idempotent `generate_class_sessions` RPC.
 * 6. Marks the `timetable_imports` record as `applied`.
 */
export async function applyTimetableImport(params: {
  userId: string
  importId: string
  activeSemester: Semester
  existingSlots: TimetableSlot[]
  existingSubjects: Subject[]
  reviewedRows: ReviewedTimetableSlot[]
}): Promise<ApplyImportResult> {
  if (!supabase) return { error: 'Supabase is not configured.' }

  const { userId, importId, activeSemester, existingSlots, existingSubjects, reviewedRows } = params
  const today = getTodayIsoDate()
  const yesterday = addDaysIso(today, -1)

  // If this is the very first timetable (no existing slots), apply from semester.start_date.
  // Otherwise protect past days by applying changes from max(today, semester.start_date).
  const isFirstTimetable = existingSlots.length === 0
  const { effective_from: effectiveFrom, effective_until: effectiveUntil } =
    resolveSlotEffectiveDates(
      activeSemester.start_date,
      activeSemester.end_date,
      isFirstTimetable ? activeSemester.start_date : today,
    )

  // 1. Create any new subjects first.
  const newSubjectPreviews = getNewSubjectsPreview(reviewedRows, existingSubjects.length)
  const keyToRealSubjectId = new Map<string, string>()

  for (const existing of existingSubjects) {
    keyToRealSubjectId.set(existing.id, existing.id)
  }

  for (const preview of newSubjectPreviews) {
    const { data: created, error: createError } = await supabase
      .from('subjects')
      .insert({
        user_id: userId,
        semester_id: activeSemester.id,
        name: preview.name,
        short_code: preview.short_code,
        subject_type: preview.subject_type,
        color_hex: preview.color_hex,
        min_attendance_pct: null, // Inherit semester default target
        default_weight: 1,
      })
      .select('id')
      .single()

    if (createError || !created) {
      return { error: createError?.message || `Failed to create subject ${preview.short_code}.` }
    }

    keyToRealSubjectId.set(preview.key, created.id)
  }

  // 2. Build diff using real resolved subject IDs (for existing) and deterministic keys (for new).
  const subjectById = new Map(existingSubjects.map((s) => [s.id, s]))
  const subjectLabelById = new Map(existingSubjects.map((s) => [s.id, s.short_code]))
  const incomingDiffSlots = toIncomingDiffSlots(reviewedRows, subjectById)
  const diff = computeTimetableDiff(existingSlots, incomingDiffSlots, subjectLabelById)

  // 3. Retire or delete old slots that are removed or changed (never altering past attendance).
  const oldSlotsToClose: TimetableSlot[] = [
    ...diff.removed.map((item) => item.existing as TimetableSlot),
    ...diff.changed.map((pair) => pair.existing as TimetableSlot),
  ]

  for (const oldSlot of oldSlotsToClose) {
    const { count } = await supabase
      .from('class_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('timetable_slot_id', oldSlot.id)
      .in('status', ['present', 'absent'])

    const hasMarkedHistory = (count ?? 0) > 0

    if (hasMarkedHistory) {
      const closePayload = buildCloseSlotPayload(oldSlot.effective_from, yesterday)

      const { error: closeError } = await supabase
        .from('timetable_slots')
        .update(closePayload)
        .eq('id', oldSlot.id)
        .eq('user_id', userId)

      if (closeError) return { error: closeError.message }

      await supabase
        .from('class_sessions')
        .delete()
        .eq('user_id', userId)
        .eq('timetable_slot_id', oldSlot.id)
        .eq('status', 'pending')
        .gte('session_date', today)
    } else {
      await supabase
        .from('class_sessions')
        .delete()
        .eq('user_id', userId)
        .eq('timetable_slot_id', oldSlot.id)
        .eq('status', 'pending')

      const { error: deleteError } = await supabase
        .from('timetable_slots')
        .delete()
        .eq('id', oldSlot.id)
        .eq('user_id', userId)

      if (deleteError) return { error: deleteError.message }
    }
  }

  // 4. Insert added and changed replacement slots.
  const incomingToInsert = [
    ...diff.added,
    ...diff.changed.map((pair) => pair.incoming),
  ]

  if (incomingToInsert.length > 0) {
    const rowsToInsert = incomingToInsert.map((inc) => {
      const resolvedSubjectId = keyToRealSubjectId.get(inc.subjectKey)
      if (!resolvedSubjectId) {
        throw new Error(`Could not resolve subject for ${inc.subjectLabel}.`)
      }

      return {
        user_id: userId,
        semester_id: activeSemester.id,
        subject_id: resolvedSubjectId,
        day_of_week: inc.day_of_week,
        start_time: normalizeTimeForDb(inc.start_time),
        end_time: normalizeTimeForDb(inc.end_time),
        room: inc.room?.trim() || null,
        weight: inc.weight,
        effective_from: effectiveFrom,
        effective_until: effectiveUntil,
        is_active: true,
      }
    })

    const { error: insertError } = await supabase.from('timetable_slots').insert(rowsToInsert)
    if (insertError) return { error: insertError.message }
  }

  // 5. Idempotently generate class sessions for the semester.
  const gen = await ensureSessionsForSemester(activeSemester)
  if (gen.error) {
    return { error: `Timetable updated, but session generation failed: ${gen.error}` }
  }

  // 6. Mark import record as applied.
  await supabase
    .from('timetable_imports')
    .update({ status: 'applied' })
    .eq('id', importId)
    .eq('user_id', userId)

  return {
    error: null,
    summary: {
      subjectsCreated: newSubjectPreviews.length,
      addedSlots: diff.added.length,
      changedSlots: diff.changed.length,
      removedSlots: diff.removed.length,
      generatedSessions: gen.insertedCount,
    },
  }
}
