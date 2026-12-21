import { stripSeconds } from '@/lib/dates'
import type { TimetableSlot } from '@/types/domain'

export interface PeriodRow {
  /** Unique key `HH:MM-HH:MM`. */
  key: string
  startTime: string
  endTime: string
  isCustom?: boolean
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

/**
 * Combines default college periods, user-added custom periods, and any existing
 * `timetable_slots` start times that don't yet have a matching row, sorted chronologically.
 */
export function buildPeriodRows(
  customPeriods: ReadonlyArray<PeriodRow>,
  slots: ReadonlyArray<TimetableSlot>,
): PeriodRow[] {
  const byKey = new Map<string, PeriodRow>()

  for (const p of DEFAULT_COLLEGE_PERIODS) {
    byKey.set(p.key, p)
  }
  for (const p of customPeriods) {
    byKey.set(p.key, { ...p, isCustom: true })
  }

  // Ensure any pre-existing saved slot starting at a non-default time still gets a visible row.
  const startTimesPresent = new Set<string>(
    Array.from(byKey.values()).map((p) => p.startTime),
  )

  for (const slot of slots) {
    const start = stripSeconds(slot.start_time)
    const end = stripSeconds(slot.end_time)
    if (!startTimesPresent.has(start)) {
      const key = `${start}-${end}`
      if (!byKey.has(key)) {
        byKey.set(key, { key, startTime: start, endTime: end, isCustom: true })
        startTimesPresent.add(start)
      }
    }
  }

  return Array.from(byKey.values()).sort(
    (a, b) => timeToMinutes(a.startTime) - timeToMinutes(b.startTime),
  )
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
