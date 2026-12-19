import { useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, Info, Loader2, Minus, Plus } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getIsoDayOfWeek, getTodayIsoDate } from '@/lib/dates'
import type { ExtraClassInput } from '@/features/calendar/sessionMutations'
import type { DayCancellation, Semester, Subject } from '@/types/domain'

interface ExtraClassModalProps {
  open: boolean
  activeSemester: Semester
  subjects: Subject[]
  defaultDate?: string
  dayCancellationByDate: Map<string, DayCancellation>
  onClose: () => void
  onSubmit: (input: ExtraClassInput) => Promise<{ error: string | null }>
}

export function ExtraClassModal({
  open,
  activeSemester,
  subjects,
  defaultDate,
  dayCancellationByDate,
  onClose,
  onSubmit,
}: ExtraClassModalProps) {
  const [subjectId, setSubjectId] = useState('')
  const [sessionDate, setSessionDate] = useState(defaultDate ?? getTodayIsoDate())
  const [startTime, setStartTime] = useState('14:00')
  const [endTime, setEndTime] = useState('15:00')
  const [room, setRoom] = useState('')
  const [weight, setWeight] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setErrorMessage(null)
    const first = subjects[0]
    setSubjectId(first?.id ?? '')
    setSessionDate(defaultDate ?? getTodayIsoDate())
    setStartTime('14:00')
    setEndTime('15:00')
    setRoom('')
    setWeight(first?.default_weight ?? 1)
  }, [defaultDate, open, subjects])

  const selectedSubject = subjects.find((s) => s.id === subjectId)
  const isoDay = sessionDate ? getIsoDayOfWeek(sessionDate) : 1
  const isWeekend = isoDay === 6 || isoDay === 7
  const dayCancel = sessionDate ? dayCancellationByDate.get(sessionDate) : undefined

  function handleSubjectChange(nextId: string) {
    setSubjectId(nextId)
    const subj = subjects.find((s) => s.id === nextId)
    if (subj) {
      setWeight(subj.default_weight)
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage(null)

    if (!subjectId) {
      setErrorMessage('Please choose a subject.')
      return
    }
    if (!sessionDate) {
      setErrorMessage('Please select a date.')
      return
    }
    if (!startTime || !endTime || endTime <= startTime) {
      setErrorMessage('End time must be later than start time.')
      return
    }
    if (!Number.isInteger(weight) || weight < 1) {
      setErrorMessage('Attendance weight must be at least 1.')
      return
    }

    setSubmitting(true)
    const result = await onSubmit({
      subject_id: subjectId,
      session_date: sessionDate,
      start_time: startTime,
      end_time: endTime,
      room: room.trim() || null,
      weight,
    })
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
      title="Add extra class"
      description={`Schedule a one-off extra class in ${activeSemester.name} — works on weekdays, weekends, and holidays.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="extra-subject">Subject</Label>
          <select
            id="extra-subject"
            value={subjectId}
            onChange={(e) => handleSubjectChange(e.target.value)}
            disabled={submitting}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {subjects.map((subject) => (
              <option key={subject.id} value={subject.id}>
                [{subject.subject_type === 'practical' ? 'Lab' : 'Theory'}] {subject.short_code} —{' '}
                {subject.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="extra-date">Date</Label>
          <Input
            id="extra-date"
            type="date"
            value={sessionDate}
            onChange={(e) => setSessionDate(e.target.value)}
            disabled={submitting}
            required
          />
          {(isWeekend || dayCancel) && (
            <div className="flex items-start gap-1.5 pt-1 text-[11px] text-muted-foreground">
              <Info className="mt-0.5 h-3 w-3 shrink-0 text-primary" />
              <span>
                {dayCancel
                  ? `This date is marked as a holiday (${dayCancel.reason}). Extra classes still count normally.`
                  : 'Weekend extra class — the desktop calendar will expand automatically to show this day.'}
              </span>
            </div>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="extra-start">Start time</Label>
            <Input
              id="extra-start"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="extra-end">End time</Label>
            <Input
              id="extra-end"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              disabled={submitting}
              required
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="extra-room">Room (optional)</Label>
            <Input
              id="extra-room"
              placeholder={selectedSubject?.default_room || 'e.g. Room 301'}
              value={room}
              onChange={(e) => setRoom(e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="extra-weight">Attendance units</Label>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9"
                disabled={submitting || weight <= 1}
                onClick={() => setWeight((w) => Math.max(1, w - 1))}
                aria-label="Decrease weight"
              >
                <Minus className="h-3.5 w-3.5" />
              </Button>
              <Input
                id="extra-weight"
                type="number"
                min={1}
                step={1}
                value={weight}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10)
                  setWeight(Number.isNaN(parsed) || parsed < 1 ? 1 : parsed)
                }}
                className="h-9 text-center tabular-nums"
                disabled={submitting}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9"
                disabled={submitting}
                onClick={() => setWeight((w) => w + 1)}
                aria-label="Increase weight"
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? <Loader2 className="animate-spin" /> : <Plus />}
            Add extra class
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
