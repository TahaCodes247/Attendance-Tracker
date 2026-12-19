import { useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, ArrowRight, Info, Loader2 } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { addDaysIso, formatDateShort, formatTime12h, stripSeconds } from '@/lib/dates'
import type { CalendarSession } from '@/features/calendar/calendarUtils'
import type { RescheduleTargetInput } from '@/features/calendar/sessionMutations'

interface RescheduleDialogProps {
  session: CalendarSession | null
  onClose: () => void
  onConfirm: (
    session: CalendarSession,
    target: RescheduleTargetInput,
  ) => Promise<{ error: string | null }>
}

export function RescheduleDialog({ session, onClose, onConfirm }: RescheduleDialogProps) {
  const [targetDate, setTargetDate] = useState('')
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('10:00')
  const [room, setRoom] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!session) return
    setTargetDate(addDaysIso(session.session_date, 1))
    setStartTime(stripSeconds(session.start_time))
    setEndTime(stripSeconds(session.end_time))
    setRoom(session.room ?? '')
    setErrorMessage(null)
  }, [session])

  if (!session) return null

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!session) return
    setErrorMessage(null)

    if (!targetDate) {
      setErrorMessage('Please choose a new date.')
      return
    }
    if (!startTime || !endTime || endTime <= startTime) {
      setErrorMessage('End time must be later than start time.')
      return
    }

    setSubmitting(true)
    const result = await onConfirm(session, {
      session_date: targetDate,
      start_time: startTime,
      end_time: endTime,
      room: room.trim() || null,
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
      open={Boolean(session)}
      onClose={onClose}
      title={`Reschedule ${session.subject.short_code}`}
      description={`Originally ${formatDateShort(session.session_date)} · ${formatTime12h(session.start_time)} – ${formatTime12h(session.end_time)}`}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs leading-relaxed text-blue-900">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700" />
          <span>
            The original slot will be marked <strong>Moved</strong> and excluded from attendance
            math so this class is <strong>never counted twice</strong>. Attendance weight (
            {session.weight} {session.weight === 1 ? 'unit' : 'units'}) carries over automatically.
          </span>
        </div>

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
          <Label htmlFor="reschedule-date">New date</Label>
          <Input
            id="reschedule-date"
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
            disabled={submitting}
            required
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="reschedule-start">New start time</Label>
            <Input
              id="reschedule-start"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reschedule-end">New end time</Label>
            <Input
              id="reschedule-end"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              disabled={submitting}
              required
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="reschedule-room">Room override (optional)</Label>
          <Input
            id="reschedule-room"
            placeholder={session.subject.default_room || 'Same room'}
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            disabled={submitting}
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? <Loader2 className="animate-spin" /> : <ArrowRight />}
            Move class
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
