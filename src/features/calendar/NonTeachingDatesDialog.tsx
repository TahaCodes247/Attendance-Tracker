import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  AlertCircle,
  CalendarOff,
  CheckCircle2,
  Loader2,
  RotateCcw,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthContext'
import { usePendingCount } from '@/features/calendar/PendingCountContext'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { formatDateRange, formatDateShort, getTodayIsoDate } from '@/lib/dates'
import {
  groupDayCancellations,
  type GroupedNonTeachingRange,
} from '@/lib/attendance/nonTeachingDates'
import {
  countMarkedSessionsInRange,
  removeNonTeachingGroup,
  upsertNonTeachingRange,
} from '@/features/calendar/nonTeachingMutations'
import { cn } from '@/lib/utils'
import type { DayCancellation, Semester } from '@/types/domain'

type EntryMode = 'single' | 'range'

const SINGLE_PRESETS = ['Public Holiday', 'Republic Day', 'College Fest', 'Study Leave']
const RANGE_PRESETS = ['Mid-Sem Exams', 'Spring Break', 'Festival Break', 'Internal Assessments']

interface NonTeachingDatesDialogProps {
  open: boolean
  activeSemester: Semester
  onClose: () => void
  /** Called after adding or removing holidays so Calendar/Timetable/Analytics refresh immediately. */
  onChanged: () => void | Promise<void>
}

