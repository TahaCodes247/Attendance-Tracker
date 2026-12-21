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
import { useSubjects, type SubjectUsageCounts } from '@/features/subjects/useSubjects'
import { DeleteSubjectDialog } from '@/features/subjects/DeleteSubjectDialog'
import { BulkDeleteSubjectsDialog } from '@/features/subjects/BulkDeleteSubjectsDialog'
import { usePendingCount } from '@/features/calendar/PendingCountContext'
import { useTimetable } from '@/features/timetable/useTimetable'
import { SubjectBank } from '@/features/timetable/SubjectBank'
import {
  WeeklyBuilderGrid,
  type ActiveDragItem,
} from '@/features/timetable/WeeklyBuilderGrid'
import { QuickSlotEditDialog } from '@/features/timetable/QuickSlotEditDialog'
import {
  computeNextPeriodWindow,
  computeSlotRowSpan,
  DEFAULT_COLLEGE_PERIODS,
  getEndTimeForSpan,
  mergePeriodsWithSlots,
  type PeriodRow,
} from '@/features/timetable/timetablePeriods'
import { NonTeachingDatesDialog } from '@/features/calendar/NonTeachingDatesDialog'
import { Button } from '@/components/ui/button'
import { stripSeconds } from '@/lib/dates'
import { cn } from '@/lib/utils'
import {
  DAY_OF_WEEK_OPTIONS,
  type Subject,
  type SubjectInput,
  type TimetableSlot,
  type TimetableSlotInput,
} from '@/types/domain'

function getPeriodsStorageKey(semesterId: string): string {
  return `smart_attendance_period_defs_${semesterId}`
}

