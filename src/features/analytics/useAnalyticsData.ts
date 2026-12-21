import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthContext'
import { usePendingCount } from '@/features/calendar/PendingCountContext'
import { ensureSessionsForSemester } from '@/lib/attendance/sessionGenerator'
import {
  calculateRecoveryBySessions,
  calculateSafeBunksBySessions,
  calculateSubjectStats,
  type SessionBunkAllowance,
  type SessionRecoveryPlan,
  type SubjectAttendanceStats,
} from '@/lib/attendance/calculator'
import type {
  AttendanceAuditLog,
  ClassSession,
  Semester,
  Subject,
} from '@/types/domain'

export interface SubjectAnalyticsItem {
  subject: Subject
  stats: SubjectAttendanceStats
  /** Chronological weights of remaining pending sessions up through semester end. */
  upcomingWeights: number[]
  safeBunkAllowance: SessionBunkAllowance
  recoveryPlan: SessionRecoveryPlan
  /** True when at least one session for this subject carries weight > 1. */
  usesWeightedSessions: boolean
}

export interface HydratedAuditLog extends AttendanceAuditLog {
  session: ClassSession
  subject: Subject
}

export function useAnalyticsData(activeSemester: Semester | null) {
  const { user } = useAuth()
  const { scheduleVersion } = usePendingCount()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [sessions, setSessions] = useState<ClassSession[]>([])
  const [holidayDates, setHolidayDates] = useState<Set<string>>(new Set())
  const [auditLogs, setAuditLogs] = useState<AttendanceAuditLog[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const semesterId = activeSemester?.id ?? null

  const refresh = useCallback(async () => {
    if (!supabase || !user || !activeSemester || !semesterId) {
      setSubjects([])
      setSessions([])
      setHolidayDates(new Set())
      setAuditLogs([])
      setError(null)
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError(null)

    // Ensure remaining scheduled sessions up to semester.end_date exist for accurate prediction.
    const syncRes = await ensureSessionsForSemester(activeSemester)

    const [subjectsRes, sessionsRes, holidayRes, auditRes] = await Promise.all([
      supabase
        .from('subjects')
        .select('*')
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .order('is_archived', { ascending: true })
        .order('name', { ascending: true }),
      supabase
        .from('class_sessions')
        .select('*')
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .order('session_date', { ascending: true })
        .order('start_time', { ascending: true }),
      supabase
        .from('day_cancellations')
        .select('cancel_date')
        .eq('user_id', user.id)
        .eq('semester_id', semesterId),
      supabase
        .from('attendance_audit_logs')
        .select('*')
        .eq('user_id', user.id)
        .order('changed_at', { ascending: false })
        .limit(500),
    ])

    const firstError =
      syncRes.error ??
      subjectsRes.error?.message ??
      sessionsRes.error?.message ??
      holidayRes.error?.message ??
      auditRes.error?.message ??
      null

    if (firstError) {
      setError(firstError)
    }

    const cancelledDateSet = new Set<string>(
      (holidayRes.data ?? []).map((row) => row.cancel_date),
    )

    setSubjects(subjectsRes.data ?? [])
    setSessions(sessionsRes.data ?? [])
    setHolidayDates(cancelledDateSet)
    setAuditLogs(auditRes.data ?? [])
    setIsLoading(false)
  }, [activeSemester, semesterId, user])

  useEffect(() => {
    setSubjects([])
    setSessions([])
    setAuditLogs([])
    void refresh()
  }, [refresh, scheduleVersion])

  const analyticsItems = useMemo<SubjectAnalyticsItem[]>(() => {
    if (!activeSemester) return []

    const sessionsBySubject = new Map<string, ClassSession[]>()
    for (const s of sessions) {
      const list = sessionsBySubject.get(s.subject_id)
      if (list) list.push(s)
      else sessionsBySubject.set(s.subject_id, [s])
    }

    return subjects
      .filter((subject) => !subject.is_archived)
      .map((subject) => {
        const subjectSessions = sessionsBySubject.get(subject.id) ?? []
        const targetPct = subject.min_attendance_pct ?? activeSemester.min_attendance_pct
        const stats = calculateSubjectStats(subjectSessions, targetPct)

        const upcomingWeights = subjectSessions
          .filter(
            (s) =>
              s.status === 'pending' &&
              s.session_date <= activeSemester.end_date &&
              !holidayDates.has(s.session_date),
          )
          .map((s) => s.weight)

        const safeBunkAllowance = calculateSafeBunksBySessions(
          stats.presentUnits,
          stats.conductedUnits,
          targetPct,
          upcomingWeights,
        )

        const recoveryPlan = calculateRecoveryBySessions(
          stats.presentUnits,
          stats.conductedUnits,
          targetPct,
          upcomingWeights,
        )

        const usesWeightedSessions =
          subject.default_weight > 1 || subjectSessions.some((s) => s.weight > 1)

        return {
          subject,
          stats,
          upcomingWeights,
          safeBunkAllowance,
          recoveryPlan,
          usesWeightedSessions,
        }
      })
  }, [activeSemester, holidayDates, sessions, subjects])

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>()
    for (const s of subjects) map.set(s.id, s)
    return map
  }, [subjects])

  // Strictly scoped to sessions belonging to the active semester.
  const hydratedAuditLogs = useMemo<HydratedAuditLog[]>(() => {
    const sessionById = new Map<string, ClassSession>()
    for (const s of sessions) sessionById.set(s.id, s)

    const result: HydratedAuditLog[] = []
    for (const log of auditLogs) {
      const session = sessionById.get(log.session_id)
      if (!session) continue
      const subject = subjectById.get(session.subject_id)
      if (!subject) continue
      result.push({ ...log, session, subject })
    }
    return result
  }, [auditLogs, sessions, subjectById])

  const recordedSessions = useMemo(
    () =>
      sessions
        .filter((s) => s.status !== 'pending')
        .slice()
        .sort((a, b) =>
          b.session_date.localeCompare(a.session_date) || b.start_time.localeCompare(a.start_time),
        ),
    [sessions],
  )

  return {
    subjects,
    subjectById,
    analyticsItems,
    recordedSessions,
    hydratedAuditLogs,
    isLoading,
    error,
    refresh,
  }
}
