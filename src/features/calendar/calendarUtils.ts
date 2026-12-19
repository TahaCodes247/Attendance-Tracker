import { addDaysIso, parseIsoDate } from '@/lib/dates'
import type { ClassSession, Subject } from '@/types/domain'

export interface CalendarSession extends ClassSession {
  subject: Pick<
    Subject,
    | 'id'
    | 'name'
    | 'short_code'
    | 'subject_type'
    | 'color_hex'
    | 'min_attendance_pct'
    | 'default_room'
    | 'default_weight'
    | 'is_archived'
  >
}

export type WeekendViewMode = 'mon-fri' | 'mon-sat' | 'mon-sun'

export interface PositionedSession {
  session: CalendarSession
  startMinutes: number
  endMinutes: number
  columnIndex: number
  columnCount: number
}

/** Converts `HH:MM` or `HH:MM:SS` to minutes since midnight. */
export function parseTimeToMinutes(timeStr: string): number {
  const [rawHour = '0', rawMin = '0'] = timeStr.split(':')
  const hours = Number.parseInt(rawHour, 10) || 0
  const minutes = Number.parseInt(rawMin, 10) || 0
  return hours * 60 + minutes
}

/** Returns all 7 ISO dates (Monday..Sunday) for a week starting on `weekStartIso`. */
export function buildWeekDates(weekStartIso: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysIso(weekStartIso, i))
}

/** Formats a clean week header such as "Dec 14 – Dec 19, 2026". */
export function formatWeekHeading(startIso: string, endIso: string): string {
  const start = parseIsoDate(startIso)
  const end = parseIsoDate(endIso)
  const sameMonth =
    start.getFullYear() === end.getFullYear() && start.getMonth() === end.getMonth()
  const sameYear = start.getFullYear() === end.getFullYear()

  if (sameMonth) {
    const month = start.toLocaleDateString(undefined, { month: 'short' })
    return `${month} ${start.getDate()} – ${end.getDate()}, ${end.getFullYear()}`
  }

  const startText = start.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
  const endText = end.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  })
  return `${startText} – ${endText}`
}

/**
 * Determines which days to display on desktop:
 * Defaults to Mon–Fri, and automatically expands to Sat / Sun whenever weekend classes exist.
 */
export function getVisibleWeekDates(
  allWeekDates: string[],
  weekSessions: ReadonlyArray<CalendarSession>,
  mode: WeekendViewMode,
): string[] {
  const satDate = allWeekDates[5]
  const sunDate = allWeekDates[6]

  const hasSat = weekSessions.some((s) => s.session_date === satDate)
  const hasSun = weekSessions.some((s) => s.session_date === sunDate)

  if (mode === 'mon-sun' || hasSun) {
    return allWeekDates
  }
  if (mode === 'mon-sat' || hasSat) {
    return allWeekDates.slice(0, 6)
  }
  return allWeekDates.slice(0, 5)
}

/** Auto-ranges the vertical hourly axis around scheduled sessions (default 8 AM – 6 PM). */
export function computeTimeGridBounds(
  weekSessions: ReadonlyArray<CalendarSession>,
): { startHour: number; endHour: number } {
  let minHour = 8
  let maxHour = 18

  for (const session of weekSessions) {
    const sHour = Math.floor(parseTimeToMinutes(session.start_time) / 60)
    const eMin = parseTimeToMinutes(session.end_time)
    const eHour = Math.ceil(eMin / 60)
    if (sHour < minHour) minHour = sHour
    if (eHour > maxHour) maxHour = eHour
  }

  return {
    startHour: Math.max(0, minHour),
    endHour: Math.min(24, Math.max(minHour + 1, maxHour)),
  }
}

/**
 * Simple column-packing algorithm so overlapping sessions on the same day
 * render cleanly side-by-side instead of hiding behind one another.
 */
export function layoutOverlappingSessions(
  daySessions: ReadonlyArray<CalendarSession>,
): PositionedSession[] {
  if (daySessions.length === 0) return []

  const sorted = [...daySessions]
    .map((session) => ({
      session,
      startMinutes: parseTimeToMinutes(session.start_time),
      endMinutes: parseTimeToMinutes(session.end_time),
    }))
    .sort((a, b) => a.startMinutes - b.startMinutes || b.endMinutes - a.endMinutes)

  // Group overlapping items into clusters so each cluster calculates its own width.
  const positioned: PositionedSession[] = []
  let cluster: typeof sorted = []
  let clusterEnd = -1

  function flushCluster(items: typeof sorted) {
    if (items.length === 0) return
    const columnEndTimes: number[] = []
    const assignments: Array<{ item: (typeof sorted)[number]; col: number }> = []

    for (const item of items) {
      let assignedCol = columnEndTimes.findIndex((end) => end <= item.startMinutes)
      if (assignedCol === -1) {
        assignedCol = columnEndTimes.length
        columnEndTimes.push(item.endMinutes)
      } else {
        columnEndTimes[assignedCol] = item.endMinutes
      }
      assignments.push({ item, col: assignedCol })
    }

    const totalCols = Math.max(1, columnEndTimes.length)
    for (const { item, col } of assignments) {
      positioned.push({
        session: item.session,
        startMinutes: item.startMinutes,
        endMinutes: item.endMinutes,
        columnIndex: col,
        columnCount: totalCols,
      })
    }
  }

  for (const item of sorted) {
    if (cluster.length === 0 || item.startMinutes < clusterEnd) {
      cluster.push(item)
      clusterEnd = Math.max(clusterEnd, item.endMinutes)
    } else {
      flushCluster(cluster)
      cluster = [item]
      clusterEnd = item.endMinutes
    }
  }
  flushCluster(cluster)

  return positioned
}
