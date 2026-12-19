import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RefreshCw,
  Table2,
} from 'lucide-react'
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
import { getWeekDateRange } from '@/lib/attendance/sessionGenerator'
import { addDaysIso, getTodayIsoDate } from '@/lib/dates'
import { SubjectStatsStrip } from '@/features/calendar/SubjectStatsStrip'
import { DesktopWeekGrid } from '@/features/calendar/DesktopWeekGrid'
import { MobileAgendaView } from '@/features/calendar/MobileAgendaView'
import { ClassActionPopover } from '@/features/calendar/ClassActionPopover'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

const WEEKEND_OPTIONS: ReadonlyArray<{ value: WeekendViewMode; label: string }> = [
  { value: 'mon-fri', label: 'Mon–Fri' },
  { value: 'mon-sat', label: 'Mon–Sat' },
  { value: 'mon-sun', label: 'Mon–Sun' },
]

export function CalendarPage() {
  const { activeSemester, isLoading: loadingSemesters } = useSemesters()

  const todayIso = getTodayIsoDate()
  const [weekStartIso, setWeekStartIso] = useState<string>(() => getWeekDateRange(todayIso).start)
  const [mobileSelectedDate, setMobileSelectedDate] = useState<string>(todayIso)
  const [weekendMode, setWeekendMode] = useState<WeekendViewMode>('mon-fri')
  const [selectedSessionId, setSelectedSessionId] = useState<string | null>(null)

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

  // Always read the live session from `weekSessions` so optimistic updates reflect immediately.
  const selectedSession = useMemo(
    () => weekSessions.find((s) => s.id === selectedSessionId) ?? null,
    [selectedSessionId, weekSessions],
  )

  function goToPrevWeek() {
    const prevStart = addDaysIso(weekStartIso, -7)
    setWeekStartIso(prevStart)
    setMobileSelectedDate(prevStart)
  }

  function goToNextWeek() {
    const nextStart = addDaysIso(weekStartIso, 7)
    setWeekStartIso(nextStart)
    setMobileSelectedDate(nextStart)
  }

  function goToToday() {
    const todayRange = getWeekDateRange(todayIso)
    setWeekStartIso(todayRange.start)
    setMobileSelectedDate(todayIso)
  }

  function handleMobileDateSelect(isoDate: string) {
    setMobileSelectedDate(isoDate)
  }

  async function handleMark(
    session: CalendarSession,
    nextStatus: 'present' | 'absent' | 'pending',
  ) {
    await markSessionStatus(session, nextStatus)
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

  const activeSubjects = subjects.filter((s) => !s.is_archived)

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

        {/* Right Controls: Weekend toggle (desktop) + Refresh */}
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Desktop week range"
            className="hidden items-center rounded-md border border-border bg-muted/40 p-0.5 md:inline-flex"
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

      {/* Subtle auto-expansion note if weekend classes caused Mon–Fri to expand */}
      {weekendMode === 'mon-fri' && hasWeekendClasses && (
        <p className="hidden text-[11px] text-muted-foreground md:block">
          Weekend columns are shown automatically because classes are scheduled this weekend.
        </p>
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
          />

          <MobileAgendaView
            allWeekDates={allWeekDates}
            selectedDate={mobileSelectedDate}
            onSelectDate={handleMobileDateSelect}
            sessions={weekSessions}
            dayCancellationByDate={dayCancellationByDate}
            statsBySubjectId={statsBySubjectId}
            savingSessionId={savingSessionId}
            onSelectSession={(session) => setSelectedSessionId(session.id)}
            onQuickMark={(session, nextStatus) => void handleMark(session, nextStatus)}
          />
        </>
      )}

      {/* One-Tap Action Popover (Desktop centered card / Mobile bottom sheet) */}
      <ClassActionPopover
        session={selectedSession}
        stats={selectedSession ? statsBySubjectId.get(selectedSession.subject_id) : undefined}
        isSaving={selectedSession ? savingSessionId === selectedSession.id : false}
        onClose={() => setSelectedSessionId(null)}
        onMark={(session, nextStatus) => void handleMark(session, nextStatus)}
      />
    </div>
  )
}
