import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  BookOpen,
  CalendarOff,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Table2,
} from 'lucide-react'
import { useAuth } from '@/features/auth/AuthContext'
import { usePendingCount } from '@/features/calendar/PendingCountContext'
import { useSemesters } from '@/features/semesters/SemesterContext'
import { SemesterEmptyState } from '@/features/semesters/SemesterEmptyState'
import { useCalendarData } from '@/features/calendar/useCalendarData'
import {
  buildWeekDates,
  formatWeekHeading,
  getVisibleWeekDates,
  type CalendarSession,
  type WeekendViewMode,
} from '@/features/calendar/calendarUtils'
import {
  cancelEntireDay,
  cancelSingleSession,
  createExtraClass,
  markSessionsPresentBatch,
  rescheduleSession,
  restoreEntireDay,
  restoreSessionsToPendingBatch,
  restoreSingleSession,
  type ExtraClassInput,
  type RescheduleTargetInput,
} from '@/features/calendar/sessionMutations'
import { getWeekDateRange } from '@/lib/attendance/sessionGenerator'
import { addDaysIso, getTodayIsoDate } from '@/lib/dates'
import { SubjectStatsStrip } from '@/features/calendar/SubjectStatsStrip'
import { DesktopWeekGrid } from '@/features/calendar/DesktopWeekGrid'
import { MobileAgendaView } from '@/features/calendar/MobileAgendaView'
import { ClassActionPopover } from '@/features/calendar/ClassActionPopover'
import { CancelDayDialog } from '@/features/calendar/CancelDayDialog'
import { ExtraClassModal } from '@/features/calendar/ExtraClassModal'
import { NonTeachingDatesDialog } from '@/features/calendar/NonTeachingDatesDialog'
import { RescheduleDialog } from '@/features/calendar/RescheduleDialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { DayCancellation } from '@/types/domain'

const WEEKEND_OPTIONS: ReadonlyArray<{ value: WeekendViewMode; label: string }> = [
  { value: 'mon-fri', label: 'Mon–Fri' },
  { value: 'mon-sat', label: 'Mon–Sat' },
  { value: 'mon-sun', label: 'Mon–Sun' },
]

