import { useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, Info, Loader2, Minus, Plus, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { stripSeconds } from '@/lib/dates'
import {
  getEndTimeForSpan,
  type PeriodRow,
} from '@/features/timetable/timetablePeriods'
import {
  DAY_OF_WEEK_OPTIONS,
  type Subject,
  type TimetableSlot,
  type TimetableSlotInput,
} from '@/types/domain'
import { cn } from '@/lib/utils'

interface QuickSlotEditDialogProps {
  slot: TimetableSlot | null
  subject: Subject | undefined
  periodRows: PeriodRow[]
  markedCount: number
  onClose: () => void
  onSave: (slot: TimetableSlot, input: TimetableSlotInput) => Promise<{ error: string | null }>
  onRemove: (slot: TimetableSlot) => Promise<{ error: string | null }>
}

export function QuickSlotEditDialog({
  slot,
  subject,
  periodRows,
  markedCount,
  onClose,
  onSave,
  onRemove,
}: QuickSlotEditDialogProps) {
  const [room, setRoom] = useState('')
  const [startTime, setStartTime] = useState('09:00')
  const [endTime, setEndTime] = useState('09:50')
  const [weight, setWeight] = useState(1)
  const [submitting, setSubmitting] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!slot) return
    setRoom(slot.room ?? '')
    setStartTime(stripSeconds(slot.start_time))
    setEndTime(stripSeconds(slot.end_time))
    setWeight(slot.weight)
    setErrorMessage(null)
  }, [slot])

  if (!slot) return null

  const dayLabel =
    DAY_OF_WEEK_OPTIONS.find((d) => d.value === slot.day_of_week)?.label ?? 'Day'
  const startRowIndex = periodRows.findIndex(
    (p) => p.startTime === stripSeconds(slot.start_time),
  )

  function applySpan(spanCount: number) {
    if (startRowIndex === -1) return
    const nextEnd = getEndTimeForSpan(periodRows, startRowIndex, spanCount)
    setEndTime(nextEnd)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!slot) return
    setErrorMessage(null)

    if (!startTime || !endTime || endTime <= startTime) {
      setErrorMessage('End time must be later than start time.')
      return
    }
    if (!Number.isInteger(weight) || weight < 1) {
      setErrorMessage('Attendance weight must be at least 1.')
      return
    }

    setSubmitting(true)
    const result = await onSave(slot, {
      subject_id: slot.subject_id,
      day_of_week: slot.day_of_week,
      start_time: startTime,
      end_time: endTime,
      room: room.trim() || null,
      weight,
      effective_from: slot.effective_from,
    })
    setSubmitting(false)

    if (result.error) {
      setErrorMessage(result.error)
      return
    }
    onClose()
  }

  async function handleRemove() {
    if (!slot) return
    setRemoving(true)
    setErrorMessage(null)
    const result = await onRemove(slot)
    setRemoving(false)
    if (result.error) {
      setErrorMessage(result.error)
      return
    }
    onClose()
  }

  return (
    <Dialog
      open={Boolean(slot)}
      onClose={onClose}
      title={`${subject?.short_code ?? 'Class'} · ${dayLabel}`}
      description={subject?.name}
      className="max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {markedCount > 0 && (
          <div className="flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700" />
            <span>
              This slot has <strong>{markedCount}</strong> marked class
              {markedCount === 1 ? '' : 'es'}. Past attendance history stays preserved.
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

        {/* Quick Period Span Pills (great for 2-hr / 3-hr continuous labs) */}
        {startRowIndex !== -1 && (
          <div className="space-y-1.5">
            <Label>Duration / Span</Label>
            <div className="flex flex-wrap gap-1.5">
              {[1, 2, 3].map((span) => {
                const maxAvailable = periodRows.length - startRowIndex
                if (span > maxAvailable) return null
                const targetEnd = getEndTimeForSpan(periodRows, startRowIndex, span)
                const isSelected = endTime === targetEnd
                return (
                  <button
                    key={span}
                    type="button"
                    onClick={() => applySpan(span)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                      isSelected
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {span} period{span === 1 ? '' : 's'}
                    <Badge variant="outline" className="px-1 py-0 text-[10px] tabular-nums">
                      until {targetEnd}
                    </Badge>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Room / Venue */}
        <div className="space-y-1.5">
          <Label htmlFor="quick-slot-room">Room / Venue</Label>
          <Input
            id="quick-slot-room"
            placeholder={subject?.default_room || 'e.g. 208, LH-1'}
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            disabled={submitting || removing}
          />
        </div>

        {/* Exact Times */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="quick-slot-start">Start time</Label>
            <Input
              id="quick-slot-start"
              type="time"
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              disabled={submitting || removing}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="quick-slot-end">End time</Label>
            <Input
              id="quick-slot-end"
              type="time"
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              disabled={submitting || removing}
            />
          </div>
        </div>

        {/* Weight Stepper */}
        <div className="space-y-1.5">
          <Label htmlFor="quick-slot-weight">Attendance units per class</Label>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              disabled={submitting || removing || weight <= 1}
              onClick={() => setWeight((w) => Math.max(1, w - 1))}
              aria-label="Decrease weight"
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Input
              id="quick-slot-weight"
              type="number"
              min={1}
              step={1}
              value={weight}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10)
                setWeight(Number.isNaN(parsed) || parsed < 1 ? 1 : parsed)
              }}
              className="h-8 w-20 text-center text-xs tabular-nums"
              disabled={submitting || removing}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              disabled={submitting || removing}
              onClick={() => setWeight((w) => w + 1)}
              aria-label="Increase weight"
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
            <span className="text-[11px] text-muted-foreground">Default 1 (session-based)</span>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="text-destructive hover:bg-red-50 hover:text-destructive"
            disabled={submitting || removing}
            onClick={() => void handleRemove()}
          >
            {removing ? <Loader2 className="animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            Remove
          </Button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" size="sm" disabled={submitting || removing}>
              {submitting && <Loader2 className="animate-spin" />}
              Save
            </Button>
          </div>
        </div>
      </form>
    </Dialog>
  )
}
