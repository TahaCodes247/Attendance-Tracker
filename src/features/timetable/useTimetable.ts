import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthContext'
import { usePendingCount } from '@/features/calendar/PendingCountContext'
import {
  addDaysIso,
  buildCloseSlotPayload,
  getTodayIsoDate,
  normalizeTimeForDb,
  resolveSlotEffectiveDates,
} from '@/lib/dates'
import { ensureSessionsForSemester } from '@/lib/attendance/sessionGenerator'
import type { Semester, TimetableSlot, TimetableSlotInput } from '@/types/domain'

export interface SlotMutationResult {
  error: string | null
  protectedHistory?: boolean
  generatedCount?: number
  message?: string
}

export function useTimetable(activeSemester: Semester | null) {
  const { user } = useAuth()
  const { notifyScheduleChanged } = usePendingCount()
  const [slots, setSlots] = useState<TimetableSlot[]>([])
  const [markedCountBySlot, setMarkedCountBySlot] = useState<Map<string, number>>(new Map())
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  const semesterId = activeSemester?.id ?? null

  const refreshTimetable = useCallback(async () => {
    if (!supabase || !user || !semesterId) {
      setSlots([])
      setMarkedCountBySlot(new Map())
      setError(null)
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError(null)

    const today = getTodayIsoDate()

    const [slotsResult, markedResult] = await Promise.all([
      supabase
        .from('timetable_slots')
        .select('*')
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .eq('is_active', true)
        .or(`effective_until.is.null,effective_until.gte.${today}`)
        .order('day_of_week', { ascending: true })
        .order('start_time', { ascending: true }),
      supabase
        .from('class_sessions')
        .select('timetable_slot_id')
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .in('status', ['present', 'absent'])
        .not('timetable_slot_id', 'is', null),
    ])

    if (slotsResult.error) {
      setError(slotsResult.error.message)
      setIsLoading(false)
      return
    }

    const counts = new Map<string, number>()
    if (!markedResult.error && markedResult.data) {
      for (const row of markedResult.data) {
        if (!row.timetable_slot_id) continue
        counts.set(row.timetable_slot_id, (counts.get(row.timetable_slot_id) ?? 0) + 1)
      }
    }

    setSlots(slotsResult.data ?? [])
    setMarkedCountBySlot(counts)
    setIsLoading(false)
  }, [semesterId, user])

  useEffect(() => {
    setSlots([])
    setMarkedCountBySlot(new Map())
    void refreshTimetable()
  }, [refreshTimetable])

  const createSlot = useCallback(
    async (input: TimetableSlotInput): Promise<SlotMutationResult> => {
      if (!supabase || !user || !activeSemester) {
        return { error: 'Please select an active semester first.' }
      }

      const { effective_from: safeFrom, effective_until: safeUntil } =
        resolveSlotEffectiveDates(
          activeSemester.start_date,
          activeSemester.end_date,
          input.effective_from,
        )

      const { error: insertError } = await supabase.from('timetable_slots').insert({
        user_id: user.id,
        semester_id: activeSemester.id,
        subject_id: input.subject_id,
        day_of_week: input.day_of_week,
        start_time: normalizeTimeForDb(input.start_time),
        end_time: normalizeTimeForDb(input.end_time),
        room: input.room?.trim() || null,
        weight: input.weight,
        effective_from: safeFrom,
        effective_until: safeUntil,
        is_active: true,
      })

      if (insertError) {
        return { error: insertError.message }
      }

      const gen = await ensureSessionsForSemester(activeSemester)
      await refreshTimetable()
      notifyScheduleChanged()

      if (gen.error) {
        return {
          error: null,
          generatedCount: 0,
          message: `Slot saved, but session generation reported: ${gen.error}`,
        }
      }

      return {
        error: null,
        generatedCount: gen.insertedCount,
        message:
          gen.insertedCount > 0
            ? `Slot added and ${gen.insertedCount} class occurrence${gen.insertedCount === 1 ? '' : 's'} generated.`
            : 'Slot added. Schedule is up to date.',
      }
    },
    [activeSemester, refreshTimetable, user],
  )

  const updateSlot = useCallback(
    async (slot: TimetableSlot, input: TimetableSlotInput): Promise<SlotMutationResult> => {
      if (!supabase || !user || !activeSemester) {
        return { error: 'Please select an active semester first.' }
      }

      const today = getTodayIsoDate()
      const yesterday = addDaysIso(today, -1)

      // Check live in DB (not just local cache) whether this slot has marked attendance history.
      const { count, error: countError } = await supabase
        .from('class_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('timetable_slot_id', slot.id)
        .in('status', ['present', 'absent'])

      if (countError) {
        return { error: countError.message }
      }

      const hasMarkedHistory = (count ?? 0) > 0

      if (hasMarkedHistory) {
        // Mid-semester protection:
        // 1. Close out the old slot cleanly without violating `effective_until >= effective_from`.
        const closePayload = buildCloseSlotPayload(slot.effective_from, yesterday)

        const { error: closeError } = await supabase
          .from('timetable_slots')
          .update(closePayload)
          .eq('id', slot.id)
          .eq('user_id', user.id)

        if (closeError) {
          return { error: closeError.message }
        }

        // 2. Remove ONLY future unmarked `pending` sessions tied to the old slot.
        const { error: cleanupError } = await supabase
          .from('class_sessions')
          .delete()
          .eq('user_id', user.id)
          .eq('timetable_slot_id', slot.id)
          .eq('status', 'pending')
          .gte('session_date', today)

        if (cleanupError) {
          return { error: cleanupError.message }
        }

        // 3. Insert the replacement slot with constraint-safe effective dates.
        const preferredStart = input.effective_from >= today ? input.effective_from : today
        const { effective_from: effectiveFrom, effective_until: effectiveUntil } =
          resolveSlotEffectiveDates(
            activeSemester.start_date,
            activeSemester.end_date,
            preferredStart,
          )

        const { error: insertError } = await supabase.from('timetable_slots').insert({
          user_id: user.id,
          semester_id: activeSemester.id,
          subject_id: input.subject_id,
          day_of_week: input.day_of_week,
          start_time: normalizeTimeForDb(input.start_time),
          end_time: normalizeTimeForDb(input.end_time),
          room: input.room?.trim() || null,
          weight: input.weight,
          effective_from: effectiveFrom,
          effective_until: effectiveUntil,
          is_active: true,
        })

        if (insertError) {
          return { error: insertError.message }
        }

        const gen = await ensureSessionsForSemester(activeSemester)
        await refreshTimetable()
        notifyScheduleChanged()

        return {
          error: null,
          protectedHistory: true,
          generatedCount: gen.insertedCount,
          message: `Past marked attendance preserved. Updated rule starts ${effectiveFrom} (${gen.insertedCount} upcoming session${gen.insertedCount === 1 ? '' : 's'} generated).`,
        }
      }

      // No marked history yet — safe to update in place and rebuild unmarked pending sessions.
      const { effective_from: updatedFrom, effective_until: updatedUntil } =
        resolveSlotEffectiveDates(
          activeSemester.start_date,
          activeSemester.end_date,
          input.effective_from,
        )

      const { error: updateError } = await supabase
        .from('timetable_slots')
        .update({
          subject_id: input.subject_id,
          day_of_week: input.day_of_week,
          start_time: normalizeTimeForDb(input.start_time),
          end_time: normalizeTimeForDb(input.end_time),
          room: input.room?.trim() || null,
          weight: input.weight,
          effective_from: updatedFrom,
          effective_until: updatedUntil,
        })
        .eq('id', slot.id)
        .eq('user_id', user.id)

      if (updateError) {
        return { error: updateError.message }
      }

      const { error: cleanupError } = await supabase
        .from('class_sessions')
        .delete()
        .eq('user_id', user.id)
        .eq('timetable_slot_id', slot.id)
        .eq('status', 'pending')

      if (cleanupError) {
        return { error: cleanupError.message }
      }

      const gen = await ensureSessionsForSemester(activeSemester)
      await refreshTimetable()
      notifyScheduleChanged()

      return {
        error: null,
        protectedHistory: false,
        generatedCount: gen.insertedCount,
        message: `Slot updated (${gen.insertedCount} class occurrence${gen.insertedCount === 1 ? '' : 's'} synced).`,
      }
    },
    [activeSemester, refreshTimetable, user],
  )

  const removeSlot = useCallback(
    async (slot: TimetableSlot): Promise<SlotMutationResult> => {
      if (!supabase || !user || !activeSemester) {
        return { error: 'Please select an active semester first.' }
      }

      const today = getTodayIsoDate()
      const yesterday = addDaysIso(today, -1)

      const { count, error: countError } = await supabase
        .from('class_sessions')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('timetable_slot_id', slot.id)
        .in('status', ['present', 'absent'])

      if (countError) {
        return { error: countError.message }
      }

      const hasMarkedHistory = (count ?? 0) > 0

      if (hasMarkedHistory) {
        // Retire the slot cleanly without violating `effective_until >= effective_from`.
        const closePayload = buildCloseSlotPayload(slot.effective_from, yesterday)

        const { error: closeError } = await supabase
          .from('timetable_slots')
          .update(closePayload)
          .eq('id', slot.id)
          .eq('user_id', user.id)

        if (closeError) {
          return { error: closeError.message }
        }

        const { error: cleanupError } = await supabase
          .from('class_sessions')
          .delete()
          .eq('user_id', user.id)
          .eq('timetable_slot_id', slot.id)
          .eq('status', 'pending')
          .gte('session_date', today)

        if (cleanupError) {
          return { error: cleanupError.message }
        }

        await refreshTimetable()
        notifyScheduleChanged()
        return {
          error: null,
          protectedHistory: true,
          message: 'Slot retired starting today. Future unmarked classes were removed; past attendance history is preserved.',
        }
      }

      // Safe to remove unmarked pending sessions and delete the slot row.
      const { error: cleanupError } = await supabase
        .from('class_sessions')
        .delete()
        .eq('user_id', user.id)
        .eq('timetable_slot_id', slot.id)
        .eq('status', 'pending')

      if (cleanupError) {
        return { error: cleanupError.message }
      }

      const { error: deleteError } = await supabase
        .from('timetable_slots')
        .delete()
        .eq('id', slot.id)
        .eq('user_id', user.id)

      if (deleteError) {
        return { error: deleteError.message }
      }

      await refreshTimetable()
      notifyScheduleChanged()
      return {
        error: null,
        protectedHistory: false,
        message: 'Timetable slot deleted.',
      }
    },
    [activeSemester, refreshTimetable, user],
  )

  const syncAllSessions = useCallback(async (): Promise<SlotMutationResult> => {
    if (!activeSemester) {
      return { error: 'Please select an active semester first.' }
    }
    const gen = await ensureSessionsForSemester(activeSemester)
    if (gen.error) {
      return { error: gen.error }
    }
    notifyScheduleChanged()
    return {
      error: null,
      generatedCount: gen.insertedCount,
      message:
        gen.insertedCount > 0
          ? `Synced ${gen.insertedCount} new class occurrence${gen.insertedCount === 1 ? '' : 's'}.`
          : 'All scheduled classes are already up to date (0 duplicates created).',
    }
  }, [activeSemester])

  return {
    slots,
    markedCountBySlot,
    isLoading,
    error,
    refreshTimetable,
    createSlot,
    updateSlot,
    removeSlot,
    syncAllSessions,
  }
}
