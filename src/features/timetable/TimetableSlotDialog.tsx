import { useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, Info, Loader2, Minus, Plus } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getTodayIsoDate, stripSeconds } from '@/lib/dates'
import {
  DAY_OF_WEEK_OPTIONS,
  type Semester,
  type Subject,
  type TimetableSlot,
  type TimetableSlotInput,
} from '@/types/domain'

interface TimetableSlotDialogProps {
  open: boolean
  onClose: () => void
  activeSemester: Semester
  subjects: Subject[]
  defaultDay: number
  editingSlot: TimetableSlot | null
  markedCount: number
  onSubmit: (
    input: TimetableSlotInput,
    editingSlot: TimetableSlot | null,
  ) => Promise<{ error: string | null }>
}

export function TimetableSlotDialog({
  open,
  onClose,
  activeSemester,
  subjects,
  defaultDay,
  editingSlot,
  markedCount,
  onSubmit,
}: TimetableSlotDialogProps) {
  const [subjectId, setSubjectId] = useState('')
  const [dayOfWeek, setDayOfWeek] = useState(defaultDay)
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('10:00')
  const [room, setRoom] = useState('')
  const [weight, setWeight] = useState(1)
  const [effectiveFrom, setEffectiveFrom] = useState(activeSemester.start_date)

  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setErrorMessage(null)

    if (editingSlot) {
      setSubjectId(editingSlot.subject_id)
      setDayOfWeek(editingSlot.day_of_week)
      setStartTime(stripSeconds(editingSlot.start_time))
      setEndTime(stripSeconds(editingSlot.end_time))
      setRoom(editingSlot.room ?? '')
      setWeight(editingSlot.weight)
      setEffectiveFrom(markedCount > 0 ? getTodayIsoDate() : editingSlot.effective_from)
    } else {
      const firstSubject = subjects[0]
      setSubjectId(firstSubject?.id ?? '')
      setDayOfWeek(defaultDay)
      setStartTime('09:00')
      setEndTime('10:00')
      setRoom('')
      setWeight(firstSubject?.default_weight ?? 1)
      setEffectiveFrom(activeSemester.start_date)
    }
  }, [activeSemester.start_date, defaultDay, editingSlot, markedCount, open, subjects])

  const selectedSubject = subjects.find((s) => s.id === subjectId)

  function handleSubjectChange(nextSubjectId: string) {
    setSubjectId(nextSubjectId)
    const subj = subjects.find((s) => s.id === nextSubjectId)
    if (subj && !editingSlot) {
      setWeight(subj.default_weight)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage(null)

    if (!subjectId) {
      setErrorMessage('Please select a subject.')
      return
    }

    if (!startTime || !endTime) {
      setErrorMessage('Please select both start and end times.')
      return
    }

    if (endTime <= startTime) {
      setErrorMessage('End time must be later than start time.')
      return
    }

    if (!Number.isInteger(weight) || weight < 1) {
      setErrorMessage('Attendance weight must be at least 1.')
      return
    }

    if (!effectiveFrom) {
      setErrorMessage('Please choose an effective start date.')
      return
    }

    setSubmitting(true)
    const result = await onSubmit(
      {
        subject_id: subjectId,
        day_of_week: dayOfWeek,
        start_time: startTime,
        end_time: endTime,
        room: room.trim() || null,
        weight,
        effective_from: effectiveFrom,
      },
      editingSlot,
    )
    setSubmitting(false)

    if (result.error) {
      setErrorMessage(result.error)
      return
    }

    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editingSlot ? 'Edit weekly class' : 'Add weekly class'}
      description={`Recurring blueprint rule for ${activeSemester.name}. Saving automatically generates upcoming class sessions without duplicates.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {editingSlot && markedCount > 0 && (
          <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2.5 text-xs leading-relaxed text-blue-900">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700" />
            <span>
              This slot already has <strong>{markedCount}</strong> marked class
              {markedCount === 1 ? '' : 'es'}. Past attendance records will be preserved — the old
              rule ends yesterday and your changes start from the effective date below.
            </span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Subject Picker */}
        <div className="space-y-1.5">
          <Label htmlFor="slot-subject">Subject</Label>
          <select
            id="slot-subject"
            value={subjectId}
            onChange={(e) => handleSubjectChange(e.target.value)}
            disabled={submitting}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            required
          >
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                [{subject.subject_type === 'practical' ? 'Lab' : 'Theory'}] {subject.short_code} —{' '}
                {subject.name}
              </option>
            ))}
          </select>
        </div>

        {/* Day of Week */}
        <div className="space-y-1.5">
          <Label htmlFor="slot-day">Day of week</Label>
          <select
            id="slot-day"
            value={dayOfWeek}
            onChange={(e) => setDayOfWeek(Number.parseInt(e.target.value, 10))}
            disabled={submitting}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {DAY_OF_WEEK_OPTIONS.map((day) => (
              <option key={day.value} value={day.value}>
                {day.label}
              </option>
            ))}
          </select>
        </div>

        {/* Start & End Time */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="slot-start-time">Start time</Label>
            <Input
              id="slot-start-time"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="slot-end-time">End time</Label>
            <Input
              id="slot-end-time"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              disabled={submitting}
              required
            />
          </div>
        </div>

        {/* Room Override & Effective Date */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="slot-room">Room override (optional)</Label>
            <Input
              id="slot-room"
              placeholder={selectedSubject?.default_room || 'e.g. Room 204'}
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="slot-effective-from">Effective from</Label>
            <Input
              id="slot-effective-from"
              type="date"
              min={activeSemester.start_date}
              max={activeSemester.end_date}
              value={effectiveFrom}
              onChange={(e) => setEffectiveFrom(e.target.value)}
              disabled={submitting}
              required
            />
          </div>
        </div>

        {/* Weight Stepper */}
        <div className="space-y-1.5">
          <Label htmlFor="slot-weight">Attendance units per class</Label>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label="Decrease weight"
              disabled={submitting || weight <= 1}
              onClick={() => setWeight((w) => Math.max(1, w - 1))}
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Input
              id="slot-weight"
              type="number"
              min={1}
              step={1}
              value={weight}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10)
                setWeight(Number.isNaN(parsed) || parsed < 1 ? 1 : parsed)
              }}
              className="h-8 w-20 text-center text-xs tabular-nums"
              disabled={submitting}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label="Increase weight"
              disabled={submitting}
              onClick={() => setWeight((w) => w + 1)}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
            <span className="text-[11px] text-muted-foreground">
              Defaults from subject ({selectedSubject?.default_weight ?? 1})
            </span>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting && <Loader2 className="animate-spin" />}
            {editingSlot ? 'Save changes' : 'Add to timetable'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