export function NonTeachingDatesDialog({
  open,
  activeSemester,
  onClose,
  onChanged,
}: NonTeachingDatesDialogProps) {
  const { user } = useAuth()
  const { refreshPendingCount } = usePendingCount()
  const [mode, setMode] = useState<EntryMode>('single')
  const [singleDate, setSingleDate] = useState(getTodayIsoDate())
  const [rangeStart, setRangeStart] = useState(getTodayIsoDate())
  const [rangeEnd, setRangeEnd] = useState(getTodayIsoDate())
  const [reason, setReason] = useState('')
  const [includeMarked, setIncludeMarked] = useState(false)
  const [markedInSelection, setMarkedInSelection] = useState(0)

  const [rows, setRows] = useState<DayCancellation[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [removingKey, setRemovingKey] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null)

  const loadRows = useCallback(async () => {
    if (!supabase || !user || !open) return
    setIsLoading(true)
    const { data, error } = await supabase
      .from('day_cancellations')
      .select('*')
      .eq('user_id', user.id)
      .eq('semester_id', activeSemester.id)
      .order('cancel_date', { ascending: true })

    if (error) {
      setFeedback({ kind: 'error', text: error.message })
    } else {
      setRows(data ?? [])
    }
    setIsLoading(false)
  }, [activeSemester.id, open, user])

  useEffect(() => {
    if (!open) return
    const today = getTodayIsoDate()
    const defaultDate =
      today >= activeSemester.start_date && today <= activeSemester.end_date
        ? today
        : activeSemester.start_date

    setSingleDate(defaultDate)
    setRangeStart(defaultDate)
    setRangeEnd(defaultDate)
    setReason('')
    setIncludeMarked(false)
    setFeedback(null)
    void loadRows()
  }, [activeSemester.end_date, activeSemester.start_date, loadRows, open])

  // Check if any already-marked Present/Absent sessions exist inside the selected date(s).
  useEffect(() => {
    if (!open || !user) return
    const sDate = mode === 'single' ? singleDate : rangeStart
    const eDate = mode === 'single' ? singleDate : rangeEnd
    if (!sDate || !eDate || eDate < sDate) {
      setMarkedInSelection(0)
      return
    }

    let cancelled = false
    void countMarkedSessionsInRange(user.id, activeSemester.id, sDate, eDate).then((count) => {
      if (!cancelled) {
        setMarkedInSelection(count)
        if (count === 0) setIncludeMarked(false)
      }
    })
    return () => {
      cancelled = true
    }
  }, [activeSemester.id, mode, open, rangeEnd, rangeStart, singleDate, user])

  const groupedRanges = useMemo(() => groupDayCancellations(rows), [rows])
  const presets = mode === 'single' ? SINGLE_PRESETS : RANGE_PRESETS

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!user) return
    setFeedback(null)

    const sDate = mode === 'single' ? singleDate : rangeStart
    const eDate = mode === 'single' ? singleDate : rangeEnd

    if (!sDate || !eDate) {
      setFeedback({ kind: 'error', text: 'Please select valid date(s).' })
      return
    }
    if (eDate < sDate) {
      setFeedback({ kind: 'error', text: 'End date cannot be earlier than start date.' })
      return
    }

    setSubmitting(true)
    const result = await upsertNonTeachingRange(
      user.id,
      activeSemester,
      sDate,
      eDate,
      reason.trim() || (mode === 'single' ? 'Holiday' : 'Exam Week / Break'),
      includeMarked,
    )
    setSubmitting(false)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    setReason('')
    setIncludeMarked(false)
    await loadRows()
    await onChanged()
    void refreshPendingCount()
    if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
  }

  async function handleRemoveGroup(group: GroupedNonTeachingRange) {
    if (!user) return
    setRemovingKey(group.key)
    setFeedback(null)
    const result = await removeNonTeachingGroup(user.id, activeSemester, group)
    setRemovingKey(null)

    if (result.error) {
      setFeedback({ kind: 'error', text: result.error })
      return
    }

    await loadRows()
    await onChanged()
    void refreshPendingCount()
    if (result.message) {
      setFeedback({ kind: 'success', text: result.message })
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Holidays & Exam Weeks"
      description={`Non-teaching dates for ${activeSemester.name} (${formatDateRange(activeSemester.start_date, activeSemester.end_date)}). Excluded from scheduled class generation and semester-end projections.`}
      className="max-w-xl"
    >
      <div className="space-y-5">
        {/* Entry Mode Toggle */}
        <div className="grid grid-cols-2 gap-1 rounded-md border border-border bg-muted/50 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('single')
              setFeedback(null)
            }}
            className={cn(
              'rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              mode === 'single'
                ? 'border border-border bg-background text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            Single Holiday
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('range')
              setFeedback(null)
            }}
            className={cn(
              'rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              mode === 'range'
                ? 'border border-border bg-background text-foreground'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            Date Range (Exam / Break)
          </button>
        </div>

        {/* Feedback */}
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

        {/* Add Form */}
        <form onSubmit={handleSubmit} className="space-y-3.5 rounded-md border border-border bg-muted/20 p-3.5">
          {mode === 'single' ? (
            <div className="space-y-1.5">
              <Label htmlFor="holiday-date">Date</Label>
              <Input
                id="holiday-date"
                type="date"
                min={activeSemester.start_date}
                max={activeSemester.end_date}
                value={singleDate}
                onChange={(e) => setSingleDate(e.target.value)}
                disabled={submitting}
                className="bg-background"
                required
              />
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="holiday-start">Start date</Label>
                <Input
                  id="holiday-start"
                  type="date"
                  min={activeSemester.start_date}
                  max={activeSemester.end_date}
                  value={rangeStart}
                  onChange={(e) => setRangeStart(e.target.value)}
                  disabled={submitting}
                  className="bg-background"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="holiday-end">End date</Label>
                <Input
                  id="holiday-end"
                  type="date"
                  min={activeSemester.start_date}
                  max={activeSemester.end_date}
                  value={rangeEnd}
                  onChange={(e) => setRangeEnd(e.target.value)}
                  disabled={submitting}
                  className="bg-background"
                  required
                />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="holiday-reason">Reason</Label>
            <Input
              id="holiday-reason"
              placeholder={mode === 'single' ? 'e.g. Republic Day' : 'e.g. Mid-Sem Exams'}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={submitting}
              className="bg-background"
            />
            <div className="flex flex-wrap gap-1.5 pt-0.5">
              {presets.map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setReason(preset)}
                  className="rounded border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  {preset}
                </button>
              ))}
            </div>
          </div>

          {markedInSelection > 0 && (
            <label className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-950 cursor-pointer">
              <input
                type="checkbox"
                checked={includeMarked}
                onChange={(e) => setIncludeMarked(e.target.checked)}
                className="mt-0.5 accent-primary"
              />
              <span>
                <strong>{markedInSelection}</strong> already-marked Present/Absent class
                {markedInSelection === 1 ? '' : 'es'} exist in this range. Leave unchecked to keep
                them untouched (only pending classes will be cancelled).
              </span>
            </label>
          )}

          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={submitting}>
              {submitting ? <Loader2 className="animate-spin" /> : <CalendarOff />}
              {mode === 'single' ? 'Add holiday' : 'Add date range'}
            </Button>
          </div>
        </form>

        {/* Grouped Existing Non-Teaching Ranges */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Scheduled non-teaching dates
            </h3>
            <span className="text-[11px] tabular-nums text-muted-foreground">
              {rows.length} day{rows.length === 1 ? '' : 's'}
            </span>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center rounded-md border border-border py-8 text-xs text-muted-foreground">
              <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
              Loading holidays...
            </div>
          ) : groupedRanges.length === 0 ? (
            <div className="rounded-md border border-dashed border-border px-4 py-6 text-center text-xs text-muted-foreground">
              No holidays or exam weeks added yet for this semester.
            </div>
          ) : (
            <div className="max-h-56 divide-y divide-border overflow-y-auto rounded-md border border-border bg-background">
              {groupedRanges.map((group) => {
                const isRemoving = removingKey === group.key
                const dateLabel =
                  group.dayCount === 1
                    ? formatDateShort(group.startDate)
                    : formatDateRange(group.startDate, group.endDate)

                return (
                  <div
                    key={group.key}
                    className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-medium text-foreground tabular-nums">
                          {dateLabel}
                        </span>
                        <Badge variant="outline" className="text-[10px]">
                          {group.reason}
                        </Badge>
                        {group.dayCount > 1 && (
                          <span className="text-[10px] tabular-nums text-muted-foreground">
                            ({group.dayCount} days)
                          </span>
                        )}
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
                      disabled={isRemoving}
                      onClick={() => void handleRemoveGroup(group)}
                    >
                      {isRemoving ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3 w-3" />
                      )}
                      Remove / Restore
                    </Button>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </Dialog>
  )
}
