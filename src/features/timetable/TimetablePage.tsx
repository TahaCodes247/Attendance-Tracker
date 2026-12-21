import { useEffect, useMemo, useState, type DragEvent } from 'react'
import {
  AlertCircle,
  CalendarOff,
  CheckCircle2,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { useSemesters } from '@/features/semesters/SemesterContext'
import { SemesterEmptyState } from '@/features/semesters/SemesterEmptyState'
import { useSubjects } from '@/features/subjects/useSubjects'
import { useTimetable } from '@/features/timetable/useTimetable'
import { SubjectBank } from '@/features/timetable/SubjectBank'
import { WeeklyBuilderGrid } from '@/features/timetable/WeeklyBuilderGrid'
import { QuickSlotEditDialog } from '@/features/timetable/QuickSlotEditDialog'
import {
  buildPeriodRows,
  computeSlotRowSpan,
  getEndTimeForSpan,
  type PeriodRow,
} from '@/features/timetable/timetablePeriods'
import { NonTeachingDatesDialog } from '@/features/calendar/NonTeachingDatesDialog'
import { Button } from '@/components/ui/button'
import { getTodayIsoDate, stripSeconds } from '@/lib/dates'
import { cn } from '@/lib/utils'
import {
  DAY_OF_WEEK_OPTIONS,
  type Subject,
  type SubjectInput,
  type TimetableSlot,
  type TimetableSlotInput,
} from '@/types/domain'

function getCustomPeriodsKey(semesterId: string): string {
  return `smart_attendance_periods_${semesterId}`
}

export function TimetablePage() {
  const { activeSemester, isLoading: loadingSemesters } = useSemesters()
  const {
    subjects,
    isLoading: loadingSubjects,
    createSubject,
  } = useSubjects(activeSemester?.id ?? null)
  const {
    slots,
    markedCountBySlot,
    isLoading: loadingSlots,
    error,
    refreshTimetable,
    createSlot,
    updateSlot,
    removeSlot,
    syncAllSessions,
  } = useTimetable(activeSemester)

  const [showSaturdayManual, setShowSaturdayManual] = useState(false)
  const [showSundayManual, setShowSundayManual] = useState(false)
  const [holidaysOpen, setHolidaysOpen] = useState(false)
  const [armedSubjectId, setArmedSubjectId] = useState<string | null>(null)
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null)
  const [busySlotId, setBusySlotId] = useState<string | null>(null)
  const [isSyncing, setIsSyncing] = useState(false)
  const [customPeriods, setCustomPeriods] = useState<PeriodRow[]>([])
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const semesterId = activeSemester?.id ?? null

  useEffect(() => {
    if (!semesterId) {
      setCustomPeriods([])
      return
    }
    try {
      const saved = window.localStorage.getItem(getCustomPeriodsKey(semesterId))
      setCustomPeriods(saved ? (JSON.parse(saved) as PeriodRow[]) : [])
    } catch {
      setCustomPeriods([])
    }
  }, [semesterId])

  function saveCustomPeriods(next: PeriodRow[]) {
    setCustomPeriods(next)
    if (!semesterId) return
    try {
      window.localStorage.setItem(getCustomPeriodsKey(semesterId), JSON.stringify(next))
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  }

  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.is_archived),
    [subjects],
  )

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>()
    for (const s of subjects) map.set(s.id, s)
    return map
  }, [subjects])

  const periodRows = useMemo(
    () => buildPeriodRows(customPeriods, slots),
    [customPeriods, slots],
  )

  const hasSaturdaySlot = useMemo(() => slots.some((s) => s.day_of_week === 6), [slots])
  const hasSundaySlot = useMemo(() => slots.some((s) => s.day_of_week === 7), [slots])
  const showSaturday = showSaturdayManual || hasSaturdaySlot
  const showSunday = showSundayManual || hasSundaySlot

  const visibleDays = useMemo(() => {
    const days = [...DAY_OF_WEEK_OPTIONS.slice(0, 5)]
    if (showSaturday) days.push(DAY_OF_WEEK_OPTIONS[5])
    if (showSunday) days.push(DAY_OF_WEEK_OPTIONS[6])
    return days
  }, [showSaturday, showSunday])

  if (loadingSemesters) {
    return (
      <div className="flex min-h-[240px] items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading semester...
      </div>
    )
  }

  if (!activeSemester) {
    return (
      <SemesterEmptyState description="Create a semester before building your weekly timetable." />
    )
  }

  async function handleQuickCreateSubject(input: SubjectInput) {
    const result = await createSubject(input)
    if (result.error) return { error: result.error }
    setFeedback({
      kind: 'success',
      text: `Added ${input.short_code} (${input.name}) to your Subject Bank.`,
    })
    return { error: null }
  }

  function handleDragStartSubject(event: DragEvent<HTMLDivElement>, subject: Subject) {
    event.dataTransfer.setData(
      'text/plain',
      JSON.stringify({ kind: 'subject', subjectId: subject.id }),
    )
    event.dataTransfer.effectAllowed = 'copy'
  }

  function handleDragStartSlot(event: DragEvent<HTMLDivElement>, slot: TimetableSlot) {
    event.dataTransfer.setData(
      'text/plain',
      JSON.stringify({ kind: 'slot', slotId: slot.id }),
    )
    event.dataTransfer.effectAllowed = 'move'
  }

  async function handleDropSubject(subjectId: string, dayOfWeek: number, period: PeriodRow) {
    if (!activeSemester) return
    const subject = subjectById.get(subjectId)
    if (!subject) return

    setFeedback(null)
    setArmedSubjectId(null)

    const today = getTodayIsoDate()
    const effectiveFrom =
      today > activeSemester.start_date ? today : activeSemester.start_date

    const result = await createSlot({
      subject_id: subject.id,
      day_of_week: dayOfWeek,
      start_time: period.startTime,
      end_time: period.endTime,
      room: subject.default_room,
      weight: subject.default_weight,
      effective_from: effectiveFrom,
    })

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
    } else if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
  }

  async function handleMoveSlot(slotId: string, targetDay: number, targetPeriod: PeriodRow) {
    const existing = slots.find((s) => s.id === slotId)
    if (!existing) return

    const alreadySame =
      existing.day_of_week === targetDay &&
      stripSeconds(existing.start_time) === targetPeriod.startTime
    if (alreadySame) return

    // Preserve multi-period span when moving a 2-hr or 3-hr continuous lab block.
    const oldRowIdx = periodRows.findIndex(
      (p) => p.startTime === stripSeconds(existing.start_time),
    )
    const span =
      oldRowIdx !== -1 ? computeSlotRowSpan(existing, periodRows, oldRowIdx) : 1
    const newRowIdx = periodRows.findIndex((p) => p.startTime === targetPeriod.startTime)
    const nextEndTime =
      newRowIdx !== -1 && span > 1
        ? getEndTimeForSpan(periodRows, newRowIdx, span)
        : targetPeriod.endTime

    setBusySlotId(existing.id)
    setFeedback(null)
    const result = await updateSlot(existing, {
      subject_id: existing.subject_id,
      day_of_week: targetDay,
      start_time: targetPeriod.startTime,
      end_time: nextEndTime,
      room: existing.room,
      weight: existing.weight,
      effective_from: existing.effective_from,
    })
    setBusySlotId(null)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
    } else if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
  }

  async function handleSaveSlotEdit(slot: TimetableSlot, input: TimetableSlotInput) {
    setBusySlotId(slot.id)
    setFeedback(null)
    const result = await updateSlot(slot, input)
    setBusySlotId(null)

    if (result.error) {
      return { error: result.error }
    }
    if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
    return { error: null }
  }

  async function handleRemoveSlot(slot: TimetableSlot) {
    setBusySlotId(slot.id)
    setFeedback(null)
    const result = await removeSlot(slot)
    setBusySlotId(null)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return { error: result.error }
    }
    if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
    return { error: null }
  }

  function handleAddCustomPeriod(startTime: string, endTime: string) {
    const key = `${startTime}-${endTime}`
    if (periodRows.some((p) => p.key === key || p.startTime === startTime)) {
      setFeedback({ kind: 'error', text: `A period starting at ${startTime} already exists.` })
      return
    }
    saveCustomPeriods([...customPeriods, { key, startTime, endTime, isCustom: true }])
    setFeedback({ kind: 'success', text: `Added time slot ${startTime}–${endTime}.` })
  }

  function handleRemoveCustomPeriod(key: string) {
    saveCustomPeriods(customPeriods.filter((p) => p.key !== key))
  }

  async function handleSync() {
    setIsSyncing(true)
    setFeedback(null)
    const result = await syncAllSessions()
    setIsSyncing(false)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
    } else if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
  }

  const isLoading = loadingSubjects || loadingSlots

  return (
    <div className="space-y-5">
      {/* Header Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            Weekly timetable builder
          </h2>
          <p className="text-xs text-muted-foreground">
            {activeSemester.name} · {slots.length} weekly slot{slots.length === 1 ? '' : 's'}.
            Changes apply across the active semester without altering past marked attendance.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant={showSaturday ? 'secondary' : 'outline'}
            size="sm"
            disabled={hasSaturdaySlot}
            title={hasSaturdaySlot ? 'Saturday is shown because Saturday classes exist' : undefined}
            onClick={() => setShowSaturdayManual((prev) => !prev)}
          >
            {showSaturday ? 'Sat: On' : 'Show Sat'}
          </Button>

          <Button
            type="button"
            variant={showSunday ? 'secondary' : 'outline'}
            size="sm"
            disabled={hasSundaySlot}
            title={hasSundaySlot ? 'Sunday is shown because Sunday classes exist' : undefined}
            onClick={() => setShowSundayManual((prev) => !prev)}
          >
            {showSunday ? 'Sun: On' : 'Show Sun'}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setHolidaysOpen(true)}
          >
            <CalendarOff className="h-3.5 w-3.5" />
            Holidays &amp; Exams
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleSync}
            disabled={isSyncing || slots.length === 0}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isSyncing && 'animate-spin')} />
            Sync sessions
          </Button>
        </div>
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
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="shrink-0 opacity-60 hover:opacity-100 cursor-pointer"
            aria-label="Dismiss"
          >
            ✕
          </button>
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

      {/* Draggable Subject Bank */}
      <SubjectBank
        subjects={activeSubjects}
        armedSubjectId={armedSubjectId}
        onToggleArmSubject={(id) =>
          setArmedSubjectId((prev) => (prev === id ? null : id))
        }
        onDragStartSubject={handleDragStartSubject}
        onDragEndSubject={() => undefined}
        onCreateSubject={handleQuickCreateSubject}
      />

      {/* Interactive Weekly Period Grid */}
      {isLoading ? (
        <div className="flex min-h-[280px] items-center justify-center rounded-lg border border-border bg-background text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading timetable grid...
        </div>
      ) : (
        <WeeklyBuilderGrid
          visibleDays={visibleDays}
          periodRows={periodRows}
          slots={slots}
          subjectById={subjectById}
          armedSubjectId={armedSubjectId}
          busySlotId={busySlotId}
          onDropSubject={(subjectId, day, period) => void handleDropSubject(subjectId, day, period)}
          onMoveSlot={(slotId, day, period) => void handleMoveSlot(slotId, day, period)}
          onStartDragSlot={handleDragStartSlot}
          onEndDrag={() => undefined}
          onSelectSlot={(slot) => setEditingSlot(slot)}
          onRemoveSlot={(slot) => void handleRemoveSlot(slot)}
          onAddCustomPeriod={handleAddCustomPeriod}
          onRemoveCustomPeriod={handleRemoveCustomPeriod}
        />
      )}

      {/* Quick Room / Span / Time Editor */}
      <QuickSlotEditDialog
        slot={editingSlot}
        subject={editingSlot ? subjectById.get(editingSlot.subject_id) : undefined}
        periodRows={periodRows}
        markedCount={editingSlot ? markedCountBySlot.get(editingSlot.id) ?? 0 : 0}
        onClose={() => setEditingSlot(null)}
        onSave={handleSaveSlotEdit}
        onRemove={handleRemoveSlot}
      />

      {/* Holidays & Exam Weeks Manager */}
      <NonTeachingDatesDialog
        open={holidaysOpen}
        activeSemester={activeSemester}
        onClose={() => setHolidaysOpen(false)}
        onChanged={() => refreshTimetable()}
      />
    </div>
  )
}
