import { useEffect, useMemo, useState } from 'react'
import { CalendarOff, Check, Plus, RotateCcw, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { formatTime12h, getTodayIsoDate, parseIsoDate } from '@/lib/dates'
import {
  computeTimeGridBounds,
  layoutOverlappingSessions,
  type CalendarSession,
} from '@/features/calendar/calendarUtils'
import type { DayCancellation } from '@/types/domain'

const PIXELS_PER_HOUR = 60

interface DesktopWeekGridProps {
  visibleDates: string[]
  sessions: CalendarSession[]
  dayCancellationByDate: Map<string, DayCancellation>
  onSelectSession: (session: CalendarSession) => void
  onRequestCancelDay: (isoDate: string) => void
  onRestoreDay: (dayCancellation: DayCancellation) => void
  onRequestExtraClass: (isoDate: string) => void
}

function formatHourLabel(hour24: number): string {
  if (hour24 === 0 || hour24 === 24) return '12 AM'
  if (hour24 === 12) return '12 PM'
  return hour24 > 12 ? `${hour24 - 12} PM` : `${hour24} AM`
}

export function DesktopWeekGrid({
  visibleDates,
  sessions,
  dayCancellationByDate,
  onSelectSession,
  onRequestCancelDay,
  onRestoreDay,
  onRequestExtraClass,
}: DesktopWeekGridProps) {
  const todayIso = getTodayIsoDate()
  const [nowMinutes, setNowMinutes] = useState<number>(() => {
    const now = new Date()
    return now.getHours() * 60 + now.getMinutes()
  })

  // Refresh the current-time indicator line once per minute.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date()
      setNowMinutes(now.getHours() * 60 + now.getMinutes())
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const { startHour, endHour } = useMemo(() => computeTimeGridBounds(sessions), [sessions])
  const hours = useMemo(
    () => Array.from({ length: endHour - startHour }, (_, i) => startHour + i),
    [endHour, startHour],
  )
  const totalHeight = hours.length * PIXELS_PER_HOUR
  const startOffsetMinutes = startHour * 60

  const sessionsByDate = useMemo(() => {
    const map = new Map<string, CalendarSession[]>()
    for (const d of visibleDates) {
      map.set(d, [])
    }
    for (const s of sessions) {
      const list = map.get(s.session_date)
      if (list) list.push(s)
    }
    return map
  }, [sessions, visibleDates])

  const showNowLine =
    nowMinutes >= startHour * 60 && nowMinutes <= endHour * 60

  return (
    <div className="hidden overflow-hidden rounded-lg border border-border bg-background md:block">
      {/* Day Header Row */}
      <div className="flex border-b border-border bg-muted/20">
        {/* Time gutter spacer */}
        <div className="w-16 shrink-0 border-r border-border" />

        <div
          className="grid flex-1 divide-x divide-border"
          style={{ gridTemplateColumns: `repeat(${visibleDates.length}, minmax(0, 1fr))` }}
        >
          {visibleDates.map((isoDate) => {
            const d = parseIsoDate(isoDate)
            const weekdayShort = d.toLocaleDateString(undefined, { weekday: 'short' }).toUpperCase()
            const dayNum = d.getDate()
            const isToday = isoDate === todayIso
            const dayCancel = dayCancellationByDate.get(isoDate)

            return (
              <div
                key={isoDate}
                className="group/day flex flex-col items-center justify-between gap-1 px-2 py-2"
              >
                <div className="flex w-full items-start justify-between gap-1">
                  <button
                    type="button"
                    onClick={() => onRequestExtraClass(isoDate)}
                    title="Add extra class on this day"
                    aria-label={`Add extra class on ${isoDate}`}
                    className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover/day:opacity-100 focus-visible:opacity-100 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>

                  <div className="flex flex-col items-center gap-0.5">
                    <span
                      className={cn(
                        'text-[11px] font-medium tracking-wide',
                        isToday ? 'text-primary' : 'text-muted-foreground',
                      )}
                    >
                      {weekdayShort}
                    </span>
                    <span
                      className={cn(
                        'flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold tabular-nums',
                        isToday ? 'bg-primary text-primary-foreground' : 'text-foreground',
                      )}
                    >
                      {dayNum}
                    </span>
                  </div>

                  {!dayCancel ? (
                    <button
                      type="button"
                      onClick={() => onRequestCancelDay(isoDate)}
                      title="Cancel entire day / mark holiday"
                      aria-label={`Cancel day ${isoDate}`}
                      className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-accent hover:text-foreground group-hover/day:opacity-100 focus-visible:opacity-100 cursor-pointer"
                    >
                      <CalendarOff className="h-3.5 w-3.5" />
                    </button>
                  ) : (
                    <span className="w-[22px]" aria-hidden="true" />
                  )}
                </div>

                {dayCancel && (
                  <div className="mt-0.5 flex w-full items-center justify-between gap-1 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-900 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200">
                    <span title={dayCancel.reason} className="truncate font-medium">
                      {dayCancel.reason}
                    </span>
                    <button
                      type="button"
                      onClick={() => onRestoreDay(dayCancel)}
                      title="Restore cancelled day"
                      aria-label={`Restore ${isoDate}`}
                      className="shrink-0 rounded p-0.5 text-amber-800 hover:bg-amber-200/60 dark:text-amber-200 dark:hover:bg-amber-900/60 cursor-pointer"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      {/* Scrollable Time Grid Body */}
      <div className="relative flex max-h-[68vh] overflow-y-auto">
        {/* Left Hour Axis */}
        <div className="relative w-16 shrink-0 border-r border-border bg-background" style={{ height: totalHeight }}>
          {hours.map((hour, index) => (
            <div
              key={hour}
              className="absolute right-2 -translate-y-2 text-[10px] font-medium tabular-nums text-muted-foreground"
              style={{ top: index * PIXELS_PER_HOUR }}
            >
              {index === 0 ? '' : formatHourLabel(hour)}
            </div>
          ))}
        </div>

        {/* Day Columns */}
        <div
          className="relative grid flex-1 divide-x divide-border"
          style={{
            height: totalHeight,
            gridTemplateColumns: `repeat(${visibleDates.length}, minmax(0, 1fr))`,
          }}
        >
          {/* Horizontal hour grid lines spanning all columns */}
          {hours.map((hour, index) => (
            <div
              key={`line-${hour}`}
              className="pointer-events-none absolute inset-x-0 border-t border-border/70"
              style={{ top: index * PIXELS_PER_HOUR }}
            />
          ))}

          {visibleDates.map((isoDate) => {
            const isToday = isoDate === todayIso
            const positioned = layoutOverlappingSessions(sessionsByDate.get(isoDate) ?? [])
            const isFutureDay = isoDate > todayIso

            return (
              <div
                key={isoDate}
                className={cn('relative h-full', isToday && 'bg-primary/[0.015]')}
              >
                {/* Current-time indicator line */}
                {isToday && showNowLine && (
                  <div
                    className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                    style={{ top: nowMinutes - startOffsetMinutes }}
                  >
                    <span className="h-2.5 w-2.5 -ml-[5px] rounded-full bg-primary" />
                    <span className="h-[2px] flex-1 bg-primary" />
                  </div>
                )}

                {/* Proportional Class Blocks */}
                {positioned.map(({ session, startMinutes, endMinutes, columnIndex, columnCount }) => {
                  const topPx = startMinutes - startOffsetMinutes
                  const rawHeight = endMinutes - startMinutes
                  const heightPx = Math.max(40, rawHeight - 2)
                  const widthPct = 100 / columnCount
                  const leftPct = columnIndex * widthPct

                  const isInactive =
                    session.status === 'cancelled' || session.status === 'rescheduled'
                  const isPresent = session.status === 'present'
                  const isAbsent = session.status === 'absent'
                  const roomLabel = session.room || session.subject.default_room
                  const isCompact = heightPx < 58

                  return (
                    <button
                      key={session.id}
                      type="button"
                      onClick={() => onSelectSession(session)}
                      style={{
                        top: topPx + 1,
                        height: heightPx,
                        left: `calc(${leftPct}% + 3px)`,
                        width: `calc(${widthPct}% - 6px)`,
                      }}
                      className={cn(
                        'absolute z-10 flex overflow-hidden rounded-md border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer',
                        isPresent && 'border-emerald-200 bg-emerald-50/85 hover:bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/50 dark:hover:bg-emerald-950/70',
                        isAbsent && 'border-red-200 bg-red-50/85 hover:bg-red-50 dark:border-red-900 dark:bg-red-950/50 dark:hover:bg-red-950/70',
                        isInactive && 'border-border bg-muted/65 opacity-75 hover:opacity-95',
                        session.status === 'pending' &&
                          (isFutureDay
                            ? 'border-border bg-card hover:bg-accent/50'
                            : 'border-border bg-card hover:bg-accent/60'),
                      )}
                    >
                      {/* Subtle left subject color bar */}
                      <span
                        className="w-1 shrink-0"
                        style={{
                          backgroundColor: isInactive ? '#9ca3af' : session.subject.color_hex,
                        }}
                        aria-hidden="true"
                      />

                      <div className="flex min-w-0 flex-1 flex-col justify-start gap-0.5 px-2 py-1">
                        <div className="flex items-center justify-between gap-1">
                          <span
                            className={cn(
                              'truncate text-xs font-semibold leading-tight text-foreground',
                              isInactive && 'line-through text-muted-foreground',
                            )}
                          >
                            {session.subject.short_code}
                          </span>

                          <div className="flex items-center gap-1 shrink-0">
                            <span className="rounded border border-border/80 bg-background/80 px-1 text-[9px] font-medium leading-[14px] text-muted-foreground">
                              {session.subject.subject_type === 'practical' ? 'P' : 'T'}
                            </span>
                            {isPresent && (
                              <span
                                aria-label="Present"
                                className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-emerald-600 text-white"
                              >
                                <Check className="h-2.5 w-2.5" strokeWidth={3} />
                              </span>
                            )}
                            {isAbsent && (
                              <span
                                aria-label="Absent"
                                className="flex h-3.5 w-3.5 items-center justify-center rounded-full bg-red-600 text-white"
                              >
                                <X className="h-2.5 w-2.5" strokeWidth={3} />
                              </span>
                            )}
                          </div>
                        </div>

                        {!isCompact && (
                          <p className="truncate text-[10px] leading-tight tabular-nums text-muted-foreground">
                            {formatTime12h(session.start_time)} – {formatTime12h(session.end_time)}
                          </p>
                        )}

                        {!isCompact && heightPx >= 72 && roomLabel && (
                          <p className="truncate text-[10px] leading-tight text-muted-foreground">
                            {roomLabel}
                          </p>
                        )}

                        {isInactive && (
                          <p
                            title={session.cancelled_reason ?? undefined}
                            className="truncate text-[10px] italic leading-tight text-muted-foreground"
                          >
                            {session.status === 'rescheduled'
                              ? session.cancelled_reason || 'Moved'
                              : session.cancelled_reason || 'Cancelled'}
                          </p>
                        )}
                      </div>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