export function TimetablePage() {
  const { activeSemester, isLoading: loadingSemesters } = useSemesters()
  const { notifyScheduleChanged } = usePendingCount()
  const {
    subjects,
    isLoading: loadingSubjects,
    refreshSubjects,
    createSubject,
    toggleArchiveSubject,
    getSubjectUsageCounts,
    deleteSubject,
    getBatchSubjectUsageCounts,
    deleteSubjectsBatch,
    archiveSubjectsBatch,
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
  const [editPeriodsMode, setEditPeriodsMode] = useState(false)
  const [armedSubjectId, setArmedSubjectId] = useState<string | null>(null)
  const [activeDrag, setActiveDrag] = useState<ActiveDragItem>(null)
  const [deletingSubjectId, setDeletingSubjectId] = useState<string | null>(null)
  const [deleteDialogTarget, setDeleteDialogTarget] = useState<Subject | null>(null)
  const [deleteDialogUsage, setDeleteDialogUsage] = useState<SubjectUsageCounts>({
    slotCount: 0,
    markedSessionCount: 0,
  })
  const [selectMode, setSelectMode] = useState(false)
  const [selectedForDeleteIds, setSelectedForDeleteIds] = useState<Set<string>>(new Set())
  const [isBulkBusy, setIsBulkBusy] = useState(false)
  const [bulkDialogOpen, setBulkDialogOpen] = useState(false)
  const [bulkDialogUsage, setBulkDialogUsage] = useState<SubjectUsageCounts>({
    slotCount: 0,
    markedSessionCount: 0,
  })
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null)
  const [busySlotId, setBusySlotId] = useState<string | null>(null)
  const [isSyncing, setIsSyncing] = useState(false)
  const [savedPeriods, setSavedPeriods] = useState<PeriodRow[]>(DEFAULT_COLLEGE_PERIODS)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const semesterId = activeSemester?.id ?? null

  useEffect(() => {
    if (!semesterId) {
      setSavedPeriods(DEFAULT_COLLEGE_PERIODS)
      return
    }
    try {
      const raw = window.localStorage.getItem(getPeriodsStorageKey(semesterId))
      if (raw) {
        const parsed = JSON.parse(raw) as PeriodRow[]
        if (Array.isArray(parsed)) {
          setSavedPeriods(parsed)
          return
        }
      }
    } catch {
      // Fall back to defaults.
    }
    setSavedPeriods(DEFAULT_COLLEGE_PERIODS)
  }, [semesterId])

  function persistPeriods(next: PeriodRow[]) {
    setSavedPeriods(next)
    if (!semesterId) return
    try {
      window.localStorage.setItem(getPeriodsStorageKey(semesterId), JSON.stringify(next))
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
    () => mergePeriodsWithSlots(savedPeriods, slots),
    [savedPeriods, slots],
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

  async function finalizeDeleteSubject(subject: Subject) {
    setDeletingSubjectId(subject.id)
    setFeedback(null)
    const result = await deleteSubject(subject.id)
    setDeletingSubjectId(null)
    setDeleteDialogTarget(null)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    if (armedSubjectId === subject.id) {
      setArmedSubjectId(null)
    }

    await Promise.all([refreshSubjects(), refreshTimetable()])
    notifyScheduleChanged()
    setFeedback({
      kind: 'success',
      text: `Deleted ${subject.short_code} (${subject.name}) and cleared any linked classes.`,
    })
  }

  async function handleRequestDeleteSubject(subject: Subject) {
    setDeletingSubjectId(subject.id)
    setFeedback(null)
    const usage = await getSubjectUsageCounts(subject.id)
    setDeletingSubjectId(null)

    // Unused subject with zero slots and zero marked attendance logs: delete immediately.
    if (usage.slotCount === 0 && usage.markedSessionCount === 0) {
      await finalizeDeleteSubject(subject)
      return
    }

    setDeleteDialogUsage(usage)
    setDeleteDialogTarget(subject)
  }

  async function handleArchiveSubjectFromDialog(subject: Subject) {
    const result = await toggleArchiveSubject(subject)
    setDeleteDialogTarget(null)
    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }
    if (armedSubjectId === subject.id) {
      setArmedSubjectId(null)
    }
    await refreshTimetable()
    notifyScheduleChanged()
    setFeedback({
      kind: 'success',
      text: `Archived ${subject.short_code} — hidden from palette with attendance history preserved.`,
    })
  }

  function handleToggleSelectMode() {
    setSelectMode((prev) => {
      if (prev) setSelectedForDeleteIds(new Set())
      else setArmedSubjectId(null)
      return !prev
    })
  }

  function handleToggleSelectForDelete(subjectId: string) {
    setSelectedForDeleteIds((prev) => {
      const next = new Set(prev)
      if (next.has(subjectId)) next.delete(subjectId)
      else next.add(subjectId)
      return next
    })
  }

  function handleToggleSelectAll() {
    if (selectedForDeleteIds.size === activeSubjects.length) {
      setSelectedForDeleteIds(new Set())
    } else {
      setSelectedForDeleteIds(new Set(activeSubjects.map((s) => s.id)))
    }
  }

  const selectedBulkSubjects = useMemo(
    () => activeSubjects.filter((s) => selectedForDeleteIds.has(s.id)),
    [activeSubjects, selectedForDeleteIds],
  )

  async function handleRequestBulkDelete() {
    if (selectedBulkSubjects.length === 0) return
    setIsBulkBusy(true)
    setFeedback(null)
    const usage = await getBatchSubjectUsageCounts(selectedBulkSubjects.map((s) => s.id))
    setIsBulkBusy(false)
    setBulkDialogUsage(usage)
    setBulkDialogOpen(true)
  }

  async function handleConfirmBulkDelete(targets: Subject[]) {
    const ids = targets.map((s) => s.id)
    setIsBulkBusy(true)
    setFeedback(null)
    const result = await deleteSubjectsBatch(ids)
    setIsBulkBusy(false)
    setBulkDialogOpen(false)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    if (armedSubjectId && ids.includes(armedSubjectId)) {
      setArmedSubjectId(null)
    }
    setSelectMode(false)
    setSelectedForDeleteIds(new Set())
    await Promise.all([refreshSubjects(), refreshTimetable()])
    notifyScheduleChanged()
    setFeedback({
      kind: 'success',
      text: `Deleted ${targets.length} subject${targets.length === 1 ? '' : 's'} and cleared all linked weekly slots.`,
    })
  }

  async function handleArchiveBatchFromDialog(targets: Subject[]) {
    const ids = targets.map((s) => s.id)
    setIsBulkBusy(true)
    setFeedback(null)
    const result = await archiveSubjectsBatch(ids)
    setIsBulkBusy(false)
    setBulkDialogOpen(false)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    if (armedSubjectId && ids.includes(armedSubjectId)) {
      setArmedSubjectId(null)
    }
    setSelectMode(false)
    setSelectedForDeleteIds(new Set())
    await refreshTimetable()
    notifyScheduleChanged()
    setFeedback({
      kind: 'success',
      text: `Archived ${targets.length} subject${targets.length === 1 ? '' : 's'} — history preserved.`,
    })
  }

  function handleDragStartSubject(event: DragEvent<HTMLDivElement>, subject: Subject) {
    event.dataTransfer.setData('text/plain', subject.id)
    event.dataTransfer.effectAllowed = 'copy'
    setActiveDrag({ kind: 'subject', id: subject.id })
    setArmedSubjectId(null)
  }

  function handleDragStartSlot(event: DragEvent<HTMLDivElement>, slot: TimetableSlot) {
    event.dataTransfer.setData('text/plain', `slot:${slot.id}`)
    event.dataTransfer.effectAllowed = 'move'
    setActiveDrag({ kind: 'slot', id: slot.id })
  }

  function handleDragEnd() {
    setActiveDrag(null)
  }

  async function handleDropSubject(subjectId: string, dayOfWeek: number, period: PeriodRow) {
    if (!activeSemester) return
    const subject = subjectById.get(subjectId)
    if (!subject) return

    setActiveDrag(null)
    setFeedback(null)
    setArmedSubjectId(null)

    // Always anchor base recurring slots to `semester.start_date` so the Calendar
    // reflects the weekly schedule from day 1 through `semester.end_date`.
    const result = await createSlot({
      subject_id: subject.id,
      day_of_week: dayOfWeek,
      start_time: period.startTime,
      end_time: period.endTime,
      room: subject.default_room,
      weight: subject.default_weight,
      effective_from: activeSemester.start_date,
    })

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
    } else if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
  }

  async function handleMoveSlot(slotId: string, targetDay: number, targetPeriod: PeriodRow) {
    setActiveDrag(null)
    const existing = slots.find((s) => s.id === slotId)
    if (!existing) return

    const alreadySame =
      existing.day_of_week === targetDay &&
      stripSeconds(existing.start_time) === targetPeriod.startTime
    if (alreadySame) return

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

    if (result.error) return { error: result.error }
    if (result.message) setFeedback({ kind: 'success', text: result.message })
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
    if (result.message) setFeedback({ kind: 'success', text: result.message })
    return { error: null }
  }

  function handleAddPeriod() {
    const { startTime, endTime } = computeNextPeriodWindow(periodRows)
    const key = `${startTime}-${endTime}`
    if (periodRows.some((p) => p.startTime === startTime)) {
      setFeedback({ kind: 'error', text: `A period starting at ${startTime} already exists.` })
      return
    }
    persistPeriods([...periodRows, { key, startTime, endTime }])
    setFeedback({ kind: 'success', text: `Added period ${startTime}–${endTime}.` })
  }

  async function handleUpdatePeriod(
    oldPeriod: PeriodRow,
    newStart: string,
    newEnd: string,
  ): Promise<{ error: string | null }> {
    const conflict = periodRows.find(
      (p) => p.key !== oldPeriod.key && p.startTime === newStart,
    )
    if (conflict) {
      return { error: `Another period already starts at ${newStart}.` }
    }

    // Update any existing slots scheduled in that period row automatically.
    const rowSlots = slots.filter((s) => stripSeconds(s.start_time) === oldPeriod.startTime)
    for (const slot of rowSlots) {
      const updateRes = await updateSlot(slot, {
        subject_id: slot.subject_id,
        day_of_week: slot.day_of_week,
        start_time: newStart,
        end_time: newEnd,
        room: slot.room,
        weight: slot.weight,
        effective_from: slot.effective_from,
      })
      if (updateRes.error) {
        return { error: updateRes.error }
      }
    }

    const updatedPeriods = periodRows.map((p) =>
      p.key === oldPeriod.key
        ? { ...p, key: `${newStart}-${newEnd}`, startTime: newStart, endTime: newEnd }
        : p,
    )
    persistPeriods(updatedPeriods)
    setFeedback({
      kind: 'success',
      text:
        rowSlots.length > 0
          ? `Updated period to ${newStart}–${newEnd} and synced ${rowSlots.length} scheduled class${rowSlots.length === 1 ? '' : 'es'}.`
          : `Updated period to ${newStart}–${newEnd}.`,
    })
    return { error: null }
  }

  async function handleDeletePeriod(period: PeriodRow, rowSlots: TimetableSlot[]) {
    for (const slot of rowSlots) {
      const res = await removeSlot(slot)
      if (res.error) {
        setFeedback({ kind: 'error', text: res.error })
        return
      }
    }

    const remaining = periodRows.filter((p) => p.key !== period.key)
    persistPeriods(remaining)
    setFeedback({
      kind: 'success',
      text:
        rowSlots.length > 0
          ? `Removed period ${period.startTime}–${period.endTime} and ${rowSlots.length} scheduled slot${rowSlots.length === 1 ? '' : 's'}.`
          : `Removed period ${period.startTime}–${period.endTime}.`,
    })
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
            Master semester timetable
          </h2>
          <p className="text-xs text-muted-foreground">
            {activeSemester.name} ({activeSemester.start_date} – {activeSemester.end_date}) ·
            Build this grid once — applies across the entire semester automatically ({slots.length}{' '}
            slot{slots.length === 1 ? '' : 's'}, {periodRows.length} period
            {periodRows.length === 1 ? '' : 's'}).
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
          className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Draggable Subject Bank */}
      <SubjectBank
        subjects={activeSubjects}
        armedSubjectId={armedSubjectId}
        deletingSubjectId={deletingSubjectId}
        selectMode={selectMode}
        selectedForDeleteIds={selectedForDeleteIds}
        isBulkBusy={isBulkBusy}
        onToggleSelectMode={handleToggleSelectMode}
        onToggleSelectForDelete={handleToggleSelectForDelete}
        onToggleSelectAll={handleToggleSelectAll}
        onRequestBulkDelete={() => void handleRequestBulkDelete()}
        onToggleArmSubject={(id) =>
          setArmedSubjectId((prev) => (prev === id ? null : id))
        }
        onDragStartSubject={handleDragStartSubject}
        onDragEndSubject={handleDragEnd}
        onCreateSubject={handleQuickCreateSubject}
        onRequestDeleteSubject={(subject) => void handleRequestDeleteSubject(subject)}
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
          activeDrag={activeDrag}
          busySlotId={busySlotId}
          editPeriodsMode={editPeriodsMode}
          onToggleEditPeriods={() => setEditPeriodsMode((prev) => !prev)}
          onDropSubject={(subjectId, day, period) => void handleDropSubject(subjectId, day, period)}
          onMoveSlot={(slotId, day, period) => void handleMoveSlot(slotId, day, period)}
          onStartDragSlot={handleDragStartSlot}
          onEndDrag={handleDragEnd}
          onSelectSlot={(slot) => setEditingSlot(slot)}
          onRemoveSlot={(slot) => void handleRemoveSlot(slot)}
          onAddPeriod={handleAddPeriod}
          onUpdatePeriod={handleUpdatePeriod}
          onDeletePeriod={handleDeletePeriod}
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

      {/* Safe Subject Delete / Archive Confirmation */}
      <DeleteSubjectDialog
        subject={deleteDialogTarget}
        usage={deleteDialogUsage}
        onClose={() => setDeleteDialogTarget(null)}
        onConfirmDelete={finalizeDeleteSubject}
        onArchiveInstead={handleArchiveSubjectFromDialog}
      />

      {/* Bulk Subject Delete / Archive Confirmation */}
      <BulkDeleteSubjectsDialog
        open={bulkDialogOpen}
        subjects={selectedBulkSubjects}
        usage={bulkDialogUsage}
        onClose={() => setBulkDialogOpen(false)}
        onConfirmDelete={handleConfirmBulkDelete}
        onArchiveInstead={handleArchiveBatchFromDialog}
      />
    </div>
  )
}