export function CalendarPage() {
  const { user } = useAuth()
  const { notifyScheduleChanged } = usePendingCount()
  const { activeSemester, isLoading: loadingSemesters } = useSemesters()

  const todayIso = getTodayIsoDate()
  const [weekStartIso, setWeekStartIso] = useState<string>(() => getWeekDateRange(todayIso).start)
  const [mobileSelectedDate, setMobileSelectedDate] = useState<string>(todayIso)
  const [weekendMode, setWeekendMode] = useState<WeekendViewMode>('mon-fri')

  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)
  const [rescheduleTarget, setRescheduleTarget] = useState<CalendarSession | null>(null)
  const [cancelDayDate, setCancelDayDate] = useState<string | null>(null)
  const [holidaysOpen, setHolidaysOpen] = useState(false)
  const [extraModalOpen, setExtraModalOpen] = useState(false)
  const [extraDefaultDate, setExtraDefaultDate] = useState<string | undefined>(undefined)
  const [exceptionBusy, setExceptionBusy] = useState(false)
  const [markingAllToday, setMarkingAllToday] = useState(false)
  const [undoTodayIds, setUndoTodayIds] = useState<string[] | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current)
      }
    }
  }, [])

  const {
    weekEndIso,
    weekSessions,
    dayCancellationByDate,
    subjects,
    statsBySubjectId,
    isLoading,
    isSyncing,
    error,
    savingSessionId,
    refresh,
    markSessionStatus,
  } = useCalendarData(activeSemester, weekStartIso)

  const allWeekDates = useMemo(() => buildWeekDates(weekStartIso), [weekStartIso])

  const visibleDesktopDates = useMemo(
    () => getVisibleWeekDates(allWeekDates, weekSessions, weekendMode),
    [allWeekDates, weekSessions, weekendMode],
  )

  const hasWeekendClasses = useMemo(() => {
    const sat = allWeekDates[5]
    const sun = allWeekDates[6]
    return weekSessions.some((s) => s.session_date === sat || s.session_date === sun)
  }, [allWeekDates, weekSessions])

  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.is_archived),
    [subjects],
  )

  // Always read the live session from `weekSessions` so optimistic updates reflect immediately.
  const selectedSession = useMemo(
    () => weekSessions.find((s) => s.id === selectedSessionId) ?? null,
    [selectedSessionId, weekSessions],
  )

  const cancelDayCounts = useMemo(() => {
    if (!cancelDayDate) return { pending: 0, marked: 0 }
    let pending = 0
    let marked = 0
    for (const s of weekSessions) {
      if (s.session_date !== cancelDayDate) continue
      if (s.status === 'pending') pending += 1
      else if (s.status === 'present' || s.status === 'absent') marked += 1
    }
    return { pending, marked }
  }, [cancelDayDate, weekSessions])

  function goToPrevWeek() {
    const prevStart = addDaysIso(weekStartIso, -7)
    setWeekStartIso(prevStart)
    setMobileSelectedDate(prevStart)
    setFeedback(null)
  }

  function goToNextWeek() {
    const nextStart = addDaysIso(weekStartIso, 7)
    setWeekStartIso(nextStart)
    setMobileSelectedDate(nextStart)
    setFeedback(null)
  }

  function goToToday() {
    const todayRange = getWeekDateRange(todayIso)
    setWeekStartIso(todayRange.start)
    setMobileSelectedDate(todayIso)
    setFeedback(null)
  }

  async function handleMark(
    session: CalendarSession,
    nextStatus: 'present' | 'absent' | 'pending',
  ) {
    setFeedback(null)
    await markSessionStatus(session, nextStatus)
  }

  async function handleCancelSession(session: CalendarSession, reason: string) {
    if (!user) return
    setExceptionBusy(true)
    setFeedback(null)
    const result = await cancelSingleSession(user.id, session.id, reason)
    setExceptionBusy(false)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    await refresh()
    if (result.message) setFeedback({ kind: 'success', text: result.message })
  }

  async function handleRestoreSession(session: CalendarSession) {
    if (!user) return
    setExceptionBusy(true)
    setFeedback(null)
    const result = await restoreSingleSession(user.id, session.id)
    setExceptionBusy(false)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    await refresh()
    if (result.message) setFeedback({ kind: 'success', text: result.message })
  }

  async function handleConfirmCancelDay(
    dateIso: string,
    reason: string,
    includeMarked: boolean,
  ) {
    if (!user || !activeSemester) return { error: 'No active semester.' }
    setFeedback(null)
    const result = await cancelEntireDay(user.id, activeSemester, dateIso, reason, includeMarked)
    if (result.error) return { error: result.error }

    await refresh()
    if (result.message) setFeedback({ kind: 'success', text: result.message })
    return { error: null }
  }

  async function handleRestoreDay(dayCancel: DayCancellation) {
    if (!user) return
    setFeedback(null)
    const result = await restoreEntireDay(user.id, dayCancel.id, dayCancel.cancel_date)
    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    await refresh()
    if (result.message) setFeedback({ kind: 'success', text: result.message })
  }

  async function handleConfirmReschedule(
    session: CalendarSession,
    target: RescheduleTargetInput,
  ) {
    if (!user) return { error: 'Not signed in.' }
    setFeedback(null)
    const result = await rescheduleSession(user.id, session, target)
    if (result.error) return { error: result.error }

    setSelectedSessionId(null)
    await refresh()
    if (result.message) setFeedback({ kind: 'success', text: result.message })
    return { error: null }
  }

  async function handleCreateExtraClass(input: ExtraClassInput) {
    if (!user || !activeSemester) return { error: 'No active semester.' }
    setFeedback(null)
    const result = await createExtraClass(user.id, activeSemester.id, input)
    if (result.error) return { error: result.error }

    await refresh()
    if (result.message) setFeedback({ kind: 'success', text: result.message })
    return { error: null }
  }

  // Today's unlogged classes (only shown when today is a teaching day, not a holiday/exam block).
  const todayPendingSessions = useMemo(() => {
    if (dayCancellationByDate.has(todayIso)) return []
    return weekSessions.filter((s) => s.session_date === todayIso && s.status === 'pending')
  }, [dayCancellationByDate, todayIso, weekSessions])

  async function handleMarkAllPresentToday() {
    if (!user || todayPendingSessions.length === 0) return
    const ids = todayPendingSessions.map((s) => s.id)
    setMarkingAllToday(true)
    setFeedback(null)

    const result = await markSessionsPresentBatch(user.id, ids)
    setMarkingAllToday(false)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    await refresh()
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
    const idsToUndo = undoTodayIds
    setUndoTodayIds(null)
    setMarkingAllToday(true)

    const result = await restoreSessionsToPendingBatch(user.id, idsToUndo)
    setMarkingAllToday(false)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    await refresh()
    notifyScheduleChanged()
    if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
  }

  function openExtraClass(dateIso?: string) {
    setExtraDefaultDate(dateIso ?? mobileSelectedDate)
    setExtraModalOpen(true)
  }

  if (loadingSemesters) {
    return (
      <div className="flex min-h-[240px] items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading workspace...
      </div>
    )
  }

  if (!activeSemester) {
    return <SemesterEmptyState />
  }

  return (
    <div className="space-y-4">
      {/* Calendar Navigation Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-md border border-border bg-background">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-r-none border-r border-border"
              aria-label="Previous week"
              onClick={goToPrevWeek}
            >
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-8 rounded-none px-3 text-xs font-medium"
              onClick={goToToday}
            >
              Today
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 rounded-l-none border-l border-border"
              aria-label="Next week"
              onClick={goToNextWeek}
            >
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>

          <h2 className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
            {formatWeekHeading(weekStartIso, weekEndIso)}
          </h2>

          {isSyncing && (
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <Loader2 className="h-3 w-3 animate-spin" />
              Syncing
            </span>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Desktop week range"
            className="hidden items-center rounded-md border border-border bg-muted/40 p-0.5 lg:inline-flex"
          >
            {WEEKEND_OPTIONS.map((option) => {
              const active = weekendMode === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => setWeekendMode(option.value)}
                  className={cn(
                    'rounded px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer',
                    active
                      ? 'bg-background text-foreground shadow-[0_1px_1px_rgba(0,0,0,0.04)]'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {option.label}
                </button>
              )
            })}
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8"
            onClick={() => setHolidaysOpen(true)}
          >
            <CalendarOff className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Holidays &amp; Exams</span>
            <span className="sm:hidden">Holidays</span>
          </Button>

          {activeSubjects.length > 0 && (
            <Button type="button" size="sm" className="h-8" onClick={() => openExtraClass()}>
              <Plus className="h-3.5 w-3.5" />
              Extra class
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-8 w-8"
            aria-label="Refresh calendar"
            onClick={() => void refresh()}
            disabled={isLoading}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />
          </Button>
        </div>
      </div>

      {/* Subtle auto-expansion note */}
      {weekendMode === 'mon-fri' && hasWeekendClasses && (
        <p className="hidden text-[11px] text-muted-foreground md:block">
          Weekend columns are shown automatically because classes are scheduled this weekend.
        </p>
      )}

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={cn(
            'flex items-start justify-between gap-2 rounded-md border px-3 py-2 text-xs',
            feedback.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300',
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
              className="shrink-0 text-current opacity-60 hover:opacity-100 cursor-pointer"
              aria-label="Dismiss message"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* One-Tap "Mark All Present Today" Bar (only when today is a teaching day with unlogged classes) */}
      {todayPendingSessions.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 dark:border-emerald-900 dark:bg-emerald-950/40">
          <p className="text-xs text-emerald-950 dark:text-emerald-200">
            <strong className="font-semibold tabular-nums">{todayPendingSessions.length}</strong>{' '}
            unlogged class{todayPendingSessions.length === 1 ? '' : 'es'} scheduled today. Absent
            or cancelled classes stay untouched.
          </p>
          <Button
            type="button"
            size="sm"
            disabled={markingAllToday}
            onClick={() => void handleMarkAllPresentToday()}
            className="h-8 bg-emerald-600 text-white hover:bg-emerald-700"
          >
            {markingAllToday ? (
              <Loader2 className="animate-spin" />
            ) : (
              <CheckCheck className="h-3.5 w-3.5" />
            )}
            Mark All Present Today
          </Button>
        </div>
      )}

      {/* Error Notice */}
      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Compact Live Subject Attendance Strip */}
      <SubjectStatsStrip subjects={subjects} statsBySubjectId={statsBySubjectId} />

      {/* Main Calendar Canvas */}
      {isLoading && weekSessions.length === 0 ? (
        <div className="flex min-h-[360px] items-center justify-center rounded-lg border border-border bg-background text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading schedule...
        </div>
      ) : activeSubjects.length === 0 ? (
        <div className="flex min-h-[320px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-12 text-center">
          <BookOpen className="mb-3 h-7 w-7 text-muted-foreground/70" strokeWidth={1.5} />
          <h3 className="text-sm font-medium text-foreground">Set up your subjects & timetable</h3>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
            Add your Theory and Practical subjects for <strong>{activeSemester.name}</strong>, then
            build your weekly timetable to populate this calendar automatically.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Button asChild size="sm">
              <Link to="/subjects">
                <BookOpen />
                Add subjects
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/timetable">
                <Table2 />
                Edit timetable
              </Link>
            </Button>
          </div>
        </div>
      ) : (
        <>
          <DesktopWeekGrid
            visibleDates={visibleDesktopDates}
            sessions={weekSessions}
            dayCancellationByDate={dayCancellationByDate}
            onSelectSession={(session) => setSelectedSessionId(session.id)}
            onRequestCancelDay={(isoDate) => setCancelDayDate(isoDate)}
            onRestoreDay={(dayCancel) => void handleRestoreDay(dayCancel)}
            onRequestExtraClass={(isoDate) => openExtraClass(isoDate)}
          />

          <MobileAgendaView
            allWeekDates={allWeekDates}
            selectedDate={mobileSelectedDate}
            onSelectDate={setMobileSelectedDate}
            sessions={weekSessions}
            dayCancellationByDate={dayCancellationByDate}
            statsBySubjectId={statsBySubjectId}
            savingSessionId={savingSessionId}
            onSelectSession={(session) => setSelectedSessionId(session.id)}
            onQuickMark={(session, nextStatus) => void handleMark(session, nextStatus)}
            onRequestCancelDay={(isoDate) => setCancelDayDate(isoDate)}
            onRestoreDay={(dayCancel) => void handleRestoreDay(dayCancel)}
          />
        </>
      )}

      {/* One-Tap Action Popover / Bottom Sheet */}
      <ClassActionPopover
        session={selectedSession}
        stats={selectedSession ? statsBySubjectId.get(selectedSession.subject_id) : undefined}
        isSaving={
          exceptionBusy || (selectedSession ? savingSessionId === selectedSession.id : false)
        }
        onClose={() => setSelectedSessionId(null)}
        onMark={(session, nextStatus) => void handleMark(session, nextStatus)}
        onCancelSession={handleCancelSession}
        onRestoreSession={handleRestoreSession}
        onRequestReschedule={(session) => {
          setSelectedSessionId(null)
          setRescheduleTarget(session)
        }}
      />

      {/* Full-Day Cancel / Holiday Dialog */}
      <CancelDayDialog
        open={Boolean(cancelDayDate)}
        dateIso={cancelDayDate}
        pendingCount={cancelDayCounts.pending}
        markedCount={cancelDayCounts.marked}
        onClose={() => setCancelDayDate(null)}
        onConfirm={handleConfirmCancelDay}
      />

      {/* Extra Class Modal */}
      {activeSemester && activeSubjects.length > 0 && (
        <ExtraClassModal
          open={extraModalOpen}
          activeSemester={activeSemester}
          subjects={activeSubjects}
          defaultDate={extraDefaultDate}
          dayCancellationByDate={dayCancellationByDate}
          onClose={() => setExtraModalOpen(false)}
          onSubmit={handleCreateExtraClass}
        />
      )}

      {/* Reschedule Dialog */}
      <RescheduleDialog
        session={rescheduleTarget}
        onClose={() => setRescheduleTarget(null)}
        onConfirm={handleConfirmReschedule}
      />

      {/* Holidays & Exam Weeks Manager */}
      {activeSemester && (
        <NonTeachingDatesDialog
          open={holidaysOpen}
          activeSemester={activeSemester}
          onClose={() => setHolidaysOpen(false)}
          onChanged={() => refresh()}
        />
      )}
    </div>
  )
}
