import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  Ban,
  CalendarArrowUp,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  Loader2,
  MapPin,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthContext'
import { useSemesters } from '@/features/semesters/SemesterContext'
import { SemesterEmptyState } from '@/features/semesters/SemesterEmptyState'
import { usePendingCount } from '@/features/calendar/PendingCountContext'
import { RescheduleDialog } from '@/features/calendar/RescheduleDialog'
import {
  cancelSingleSession,
  markSessionsPresentBatch,
  rescheduleSession,
  restoreSessionsToPendingBatch,
  type RescheduleTargetInput,
} from '@/features/calendar/sessionMutations'
import { ensureSessionsForRange } from '@/lib/attendance/sessionGenerator'
import { calculateRemainingPendingWeight } from '@/lib/attendance/calculator'
import { addDaysIso, formatDateShort, formatTime12h, getTodayIsoDate } from '@/lib/dates'
import type { CalendarSession } from '@/features/calendar/calendarUtils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

interface RawJoinedSessionRow extends Omit<CalendarSession, 'subject'> {
  subject: CalendarSession['subject'] | null
}

interface PendingGroup {
  label: string
  sessions: CalendarSession[]
}

export function PendingPage() {
  const { user } = useAuth()
  const { activeSemester, isLoading: loadingSemesters } = useSemesters()
  const { refreshPendingCount, notifyScheduleChanged } = usePendingCount()

  const todayIso = getTodayIsoDate()
  const yesterdayIso = addDaysIso(todayIso, -1)

  const [sessions, setSessions] = useState<CalendarSession[]>([])
  const [isTodayHoliday, setIsTodayHoliday] = useState(false)
  const [markingAllToday, setMarkingAllToday] = useState(false)
  const [undoTodayIds, setUndoTodayIds] = useState<string[] | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [cancelReason, setCancelReason] = useState('')
  const [rescheduleTarget, setRescheduleTarget] = useState<CalendarSession | null>(null)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const semesterId = activeSemester?.id ?? null

  const loadPending = useCallback(async () => {
    if (!supabase || !user || !activeSemester || !semesterId) {
      setSessions([])
      setError(null)
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError(null)

    // Ensure past scheduled sessions exist up through today even for unvisited weeks.
    await ensureSessionsForRange(activeSemester, activeSemester.start_date, todayIso)

    const [{ data, error: fetchError }, holidayCheck] = await Promise.all([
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
        .eq('status', 'pending')
        .lte('session_date', todayIso)
        .order('session_date', { ascending: false })
        .order('start_time', { ascending: true }),
      supabase
        .from('day_cancellations')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .eq('cancel_date', todayIso),
    ])

    if (fetchError) {
      setError(fetchError.message)
      setIsLoading(false)
      return
    }

    const joined = ((data ?? []) as unknown as RawJoinedSessionRow[]).filter(
      (row): row is CalendarSession => row.subject !== null,
    )

    setIsTodayHoliday((holidayCheck.count ?? 0) > 0)
    setSessions(joined)
    setIsLoading(false)
    void refreshPendingCount()
  }, [activeSemester, refreshPendingCount, semesterId, todayIso, user])

  useEffect(() => {
    setSessions([])
    void loadPending()
  }, [loadPending])

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current)
      }
    }
  }, [])

  async function handleMarkAllPresentToday(todaySessions: CalendarSession[]) {
    if (!user || todaySessions.length === 0) return
    const ids = todaySessions.map((s) => s.id)
    setMarkingAllToday(true)
    setFeedback(null)

    const result = await markSessionsPresentBatch(user.id, ids)
    setMarkingAllToday(false)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    const idSet = new Set(ids)
    setSessions((prev) => prev.filter((item) => !idSet.has(item.id)))
    notifyScheduleChanged()
    setUndoTodayIds(ids)
    setFeedback({
      kind: 'success',
      text: `Marked ${ids.length} class${ids.length === 1 ? '' : 'es'} present today.`,
    })

    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current)
    }
    undoTimerRef.current = window.setTimeout(() => {
      setUndoTodayIds(null)
    }, 5000)
  }

  async function handleUndoMarkAllToday() {
    if (!user || !undoTodayIds || undoTodayIds.length === 0) return
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    const ids = undoTodayIds
    setUndoTodayIds(null)
    setMarkingAllToday(true)
    const result = await restoreSessionsToPendingBatch(user.id, ids)
    setMarkingAllToday(false)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    await loadPending()
    notifyScheduleChanged()
    if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
  }

  const summary = useMemo(() => calculateRemainingPendingWeight(sessions), [sessions])

  const groups = useMemo<PendingGroup[]>(() => {
    const todayList: CalendarSession[] = []
    const yesterdayList: CalendarSession[] = []
    const earlierList: CalendarSession[] = []

    for (const s of sessions) {
      if (s.session_date === todayIso) todayList.push(s)
      else if (s.session_date === yesterdayIso) yesterdayList.push(s)
      else earlierList.push(s)
    }

    const result: PendingGroup[] = []
    if (todayList.length > 0) result.push({ label: 'Today', sessions: todayList })
    if (yesterdayList.length > 0) result.push({ label: 'Yesterday', sessions: yesterdayList })
    if (earlierList.length > 0) result.push({ label: 'Earlier', sessions: earlierList })
    return result
  }, [sessions, todayIso, yesterdayIso])

  async function handleQuickMark(session: CalendarSession, nextStatus: 'present' | 'absent') {
    if (!supabase || !user) return
    setBusyId(session.id)
    setFeedback(null)

    const { error: updateError } = await supabase
      .from('class_sessions')
      .update({
        status: nextStatus,
        marked_at: new Date().toISOString(),
      })
      .eq('id', session.id)
      .eq('user_id', user.id)

    setBusyId(null)

    if (updateError) {
      setFeedback({ kind: 'error', text: updateError.message })
      return
    }

    setSessions((prev) => prev.filter((item) => item.id !== session.id))
    void refreshPendingCount()
  }

  async function handleConfirmCancel(session: CalendarSession) {
    if (!user) return
    setBusyId(session.id)
    setFeedback(null)
    const result = await cancelSingleSession(user.id, session.id, cancelReason)
    setBusyId(null)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    setCancellingId(null)
    setCancelReason('')
    setSessions((prev) => prev.filter((item) => item.id !== session.id))
    void refreshPendingCount()
    setFeedback({ kind: 'success', text: `${session.subject.short_code} cancelled.` })
  }

  async function handleConfirmReschedule(
    session: CalendarSession,
    target: RescheduleTargetInput,
  ) {
    if (!user) return { error: 'Not signed in.' }
    setFeedback(null)
    const result = await rescheduleSession(user.id, session, target)
    if (result.error) return { error: result.error }

    await loadPending()
    if (result.message) setFeedback({ kind: 'success', text: result.message })
    return { error: null }
  }

  if (loadingSemesters) {
    return (
      <div className="flex min-h-[240px] items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading semester...
      </div>
    )
  }

  if (!activeSemester) {
    return <SemesterEmptyState />
  }

  return (
    <div className="space-y-5">
      {/* Header Summary */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            Pending attendance
          </h2>
          <p className="text-xs text-muted-foreground">
            {activeSemester.name} ·{' '}
            <span className="font-medium tabular-nums text-foreground">
              {summary.pendingSessions} session{summary.pendingSessions === 1 ? '' : 's'}
            </span>{' '}
            ({summary.pendingUnits} attendance {summary.pendingUnits === 1 ? 'unit' : 'units'})
            waiting. Pending classes are never auto-marked absent.
          </p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadPending()}
          disabled={isLoading}
        >
          <RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />
          Refresh
        </Button>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={cn(
            'flex items-start justify-between gap-2 rounded-md border px-3 py-2 text-xs',
            feedback.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800',
          )}
        >
          <div className="flex items-start gap-2">
            {feedback.kind === 'error' ? (
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {undoTodayIds && undoTodayIds.length > 0 && feedback.kind === 'success' && (
              <button
                type="button"
                onClick={() => void handleUndoMarkAllToday()}
                className="inline-flex items-center gap-1 rounded border border-emerald-300 bg-background/80 px-2 py-0.5 text-[11px] font-semibold text-emerald-800 hover:bg-background dark:border-emerald-700 dark:text-emerald-200 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFeedback(null)
                setUndoTodayIds(null)
              }}
              className="shrink-0 opacity-60 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Queue Body */}
      {isLoading ? (
        <div className="flex min-h-[240px] items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Checking pending classes...
        </div>
      ) : sessions.length === 0 ? (
        <div className="flex min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-12 text-center">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
          </div>
          <h3 className="text-sm font-medium text-foreground">
            All caught up — no pending classes!
          </h3>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
            Every scheduled class up through today has been recorded in{' '}
            <strong>{activeSemester.name}</strong>.
          </p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/">
              <CalendarDays />
              Back to Calendar
            </Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.label} className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {group.label}
                  </h3>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium tabular-nums text-foreground">
                    {group.sessions.length}
                  </span>
                </div>

                {group.label === 'Today' && !isTodayHoliday && group.sessions.length > 0 && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={markingAllToday}
                    onClick={() => void handleMarkAllPresentToday(group.sessions)}
                    className="h-8 bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    {markingAllToday ? (
                      <Loader2 className="animate-spin" />
                    ) : (
                      <CheckCheck className="h-3.5 w-3.5" />
                    )}
                    Mark All Present Today
                  </Button>
                )}
              </div>

              <div className="divide-y divide-border rounded-lg border border-border bg-background">
                {group.sessions.map((session) => {
                  const isBusy = busyId === session.id
                  const isCancelling = cancellingId === session.id
                  const roomLabel = session.room || session.subject.default_room

                  return (
                    <div key={session.id} className="space-y-3 p-4">
                      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                        {/* Left Info */}
                        <div className="flex min-w-0 items-start gap-3">
                          <span
                            className="mt-0.5 h-10 w-1 shrink-0 rounded-full"
                            style={{ backgroundColor: session.subject.color_hex }}
                            aria-hidden="true"
                          />
                          <div className="min-w-0 space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-sm font-medium text-foreground">
                                {session.subject.name}
                              </span>
                              <Badge variant="outline" className="font-mono text-[11px]">
                                {session.subject.short_code}
                              </Badge>
                              <Badge variant="secondary" className="text-[10px]">
                                {session.subject.subject_type === 'practical' ? 'Lab' : 'Theory'}
                              </Badge>
                              {session.origin_type !== 'regular' && (
                                <Badge variant="default" className="capitalize text-[10px]">
                                  {session.origin_type}
                                </Badge>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                              <span className="tabular-nums">
                                {formatDateShort(session.session_date)} ·{' '}
                                {formatTime12h(session.start_time)} –{' '}
                                {formatTime12h(session.end_time)}
                              </span>
                              {roomLabel && (
                                <span className="inline-flex items-center gap-1">
                                  <MapPin className="h-3 w-3" />
                                  {roomLabel}
                                </span>
                              )}
                              {session.weight > 1 && (
                                <span className="font-medium tabular-nums text-foreground/80">
                                  {session.weight} units
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Fast One-Tap Action Buttons */}
                        <div className="flex flex-wrap items-center gap-1.5 pl-4 shrink-0 lg:pl-0">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => void handleQuickMark(session, 'present')}
                            className="h-8 border-emerald-200 text-emerald-700 hover:bg-emerald-50 hover:text-emerald-800 dark:border-emerald-800 dark:text-emerald-400 dark:hover:bg-emerald-950/50 dark:hover:text-emerald-300"
                          >
                            {isBusy ? <Loader2 className="animate-spin" /> : <Check />}
                            Present
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isBusy}
                            onClick={() => void handleQuickMark(session, 'absent')}
                            className="h-8 border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/50 dark:hover:text-red-300"
                          >
                            {isBusy ? <Loader2 className="animate-spin" /> : <X />}
                            Absent
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isBusy}
                            onClick={() => {
                              if (isCancelling) {
                                setCancellingId(null)
                                setCancelReason('')
                              } else {
                                setCancellingId(session.id)
                                setCancelReason('')
                              }
                            }}
                            className="h-8 text-muted-foreground hover:text-foreground"
                          >
                            <Ban className="h-3.5 w-3.5" />
                            Cancel
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isBusy}
                            onClick={() => setRescheduleTarget(session)}
                            className="h-8 text-muted-foreground hover:text-foreground"
                          >
                            <CalendarArrowUp className="h-3.5 w-3.5" />
                            Reschedule
                          </Button>
                        </div>
                      </div>

                      {/* Inline Optional Cancel Reason */}
                      {isCancelling && (
                        <div className="ml-4 flex flex-col gap-2 rounded-md border border-border bg-muted/30 p-2.5 sm:flex-row sm:items-center">
                          <Input
                            placeholder="Reason (optional, e.g. Prof on leave)"
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            disabled={isBusy}
                            className="h-8 bg-background text-xs"
                          />
                          <div className="flex items-center justify-end gap-1.5 shrink-0">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-8 text-xs"
                              disabled={isBusy}
                              onClick={() => {
                                setCancellingId(null)
                                setCancelReason('')
                              }}
                            >
                              Dismiss
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 text-xs"
                              disabled={isBusy}
                              onClick={() => void handleConfirmCancel(session)}
                            >
                              {isBusy && <Loader2 className="animate-spin" />}
                              Confirm cancel
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Reusable Reschedule Dialog */}
      <RescheduleDialog
        session={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onConfirm={handleConfirmReschedule}
      />
    </div>
  )
}
