import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthContext'
import { usePendingCount } from '@/features/calendar/PendingCountContext'
import { ensureSessionsForRange } from '@/lib/attendance/sessionGenerator'
import {
  calculateSubjectStats,
  type AttendanceSessionLike,
  type SubjectAttendanceStats,
} from '@/lib/attendance/calculator'
import { addDaysIso } from '@/lib/dates'
import type { CalendarSession } from '@/features/calendar/calendarUtils'
import type { DayCancellation, Semester, SessionStatus, Subject } from '@/types/domain'

interface LightweightSession extends AttendanceSessionLike {
  id: string
  subject_id: string
}

interface RawJoinedSessionRow extends Omit<CalendarSession, 'subject'> {
  subject: CalendarSession['subject'] | null
}

export function useCalendarData(activeSemester: Semester | null, weekStartIso: string) {
  const { user } = useAuth()
  const { refreshPendingCount, scheduleVersion } = usePendingCount()

  const [weekSessions, setWeekSessions] = useState<CalendarSession[]>([])
  const [dayCancellations, setDayCancellations] = useState<DayCancellation[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [semesterSessions, setSemesterSessions] = useState<LightweightSession[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [isSyncing, setIsSyncing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [savingSessionId, setSavingSessionId] = useState<string | null>(null)

  const weekEndIso = useMemo(() => addDaysIso(weekStartIso, 6), [weekStartIso])
  const semesterId = activeSemester?.id ?? null

  const loadCalendarData = useCallback(async () => {
    if (!supabase || !user || !activeSemester || !semesterId) {
      setWeekSessions([])
      setDayCancellations([])
      setSubjects([])
      setSemesterSessions([])
      setError(null)
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError(null)

    // 1. Automatically ensure classes exist for the visible week (idempotent RPC).
    setIsSyncing(true)
    const syncRes = await ensureSessionsForRange(activeSemester, weekStartIso, weekEndIso)
    setIsSyncing(false)

    // 2. Fetch week sessions (with joined subject metadata), day cancellations,
    //    all semester subjects, and lightweight session statuses for live % math.
    const [weekRes, cancelRes, subjectsRes, allSessionsRes] = await Promise.all([
      supabase
        .from('class_sessions')
        .select(
          `
          *,
          subject:subjects (
            id,
            name,
            short_code,
            subject_type,
            color_hex,
            min_attendance_pct,
            default_room,
            default_weight,
            is_archived
          )
        `,
        )
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .gte('session_date', weekStartIso)
        .lte('session_date', weekEndIso)
        .order('session_date', { ascending: true })
        .order('start_time', { ascending: true }),
      supabase
        .from('day_cancellations')
        .select('*')
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .gte('cancel_date', weekStartIso)
        .lte('cancel_date', weekEndIso),
      supabase
        .from('subjects')
        .select('*')
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .order('subject_type', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('class_sessions')
        .select('id, subject_id, status, weight')
        .eq('user_id', user.id)
        .eq('semester_id', semesterId),
    ])

    const firstError =
      syncRes.error ?? weekRes.error?.message ?? cancelRes.error?.message ?? subjectsRes.error?.message ?? allSessionsRes.error?.message ?? null

    if (firstError) {
      setError(firstError)
    }

    const joined = ((weekRes.data ?? []) as unknown as RawJoinedSessionRow[]).filter(
      (row): row is CalendarSession => row.subject !== null,
    )

    setWeekSessions(joined)
    setDayCancellations(cancelRes.data ?? [])
    setSubjects(subjectsRes.data ?? [])
    setSemesterSessions((allSessionsRes.data ?? []) as LightweightSession[])
    setIsLoading(false)

    void refreshPendingCount()
  }, [activeSemester, refreshPendingCount, semesterId, user, weekEndIso, weekStartIso])

  useEffect(() => {
    void loadCalendarData()
  }, [loadCalendarData, scheduleVersion])

  // Live subject-wise attendance stats computed via our pure integer-math calculator.
  const statsBySubjectId = useMemo(() => {
    const map = new Map<string, SubjectAttendanceStats>()
    if (!activeSemester) return map

    const grouped = new Map<string, LightweightSession[]>()
    for (const s of semesterSessions) {
      const list = grouped.get(s.subject_id)
      if (list) list.push(s)
      else grouped.set(s.subject_id, [s])
    }

    for (const subj of subjects) {
      const target = subj.min_attendance_pct ?? activeSemester.min_attendance_pct
      map.set(subj.id, calculateSubjectStats(grouped.get(subj.id) ?? [], target))
    }

    return map
  }, [activeSemester, semesterSessions, subjects])

  const dayCancellationByDate = useMemo(() => {
    const map = new Map<string, DayCancellation>()
    for (const dc of dayCancellations) {
      map.set(dc.cancel_date, dc)
    }
    return map
  }, [dayCancellations])

  /**
   * Optimistically updates a session's attendance status (`present`, `absent`, or `pending`).
   * The PostgreSQL trigger `trg_log_class_session_status` automatically records the
   * transition (`previous_status`, `new_status`, `changed_at`) into `attendance_audit_logs`.
   */
  const markSessionStatus = useCallback(
    async (
      session: CalendarSession,
      nextStatus: 'present' | 'absent' | 'pending',
    ): Promise<{ error: string | null }> => {
      if (!supabase || !user) {
        return { error: 'Not signed in.' }
      }

      if (session.status === nextStatus) {
        return { error: null }
      }

      const prevWeek = weekSessions
      const prevAll = semesterSessions
      const markedAt = nextStatus === 'pending' ? null : new Date().toISOString()

      // Optimistic local update for instant one-tap feedback.
      setSavingSessionId(session.id)
      setWeekSessions((curr) =>
        curr.map((item) =>
          item.id === session.id ? { ...item, status: nextStatus, marked_at: markedAt } : item,
        ),
      )
      setSemesterSessions((curr) =>
        curr.map((item) =>
          item.id === session.id ? { ...item, status: nextStatus as SessionStatus } : item,
        ),
      )

      const { error: updateError } = await supabase
        .from('class_sessions')
        .update({ status: nextStatus, marked_at: markedAt })
        .eq('id', session.id)
        .eq('user_id', user.id)

      setSavingSessionId(null)

      if (updateError) {
        // Roll back cleanly if the database update fails.
        setWeekSessions(prevWeek)
        setSemesterSessions(prevAll)
        setError(updateError.message)
        return { error: updateError.message }
      }

      void refreshPendingCount()
      return { error: null }
    },
    [refreshPendingCount, semesterSessions, user, weekSessions],
  )

  return {
    weekEndIso,
    weekSessions,
    dayCancellationByDate,
    subjects,
    statsBySubjectId,
    isLoading,
    isSyncing,
    error,
    savingSessionId,
    refresh: loadCalendarData,
    markSessionStatus,
  }
}
