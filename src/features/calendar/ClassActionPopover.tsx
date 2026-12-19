import { useEffect, useState } from 'react'
import {
  AlertCircle,
  Ban,
  CalendarArrowUp,
  CalendarClock,
  Check,
  Clock,
  Loader2,
  MapPin,
  RotateCcw,
  X,
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { formatDateShort, formatTime12h, getTodayIsoDate } from '@/lib/dates'
import type { CalendarSession } from '@/features/calendar/calendarUtils'
import type { SubjectAttendanceStats } from '@/lib/attendance/calculator'

const CANCEL_PRESETS = ['Prof on leave', 'Cancelled by faculty', 'Lab closed']

interface ClassActionPopoverProps {
  session: CalendarSession | null
  stats: SubjectAttendanceStats | undefined
  isSaving: boolean
  onClose: () => void
  onMark: (session: CalendarSession, nextStatus: 'present' | 'absent' | 'pending') => void
  onCancelSession: (session: CalendarSession, reason: string) => Promise<void>
  onRestoreSession: (session: CalendarSession) => Promise<void>
  onRequestReschedule: (session: CalendarSession) => void
}

export function ClassActionPopover({
  session,
  stats,
  isSaving,
  onClose,
  onMark,
  onCancelSession,
  onRestoreSession,
  onRequestReschedule,
}: ClassActionPopoverProps) {
  const [showCancelForm, setShowCancelForm] = useState(false)
  const [cancelReason, setCancelReason] = useState('')

  useEffect(() => {
    setShowCancelForm(false)
    setCancelReason('')
  }, [session?.id])

  useEffect(() => {
    if (!session) return

    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', onKeyDown)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose, session])

  if (!session) return null

  const todayIso = getTodayIsoDate()
  const isFuture = session.session_date > todayIso
  const isCancelled = session.status === 'cancelled'
  const isRescheduled = session.status === 'rescheduled'
  const isInactive = isCancelled || isRescheduled
  const roomLabel = session.room || session.subject.default_room

  async function handleConfirmCancel() {
    if (!session) return
    await onCancelSession(session, cancelReason)
    setShowCancelForm(false)
    setCancelReason('')
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="class-popover-title"
    >
      {/* Subtle Backdrop */}
      <div
        className="fixed inset-0 bg-black/25 backdrop-blur-[1px]"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Responsive Sheet (Bottom drawer on mobile, compact card on desktop) */}
      <div className="relative z-10 max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-xl border border-border bg-background p-5 sm:rounded-lg">
        {/* Mobile grab handle */}
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-border sm:hidden" aria-hidden="true" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-2.5">
            <span
              className="mt-1 h-9 w-1 shrink-0 rounded-full"
              style={{
                backgroundColor: isInactive ? '#9ca3af' : session.subject.color_hex,
              }}
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-1">
              <h2
                id="class-popover-title"
                className={cn(
                  'text-base font-semibold leading-tight text-foreground',
                  isInactive && 'line-through text-muted-foreground',
                )}
              >
                {session.subject.name}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline" className="text-[11px]">
                  {session.subject.subject_type === 'practical' ? 'Practical / Lab' : 'Theory'}
                </Badge>
                <Badge variant="secondary" className="font-mono text-[11px]">
                  {session.subject.short_code}
                </Badge>
                {session.origin_type !== 'regular' && (
                  <Badge variant="default" className="capitalize text-[11px]">
                    {session.origin_type}
                  </Badge>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Class Metadata */}
        <div className="mt-4 space-y-2 rounded-md border border-border bg-muted/25 p-3 text-xs text-muted-foreground">
          <div className="flex items-center gap-2">
            <Clock className="h-3.5 w-3.5 shrink-0" />
            <span className="tabular-nums text-foreground">
              {formatDateShort(session.session_date)} · {formatTime12h(session.start_time)} –{' '}
              {formatTime12h(session.end_time)}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {roomLabel && (
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="h-3.5 w-3.5 shrink-0" />
                {roomLabel}
              </span>
            )}
            <span className="tabular-nums">
              Counts as <strong className="font-medium text-foreground">{session.weight}</strong>{' '}
              attendance {session.weight === 1 ? 'unit' : 'units'}
            </span>
          </div>
        </div>

        {/* Live Subject Attendance Summary */}
        {stats && (
          <div className="mt-3 flex items-center justify-between gap-3 rounded-md border border-border bg-background px-3.5 py-2.5">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                Current attendance
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {stats.presentUnits}/{stats.conductedUnits} units · Target {stats.targetPct}%
              </p>
            </div>

            <div className="text-right">
              <p
                className={cn(
                  'text-lg font-semibold tabular-nums leading-none',
                  stats.status === 'no-classes' && 'text-muted-foreground',
                  stats.status === 'on-track' && 'text-emerald-700',
                  stats.status === 'below-target' && 'text-red-600',
                )}
              >
                {stats.displayPercentage}
              </p>
              <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                {stats.status === 'no-classes'
                  ? 'No classes yet'
                  : stats.status === 'on-track'
                    ? stats.safeBunks > 0
                      ? `Safe to miss ${stats.safeBunks} unit${stats.safeBunks === 1 ? '' : 's'}`
                      : 'At target boundary'
                    : stats.mustAttend === null
                      ? '100% unreachable'
                      : `Attend next ${stats.mustAttend} unit${stats.mustAttend === 1 ? '' : 's'}`}
              </p>
            </div>
          </div>
        )}

        {/* Cancelled State */}
        {isCancelled && (
          <div className="mt-3 space-y-2.5">
            <div className="flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>
                This class is <strong className="font-medium text-foreground">cancelled</strong>
                {session.cancelled_reason ? ` (${session.cancelled_reason})` : ''}. It is completely
                excluded from attendance calculations.
              </span>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-full"
              disabled={isSaving}
              onClick={() => void onRestoreSession(session)}
            >
              {isSaving ? <Loader2 className="animate-spin" /> : <RotateCcw className="h-3.5 w-3.5" />}
              Restore to Pending
            </Button>
          </div>
        )}

        {/* Rescheduled State */}
        {isRescheduled && (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-border bg-muted/40 px-3 py-2.5 text-xs text-muted-foreground">
            <CalendarArrowUp className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              This slot was <strong className="font-medium text-foreground">rescheduled</strong>
              {session.cancelled_reason ? ` — ${session.cancelled_reason}` : ''}. Only the moved
              replacement class counts toward attendance.
            </span>
          </div>
        )}

        {/* Upcoming Notice */}
        {isFuture && !isInactive && (
          <div className="mt-3 flex items-start gap-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900">
            <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-blue-700" />
            <span>
              This is an <strong>upcoming</strong> class. Usually mark attendance after it ends, or
              cancel/reschedule it anytime if announced early.
            </span>
          </div>
        )}

        {/* Active Class Actions */}
        {!isInactive && (
          <div className="mt-4 space-y-2.5">
            <div className="grid grid-cols-2 gap-2.5">
              <Button
                type="button"
                size="lg"
                variant={session.status === 'present' ? 'default' : 'outline'}
                disabled={isSaving}
                onClick={() => onMark(session, 'present')}
                className={cn(
                  'h-11',
                  session.status === 'present' && 'bg-emerald-600 text-white hover:bg-emerald-700',
                )}
              >
                {isSaving ? <Loader2 className="animate-spin" /> : <Check />}
                Present
              </Button>
              <Button
                type="button"
                size="lg"
                variant={session.status === 'absent' ? 'destructive' : 'outline'}
                disabled={isSaving}
                onClick={() => onMark(session, 'absent')}
                className="h-11"
              >
                {isSaving ? <Loader2 className="animate-spin" /> : <X />}
                Absent
              </Button>
            </div>

            {/* Secondary Schedule Exception Actions */}
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSaving}
                onClick={() => setShowCancelForm((prev) => !prev)}
                className="text-muted-foreground hover:text-foreground"
              >
                <Ban className="h-3.5 w-3.5" />
                Cancel class
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isSaving}
                onClick={() => onRequestReschedule(session)}
                className="text-muted-foreground hover:text-foreground"
              >
                <CalendarArrowUp className="h-3.5 w-3.5" />
                Reschedule
              </Button>
            </div>

            {/* Inline Cancel Reason Form */}
            {showCancelForm && (
              <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
                <Input
                  placeholder="Reason (optional, e.g. Prof on leave)"
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  disabled={isSaving}
                  className="h-8 bg-background text-xs"
                />
                <div className="flex flex-wrap gap-1.5">
                  {CANCEL_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setCancelReason(preset)}
                      className="rounded border border-border bg-background px-1.5 py-0.5 text-[10px] text-muted-foreground hover:text-foreground cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={isSaving}
                    onClick={() => setShowCancelForm(false)}
                  >
                    Dismiss
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 text-xs"
                    disabled={isSaving}
                    onClick={() => void handleConfirmCancel()}
                  >
                    {isSaving && <Loader2 className="animate-spin" />}
                    Confirm cancel
                  </Button>
                </div>
              </div>
            )}

            {(session.status === 'present' || session.status === 'absent') && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isSaving}
                onClick={() => onMark(session, 'pending')}
                className="w-full text-muted-foreground"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset to Pending
              </Button>
            )}

            <p className="pt-0.5 text-center text-[11px] text-muted-foreground">
              Changes are automatically logged to your attendance modification history.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
