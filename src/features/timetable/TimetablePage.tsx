import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  BookOpen,
  CalendarOff,
  CheckCircle2,
  FileUp,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react'
import { useSemesters } from '@/features/semesters/SemesterContext'
import { SemesterEmptyState } from '@/features/semesters/SemesterEmptyState'
import { useSubjects } from '@/features/subjects/useSubjects'
import { useTimetable } from '@/features/timetable/useTimetable'
import { TimetableSlotDialog } from '@/features/timetable/TimetableSlotDialog'
import { TimetableImportModal } from '@/features/timetable-import/TimetableImportModal'
import { NonTeachingDatesDialog } from '@/features/calendar/NonTeachingDatesDialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { formatTime12h } from '@/lib/dates'
import {
  DAY_OF_WEEK_OPTIONS,
  type Subject,
  type TimetableSlot,
  type TimetableSlotInput,
} from '@/types/domain'

export function TimetablePage() {
  const { activeSemester, isLoading: loadingSemesters } = useSemesters()
  const { subjects, isLoading: loadingSubjects, refreshSubjects } = useSubjects(
    activeSemester?.id ?? null,
  )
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

  const [showSundayManual, setShowSundayManual] = useState(false)
  const [holidaysOpen, setHolidaysOpen] = useState(false)
  const [importOpen, setImportOpen] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [defaultDay, setDefaultDay] = useState(1)
  const [editingSlot, setEditingSlot] = useState<TimetableSlot | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [isSyncing, setIsSyncing] = useState(false)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const activeSubjects = useMemo(
    () => subjects.filter((s) => !s.is_archived),
    [subjects],
  )

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>()
    for (const s of subjects) {
      map.set(s.id, s)
    }
    return map
  }, [subjects])

  const hasSundaySlot = useMemo(() => slots.some((slot) => slot.day_of_week === 7), [slots])
  const showSunday = showSundayManual || hasSundaySlot

  const visibleDays = useMemo(
    () => (showSunday ? DAY_OF_WEEK_OPTIONS : DAY_OF_WEEK_OPTIONS.slice(0, 6)),
    [showSunday],
  )

  const slotsByDay = useMemo(() => {
    const grouped = new Map<number, TimetableSlot[]>()
    for (const day of DAY_OF_WEEK_OPTIONS) {
      grouped.set(day.value, [])
    }
    for (const slot of slots) {
      const list = grouped.get(slot.day_of_week)
      if (list) list.push(slot)
    }
    return grouped
  }, [slots])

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
      <SemesterEmptyState description="Create a semester before building your weekly timetable blueprint." />
    )
  }

  if (!loadingSubjects && activeSubjects.length === 0) {
    return (
      <>
        <div className="flex min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-12 text-center">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-muted/40">
            <BookOpen className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
          </div>
          <h2 className="text-sm font-medium text-foreground">Set up your subjects or import a timetable</h2>
          <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
            Create subjects manually in <strong>{activeSemester.name}</strong>, or upload a PDF/image
            of your timetable to review and auto-create them together.
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            <Button type="button" size="sm" onClick={() => setImportOpen(true)}>
              <FileUp />
              Import from PDF / Image
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/subjects">Go to Subjects</Link>
            </Button>
          </div>
        </div>

        <TimetableImportModal
          open={importOpen}
          activeSemester={activeSemester}
          existingSubjects={subjects}
          existingSlots={slots}
          onClose={() => setImportOpen(false)}
          onApplied={async (message) => {
            await Promise.all([refreshSubjects(), refreshTimetable()])
            setFeedback({ kind: 'success', text: message })
          }}
        />
      </>
    )
  }

  function openAddForDay(day: number) {
    setDefaultDay(day)
    setEditingSlot(null)
    setFeedback(null)
    setDialogOpen(true)
  }

  function openEditSlot(slot: TimetableSlot) {
    setDefaultDay(slot.day_of_week)
    setEditingSlot(slot)
    setFeedback(null)
    setDialogOpen(true)
  }

  async function handleSubmit(input: TimetableSlotInput, slotBeingEdited: TimetableSlot | null) {
    const result = slotBeingEdited
      ? await updateSlot(slotBeingEdited, input)
      : await createSlot(input)

    if (result.error) {
      return { error: result.error }
    }

    if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
    return { error: null }
  }

  async function handleDelete(slot: TimetableSlot) {
    setBusyId(slot.id)
    setFeedback(null)
    const result = await removeSlot(slot)
    setBusyId(null)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
    } else if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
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
      {/* Top Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            Weekly timetable blueprint
          </h2>
          <p className="text-xs text-muted-foreground">
            {activeSemester.name} · {slots.length} active weekly slot{slots.length === 1 ? '' : 's'}.
            Editing a slot with marked classes preserves past history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setShowSundayManual((prev) => !prev)}
            disabled={hasSundaySlot}
            title={hasSundaySlot ? 'Sunday is shown because Sunday classes exist' : undefined}
          >
            {showSunday ? 'Showing Sun' : 'Show Sun'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setImportOpen(true)}
          >
            <FileUp className="h-3.5 w-3.5" />
            Import from PDF / Image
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
          <Button type="button" size="sm" onClick={() => openAddForDay(1)}>
            <Plus />
            Add class
          </Button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback && (
        <div
          role={feedback.kind === 'error' ? 'alert' : 'status'}
          className={cn(
            'flex items-start gap-2 rounded-md border px-3 py-2 text-xs',
            feedback.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-700'
              : 'border-emerald-200 bg-emerald-50 text-emerald-800',
          )}
        >
          {feedback.kind === 'error' ? (
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          )}
          <span>{feedback.text}</span>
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

      {/* Weekly Day Columns (responsive grid: stacked on mobile, 6-7 cols on xl) */}
      {isLoading ? (
        <div className="flex min-h-[240px] items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading timetable...
        </div>
      ) : (
        <div
          className={cn(
            'grid gap-3 md:grid-cols-2 lg:grid-cols-3',
            showSunday ? 'xl:grid-cols-7' : 'xl:grid-cols-6',
          )}
        >
          {visibleDays.map((day) => {
            const daySlots = slotsByDay.get(day.value) ?? []
            return (
              <div
                key={day.value}
                className="flex min-h-[160px] flex-col rounded-lg border border-border bg-background"
              >
                <div className="flex items-center justify-between border-b border-border bg-muted/30 px-3 py-2">
                  <span className="text-xs font-semibold text-foreground">{day.short}</span>
                  <button
                    type="button"
                    onClick={() => openAddForDay(day.value)}
                    aria-label={`Add class on ${day.label}`}
                    className="rounded p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex-1 space-y-2 p-2">
                  {daySlots.length === 0 ? (
                    <p className="px-1 py-4 text-center text-[11px] text-muted-foreground">
                      No classes
                    </p>
                  ) : (
                    daySlots.map((slot) => {
                      const subject = subjectById.get(slot.subject_id)
                      const roomLabel = slot.room || subject?.default_room
                      const markedCount = markedCountBySlot.get(slot.id) ?? 0
                      const isBusy = busyId === slot.id

                      return (
                        <div
                          key={slot.id}
                          className="group relative rounded-md border border-border bg-background p-2.5 transition-colors hover:bg-muted/30"
                        >
                          <div className="flex items-start gap-2">
                            <span
                              className="mt-0.5 h-8 w-1 shrink-0 rounded-full"
                              style={{ backgroundColor: subject?.color_hex ?? '#5f6f81' }}
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex items-center justify-between gap-1">
                                <span className="truncate text-xs font-medium text-foreground">
                                  {subject?.short_code ?? 'Unknown'}
                                </span>
                                <Badge variant="outline" className="px-1 py-0 text-[10px]">
                                  {subject?.subject_type === 'practical' ? 'Lab' : 'T'}
                                </Badge>
                              </div>

                              <p className="text-[11px] tabular-nums text-muted-foreground">
                                {formatTime12h(slot.start_time)} – {formatTime12h(slot.end_time)}
                              </p>

                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] text-muted-foreground">
                                {roomLabel && (
                                  <span className="inline-flex items-center gap-0.5 truncate">
                                    <MapPin className="h-2.5 w-2.5 shrink-0" />
                                    {roomLabel}
                                  </span>
                                )}
                                {slot.weight > 1 && (
                                  <span className="font-medium tabular-nums text-foreground/80">
                                    {slot.weight}u
                                  </span>
                                )}
                                {markedCount > 0 && (
                                  <span
                                    title="This slot has marked attendance history"
                                    className="tabular-nums text-primary"
                                  >
                                    {markedCount} marked
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center justify-end gap-1 pt-1">
                                <button
                                  type="button"
                                  onClick={() => openEditSlot(slot)}
                                  aria-label={`Edit ${subject?.short_code ?? 'class'}`}
                                  disabled={isBusy}
                                  className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
                                >
                                  <Pencil className="h-3 w-3" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(slot)}
                                  aria-label={`Delete ${subject?.short_code ?? 'class'}`}
                                  disabled={isBusy}
                                  className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-destructive cursor-pointer"
                                >
                                  {isBusy ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-3 w-3" />
                                  )}
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}

      <TimetableSlotDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        activeSemester={activeSemester}
        subjects={activeSubjects}
        defaultDay={defaultDay}
        editingSlot={editingSlot}
        markedCount={editingSlot ? markedCountBySlot.get(editingSlot.id) ?? 0 : 0}
        onSubmit={handleSubmit}
      />

      <NonTeachingDatesDialog
        open={holidaysOpen}
        activeSemester={activeSemester}
        onClose={() => setHolidaysOpen(false)}
        onChanged={() => refreshTimetable()}
      />

      <TimetableImportModal
        open={importOpen}
        activeSemester={activeSemester}
        existingSubjects={subjects}
        existingSlots={slots}
        onClose={() => setImportOpen(false)}
        onApplied={async (message) => {
          await Promise.all([refreshSubjects(), refreshTimetable()])
          setFeedback({ kind: 'success', text: message })
        }}
      />
    </div>
  )
}
