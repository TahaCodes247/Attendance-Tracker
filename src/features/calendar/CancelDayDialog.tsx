import { useEffect, useState, type FormEvent } from 'react'
import { AlertCircle, CalendarOff, Loader2 } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDateShort } from '@/lib/dates'

const REASON_PRESETS = ['Public Holiday', 'College Fest', 'Exam Prep', 'Weather Closure']

interface CancelDayDialogProps {
  open: boolean
  dateIso: string | null
  pendingCount: number
  markedCount: number
  onClose: () => void
  onConfirm: (dateIso: string, reason: string, includeMarked: boolean) => Promise<{ error: string | null }>
}

export function CancelDayDialog({
  open,
  dateIso,
  pendingCount,
  markedCount,
  onClose,
  onConfirm,
}: CancelDayDialogProps) {
  const [reason, setReason] = useState('Public Holiday')
  const [includeMarked, setIncludeMarked] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setReason('Public Holiday')
    setIncludeMarked(false)
    setErrorMessage(null)
  }, [open])

  if (!dateIso) return null

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!dateIso) return

    setSubmitting(true)
    setErrorMessage(null)
    const result = await onConfirm(dateIso, reason, includeMarked)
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
      title={`Cancel ${formatDateShort(dateIso)}`}
      description="Mark this entire day as a holiday or closure. Cancelled classes are excluded from attendance math, and you can restore the day anytime."
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <div className="space-y-2">
          <Label htmlFor="cancel-day-reason">Reason</Label>
          <Input
            id="cancel-day-reason"
            placeholder="e.g. Diwali Holiday, Strike, College Fest"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            disabled={submitting}
          />
          <div className="flex flex-wrap gap-1.5">
            {REASON_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => setReason(preset)}
                className="rounded-md border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-muted-foreground hover:bg-accent hover:text-foreground cursor-pointer"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        {markedCount > 0 ? (
          <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs text-amber-950">
            <p className="font-medium">
              {markedCount} class{markedCount === 1 ? ' is' : 'es are'} already marked Present or Absent on this day.
            </p>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="radio"
                name="cancel-scope"
                checked={!includeMarked}
                onChange={() => setIncludeMarked(false)}
                className="mt-0.5 accent-primary"
              />
              <span>
                Cancel only remaining <strong>{pendingCount} pending</strong> class
                {pendingCount === 1 ? '' : 'es'} (keep {markedCount} already marked)
              </span>
            </label>
            <label className="flex items-start gap-2 cursor-pointer">
              <input
                type="radio"
                name="cancel-scope"
                checked={includeMarked}
                onChange={() => setIncludeMarked(true)}
                className="mt-0.5 accent-primary"
              />
              <span>
                Cancel <strong>all active classes</strong> including the {markedCount} already marked
              </span>
            </label>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            {pendingCount > 0
              ? `${pendingCount} pending class${pendingCount === 1 ? '' : 'es'} on this day will be marked cancelled. Any class cancelled individually earlier stays unaffected.`
              : 'No pending classes are currently scheduled on this day, and any future slots generated for this date will automatically start cancelled.'}
          </p>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Back
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting ? <Loader2 className="animate-spin" /> : <CalendarOff />}
            Cancel day
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
