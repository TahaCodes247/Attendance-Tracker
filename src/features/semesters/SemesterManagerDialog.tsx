import { useState, type FormEvent } from 'react'
import {
  AlertCircle,
  Check,
  Loader2,
  Minus,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react'
import { useSemesters } from '@/features/semesters/SemesterContext'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { addMonthsIso, formatDateRange, getTodayIsoDate } from '@/lib/dates'
import {
  DEFAULT_ATTENDANCE_PCT,
  MAX_ALLOWED_ATTENDANCE_PCT,
  MIN_ALLOWED_ATTENDANCE_PCT,
  type Semester,
} from '@/types/domain'

type PanelView = 'list' | 'create' | 'edit'

export function SemesterManagerDialog() {
  const {
    semesters,
    isManagerOpen,
    closeManager,
    createSemester,
    updateSemester,
    setActiveSemester,
    deleteSemester,
  } = useSemesters()

  const [view, setView] = useState<PanelView>('list')
  const [editingSemester, setEditingSemester] = useState<Semester | null>(null)

  const [name, setName] = useState('')
  const [startDate, setStartDate] = useState(getTodayIsoDate())
  const [endDate, setEndDate] = useState(addMonthsIso(getTodayIsoDate(), 4))
  const [minPct, setMinPct] = useState<number>(DEFAULT_ATTENDANCE_PCT)

  const [submitting, setSubmitting] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  function handleClose() {
    setView('list')
    setEditingSemester(null)
    setConfirmDeleteId(null)
    setErrorMessage(null)
    closeManager()
  }

  function startCreate() {
    const today = getTodayIsoDate()
    setName('')
    setStartDate(today)
    setEndDate(addMonthsIso(today, 4))
    setMinPct(DEFAULT_ATTENDANCE_PCT)
    setEditingSemester(null)
    setConfirmDeleteId(null)
    setErrorMessage(null)
    setView('create')
  }

  function startEdit(semester: Semester) {
    setName(semester.name)
    setStartDate(semester.start_date)
    setEndDate(semester.end_date)
    setMinPct(
      Math.min(
        MAX_ALLOWED_ATTENDANCE_PCT,
        Math.max(MIN_ALLOWED_ATTENDANCE_PCT, semester.min_attendance_pct),
      ),
    )
    setEditingSemester(semester)
    setConfirmDeleteId(null)
    setErrorMessage(null)
    setView('edit')
  }

  function adjustMinPct(delta: number) {
    setMinPct((prev) =>
      Math.min(MAX_ALLOWED_ATTENDANCE_PCT, Math.max(MIN_ALLOWED_ATTENDANCE_PCT, prev + delta)),
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage(null)

    if (!name.trim()) {
      setErrorMessage('Please enter a semester name.')
      return
    }

    if (!startDate || !endDate) {
      setErrorMessage('Please select both start and end dates.')
      return
    }

    if (endDate < startDate) {
      setErrorMessage('End date cannot be earlier than the start date.')
      return
    }

    if (
      !Number.isInteger(minPct) ||
      minPct < MIN_ALLOWED_ATTENDANCE_PCT ||
      minPct > MAX_ALLOWED_ATTENDANCE_PCT
    ) {
      setErrorMessage(
        `Minimum attendance must be a whole number between ${MIN_ALLOWED_ATTENDANCE_PCT}% and ${MAX_ALLOWED_ATTENDANCE_PCT}%.`,
      )
      return
    }

    setSubmitting(true)
    const payload = {
      name: name.trim(),
      start_date: startDate,
      end_date: endDate,
      min_attendance_pct: minPct,
    }

    const result =
      view === 'edit' && editingSemester
        ? await updateSemester(editingSemester.id, payload)
        : await createSemester(payload)
    setSubmitting(false)

    if (result.error) {
      setErrorMessage(result.error)
      return
    }

    setView('list')
    setEditingSemester(null)
  }

  async function handleActivate(id: string) {
    setBusyId(id)
    setErrorMessage(null)
    const result = await setActiveSemester(id)
    setBusyId(null)
    if (result.error) {
      setErrorMessage(result.error)
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id)
    setErrorMessage(null)
    const result = await deleteSemester(id)
    setBusyId(null)
    setConfirmDeleteId(null)
    if (result.error) {
      setErrorMessage(result.error)
    }
  }

  const effectiveView: PanelView =
    view === 'list' && semesters.length === 0 ? 'create' : view

  const dialogTitle =
    effectiveView === 'create'
      ? 'Create semester'
      : effectiveView === 'edit'
        ? 'Edit semester'
        : 'Manage semesters'

  const dialogDescription =
    effectiveView === 'list'
      ? 'Switch between semesters or edit their dates and default minimum attendance target.'
      : 'Each semester keeps its own completely isolated subjects, timetable, and attendance records.'

  return (
    <Dialog
      open={isManagerOpen}
      onClose={handleClose}
      title={dialogTitle}
      description={dialogDescription}
    >
      {errorMessage && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {effectiveView === 'list' ? (
        <div className="space-y-4">
          <div className="divide-y divide-border rounded-md border border-border">
            {semesters.map((semester) => {
              const isBusy = busyId === semester.id
              const isConfirmingDelete = confirmDeleteId === semester.id

              return (
                <div
                  key={semester.id}
                  className="flex flex-col gap-3 p-3.5 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {semester.name}
                      </span>
                      {semester.is_active && <Badge variant="default">Active</Badge>}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {formatDateRange(semester.start_date, semester.end_date)} · Target{' '}
                      <span className="tabular-nums font-medium text-foreground">
                        {semester.min_attendance_pct}%
                      </span>
                    </p>
                  </div>

                  {isConfirmingDelete ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => handleDelete(semester.id)}
                      >
                        {isBusy && <Loader2 className="animate-spin" />}
                        Confirm
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 shrink-0">
                      {!semester.is_active && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isBusy}
                          onClick={() => handleActivate(semester.id)}
                        >
                          {isBusy ? <Loader2 className="animate-spin" /> : <Check />}
                          Switch
                        </Button>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8"
                        aria-label={`Edit ${semester.name}`}
                        disabled={isBusy}
                        onClick={() => startEdit(semester)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-8 w-8 text-muted-foreground hover:text-destructive"
                        aria-label={`Delete ${semester.name}`}
                        disabled={isBusy}
                        onClick={() => setConfirmDeleteId(semester.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  )}
                </div>
              )
            })}
          </div>

          <div className="flex items-center justify-between pt-1">
            <Button type="button" variant="outline" size="sm" onClick={startCreate}>
              <Plus />
              New semester
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={handleClose}>
              Done
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="space-y-1.5">
            <Label htmlFor="semester-name">Semester name</Label>
            <Input
              id="semester-name"
              placeholder="e.g. Sem 2 — Spring 2027"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="semester-start">Start date</Label>
              <Input
                id="semester-start"
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                disabled={submitting}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="semester-end">Last Teaching Day</Label>
              <Input
                id="semester-end"
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                disabled={submitting}
                required
              />
            </div>
          </div>
          <p className="-mt-2 text-[11px] leading-relaxed text-muted-foreground">
            Set this to the last day of regular classes before end-semester exams begin so exam
            weeks aren&apos;t counted as missed classes.
          </p>

          <div className="space-y-1.5">
            <Label htmlFor="semester-min-pct">Minimum attendance target (%)</Label>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Decrease minimum attendance"
                disabled={submitting || minPct <= MIN_ALLOWED_ATTENDANCE_PCT}
                onClick={() => adjustMinPct(-1)}
              >
                <Minus className="h-3.5 w-3.5" />
              </Button>
              <Input
                id="semester-min-pct"
                type="number"
                min={MIN_ALLOWED_ATTENDANCE_PCT}
                max={MAX_ALLOWED_ATTENDANCE_PCT}
                step={1}
                value={minPct}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10)
                  if (Number.isNaN(parsed)) {
                    setMinPct(MIN_ALLOWED_ATTENDANCE_PCT)
                  } else {
                    setMinPct(parsed)
                  }
                }}
                disabled={submitting}
                className="w-24 text-center tabular-nums"
                required
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label="Increase minimum attendance"
                disabled={submitting || minPct >= MAX_ALLOWED_ATTENDANCE_PCT}
                onClick={() => adjustMinPct(1)}
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
              <span className="text-xs text-muted-foreground">
                Allowed: {MIN_ALLOWED_ATTENDANCE_PCT}%–{MAX_ALLOWED_ATTENDANCE_PCT}%
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            {semesters.length > 0 && (
              <Button
                type="button"
                variant="outline"
                disabled={submitting}
                onClick={() => {
                  setErrorMessage(null)
                  setView('list')
                }}
              >
                Back
              </Button>
            )}
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="animate-spin" />}
              {effectiveView === 'edit' ? 'Save changes' : 'Create semester'}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
