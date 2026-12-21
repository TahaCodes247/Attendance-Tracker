import { stripSeconds } from '@/lib/dates'
import type { TimetableSlot } from '@/types/domain'

export interface PeriodRow {
  /** Stable unique ID for this period row. */
  key: string
  startTime: string
  endTime: string
  label?: string
}

export const DEFAULT_COLLEGE_PERIODS: PeriodRow[] = [
  { key: '08:00-08:50', startTime: '08:00', endTime: '08:50' },
  { key: '09:00-09:50', startTime: '09:00', endTime: '09:50' },
  { key: '10:00-10:50', startTime: '10:00', endTime: '10:50' },
  { key: '11:00-11:50', startTime: '11:00', endTime: '11:50' },
  { key: '12:00-12:50', startTime: '12:00', endTime: '12:50' },
  { key: '13:30-14:20', startTime: '13:30', endTime: '14:20' },
  { key: '14:30-15:20', startTime: '14:30', endTime: '15:20' },
  { key: '15:30-16:20', startTime: '15:30', endTime: '16:20' },
  { key: '16:30-17:20', startTime: '16:30', endTime: '17:20' },
]

function timeToMinutes(hhmm: string): number {
  const [h = '0', m = '0'] = stripSeconds(hhmm).split(':')
  return (Number.parseInt(h, 10) || 0) * 60 + (Number.parseInt(m, 10) || 0)
}

function minutesToTime(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, totalMinutes))
  const hh = Math.floor(clamped / 60)
  const mm = clamped % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

/**
 * Merges the user's editable semester periods with any saved `timetable_slots`
 * whose start_time doesn't yet have a matching row (so deleted default periods
 * stay deleted, while real DB slots are never hidden).
 */
export function mergePeriodsWithSlots(
  savedPeriods: ReadonlyArray<PeriodRow>,
  slots: ReadonlyArray<TimetableSlot>,
): PeriodRow[] {
  const byStart = new Map<string, PeriodRow>()

  for (const p of savedPeriods) {
    byStart.set(stripSeconds(p.startTime), {
      key: p.key || `${p.startTime}-${p.endTime}`,
      startTime: stripSeconds(p.startTime),
      endTime: stripSeconds(p.endTime),
      label: p.label,
    })
  }

  for (const slot of slots) {
    const start = stripSeconds(slot.start_time)
    const end = stripSeconds(slot.end_time)
    if (!byStart.has(start)) {
      byStart.set(start, { key: `${start}-${end}`, startTime: start, endTime: end })
    }
  }

  return Array.from(byStart.values()).sort(
    (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime),
  )
}

/**
 * Computes the next appended period window, auto-incrementing by 1 hour
 * from the previous period's end time.
 */
export function computeNextPeriodWindow(
  periods: ReadonlyArray<PeriodRow>,
): { startTime: string; endTime: string } {
  if (periods.length === 0) {
    return { startTime: '09:00', endTime: '10:00' }
  }
  const lastEndMin = timeToMinutes(periods[periods.length - 1].endTime)
  const nextStartMin = Math.min(22 * 60 + 59, lastEndMin)
  const nextEndMin = Math.min(23 * 60 + 59, nextStartMin + 60)
  return {
    startTime: minutesToTime(nextStartMin),
    endTime: minutesToTime(nextEndMin),
  }
}

/**
 * Computes how many consecutive period rows a saved slot spans visually
 * (e.g., a 10:00–12:50 continuous lab spans 3 rows: 10:00, 11:00, 12:00).
 */
export function computeSlotRowSpan(
  slot: TimetableSlot,
  periodRows: ReadonlyArray<PeriodRow>,
  startRowIndex: number,
): number {
  const slotEndMin = timeToMinutes(slot.end_time)
  let span = 1

  for (let i = startRowIndex + 1; i < periodRows.length; i += 1) {
    const nextStartMin = timeToMinutes(periodRows[i].startTime)
    if (nextStartMin < slotEndMin) {
      span += 1
    } else {
      break
    }
  }

  return span
}

/** Returns the end_time when spanning `spanCount` consecutive periods starting at `startRowIndex`. */
export function getEndTimeForSpan(
  periodRows: ReadonlyArray<PeriodRow>,
  startRowIndex: number,
  spanCount: number,
): string {
  const clampedEndIdx = Math.min(
    periodRows.length - 1,
    Math.max(startRowIndex, startRowIndex + spanCount - 1),
  )
  return periodRows[clampedEndIdx].endTime
}

/** Formats `HH:MM` compactly (e.g. `09:00` -> `9:00`). */
export function formatCompactTime(hhmm: string): string {
  const [h = '0', m = '00'] = stripSeconds(hhmm).split(':')
  const hour24 = Number.parseInt(h, 10) || 0
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  return `${hour12}:${m.padStart(2, '0')}`
}
