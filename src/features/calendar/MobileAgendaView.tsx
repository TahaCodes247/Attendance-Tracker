import { useMemo } from 'react'
import { CalendarDays, CalendarOff, Check, Loader2, RotateCcw, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatDateShort, formatTime12h, getTodayIsoDate, parseIsoDate } from '@/lib/dates'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { CalendarSession } from '@/features/calendar/calendarUtils'
import type { SubjectAttendanceStats } from '@/lib/attendance/calculator'
import type { DayCancellation } from '@/types/domain'

interface MobileAgendaViewProps {
  allWeekDates: string[]
  selectedDate: string
  onSelectDate: (isoDate: string) => void
  sessions: CalendarSession[]
  dayCancellationByDate: Map<string, DayCancellation>
  statsBySubjectId: Map<string, SubjectAttendanceStats>
  savingSessionId: string | null
  onSelectSession: (session: CalendarSession) => void
  onQuickMark: (session: CalendarSession, nextStatus: 'present' | 'absent') => void
  onRequestCancelDay: (isoDate: string) => void
  onRestoreDay: (dayCancellation: DayCancellation) => void
}

export function MobileAgendaView({
  allWeekDates,
  selectedDate,
  onSelectDate,
  sessions,
  dayCancellationByDate,
  statsBySubjectId,
  savingSessionId,
  onSelectSession,
  onQuickMark,
  onRequestCancelDay,
  onRestoreDay,
}: MobileAgendaViewProps) {
  const todayIso = getTodayIsoDate()

  const dayMeta = useMemo(() => {
    const counts = new Map<string, { total: number; pendingPast: number }>()
    for (const d of allWeekDates) {
      counts.set(d, { total: 0, pendingPast: 0 })
    }
    for (const s of sessions) {
      const entry = counts.get(s.session_date)
      if (!entry) continue
      entry.total += 1
      if (s.status === 'pending' && s.session_date <= todayIso) {
        entry.pendingPast += 1
      }
    }
    return counts
  }, [allWeekDates, sessions, todayIso])

  const selectedSessions = useMemo(
    () => sessions.filter((s) => s.session_date === selectedDate),
    [selectedDate, sessions],
  )

  const dayCancel = dayCancellationByDate.get(selectedDate)
  const isFutureDay = selectedDate > todayIso

  return (
    <div className="space-y-4 md:hidden">
      {/* Compact Horizontal 7-Day Strip */}
      <div className="grid grid-cols-7 gap-1 rounded-lg border border-border bg-background p-1.5">
        {allWeekDates.map((isoDate) => {
          const d = parseIsoDate(isoDate)
          const weekdayLetter = d.toLocaleDateString(undefined, { weekday: 'narrow' })
          const dayNum = d.getDate()
          const isSelected = isoDate === selectedDate
          const isToday = isoDate === todayIso
          const meta = dayMeta.get(isoDate)

          return (
            <button
              key={isoDate}
              type="button"
              onClick={() => onSelectDate(isoDate)}
              className={cn(
                'flex flex-col items-center gap-1 rounded-md py-2 transition-colors cursor-pointer',
                isSelected
                  ? 'bg-primary text-primary-foreground'
                  : isToday
                    ? 'bg-primary/10 text-primary'
                    : 'text-foreground hover:bg-accent',
              )}
            >
              <span
                className={cn(
                  'text-[10px] font-medium uppercase',
                  isSelected ? 'text-primary-foreground/80' : 'text-muted-foreground',
                )}
              >
                {weekdayLetter}
              </span>
              <span className="text-sm font-semibold tabular-nums leading-none">{dayNum}</span>
              <span className="flex h-1.5 items-center justify-center">
                {meta && meta.pendingPast > 0 ? (
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      isSelected ? 'bg-amber-200' : 'bg-amber-500',
                    )}
                  />
                ) : meta && meta.total > 0 ? (
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      isSelected ? 'bg-primary-foreground/70' : 'bg-muted-foreground/40',
                    )}
                  />
                ) : null}
              </span>
            </button>
          )
        })}
      </div>

      {/* Selected Day Heading */}
      <div className="space-y-2 px-0.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              {parseIsoDate(selectedDate).toLocaleDateString(undefined, { weekday: 'long' })}
            </h2>
            <span className="text-xs text-muted-foreground">{formatDateShort(selectedDate)}</span>
          </div>

          {!dayCancel && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 gap-1 px-2 text-[11px] text-muted-foreground"
              onClick={() => onRequestCancelDay(selectedDate)}
            >
              <CalendarOff className="h-3.5 w-3.5" />
              Cancel day
            </Button>
          )}
        </div>

        {dayCancel && (
          <div className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
            <span className="truncate font-medium">Holiday / Cancelled: {dayCancel.reason}</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 shrink-0 gap-1 px-2 text-[11px] text-amber-900 hover:bg-amber-200/60 dark:text-amber-200 dark:hover:bg-amber-900/60"
              onClick={() => onRestoreDay(dayCancel)}
            >
              <RotateCcw className="h-3 w-3" />
              Restore
            </Button>
          </div>
        )}
      </div>

      {/* Chronological Agenda Cards */}
      {selectedSessions.length === 0 ? (
        <div className="flex min-h-[200px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-10 text-center">
          <CalendarDays className="mb-2 h-6 w-6 text-muted-foreground/70" strokeWidth={1.5} />
          <p className="text-sm font-medium text-foreground">No classes scheduled</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {dayCancel ? `Day marked cancelled: ${dayCancel.reason}` : 'Enjoy your free day.'}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {selectedSessions.map((session) => {
            const isInactive =
              session.status === 'cancelled' || session.status === 'rescheduled'
            const isPresent = session.status === 'present'
            const isAbsent = session.status === 'absent'
            const isSaving = savingSessionId === session.id
            const roomLabel = session.room || session.subject.default_room
            const stats = statsBySubjectId.get(session.subject_id)

            return (
              <div
                key={session.id}
                className={cn(
                  'overflow-hidden rounded-lg border bg-card transition-colors',
                  isPresent && 'border-emerald-200 bg-emerald-50/40 dark:border-emerald-900 dark:bg-emerald-950/40',
                  isAbsent && 'border-red-200 bg-red-50/40 dark:border-red-900 dark:bg-red-950/40',
                  isInactive && 'border-border bg-muted/40 opacity-75',
                  session.status === 'pending' && 'border-border',
                )}
              >
                {/* Tappable Main Body */}
                <button
                  type="button"
                  onClick={() => onSelectSession(session)}
                  className="flex w-full items-stretch text-left cursor-pointer"
                >
                  <span
                    className="w-1.5 shrink-0"
                    style={{
                      backgroundColor: isInactive ? '#9ca3af' : session.subject.color_hex,
                    }}
                    aria-hidden="true"
                  />

                  <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={cn(
                              'truncate text-sm font-semibold text-foreground',
                              isInactive && 'line-through text-muted-foreground',
                            )}
                          >
                            {session.subject.name}
                          </span>
                          <Badge variant="outline" className="px-1.5 py-0 text-[10px]">
                            {session.subject.subject_type === 'practical' ? 'Lab' : 'Theory'}
                          </Badge>
                        </div>
                        <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                          {formatTime12h(session.start_time)} – {formatTime12h(session.end_time)}
                          {roomLabel ? ` · ${roomLabel}` : ''}
                        </p>
                      </div>

                      {/* Right Status Pill / Live % */}
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        {isPresent && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-100/80 px-2 py-0.5 text-[11px] font-medium text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                            <Check className="h-3 w-3" /> Present
                          </span>
                        )}
                        {isAbsent && (
                          <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-100/80 px-2 py-0.5 text-[11px] font-medium text-red-700 dark:border-red-900 dark:bg-red-950/70 dark:text-red-300">
                            <X className="h-3 w-3" /> Absent
                          </span>
                        )}
                        {isInactive && (
                          <Badge variant="secondary" className="capitalize">
                            {session.status}
                          </Badge>
                        )}
                        {session.status === 'pending' && isFutureDay && (
                          <Badge variant="outline">Upcoming</Badge>
                        )}
                        {session.status === 'pending' && !isFutureDay && (
                          <Badge variant="warning">Pending</Badge>
                        )}

                        {stats && stats.percentage !== null && (
                          <span
                            className={cn(
                              'text-[11px] font-medium tabular-nums',
                              stats.meetsTarget ? 'text-muted-foreground' : 'text-red-600',
                            )}
                          >
                            {stats.displayPercentage}
                          </span>
                        )}
                      </div>
                    </div>

                    {isInactive && session.cancelled_reason && (
                      <p className="text-[11px] italic text-muted-foreground">
                        {session.cancelled_reason}
                      </p>
                    )}

                    {session.weight > 1 && (
                      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                        <span className="tabular-nums">{session.weight} attendance units</span>
                      </div>
                    )}
                  </div>
                </button>

                {/* Direct One-Tap Buttons on Past / Today Active Classes */}
                {!isInactive && !isFutureDay && (
                  <div className="grid grid-cols-2 gap-2 border-t border-border/70 bg-muted/20 px-3.5 py-2.5">
                    <Button
                      type="button"
                      size="sm"
                      variant={isPresent ? 'default' : 'outline'}
                      disabled={isSaving}
                      onClick={() => onQuickMark(session, 'present')}
                      className={cn(
                        'h-9',
                        isPresent && 'bg-emerald-600 text-white hover:bg-emerald-700',
                      )}
                    >
                      {isSaving && isPresent ? <Loader2 className="animate-spin" /> : <Check />}
                      Present
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant={isAbsent ? 'destructive' : 'outline'}
                      disabled={isSaving}
                      onClick={() => onQuickMark(session, 'absent')}
                      className="h-9"
                    >
                      {isSaving && isAbsent ? <Loader2 className="animate-spin" /> : <X />}
                      Absent
                    </Button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
