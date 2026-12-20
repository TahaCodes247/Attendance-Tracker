/**
 * Timezone-safe helpers for plain `YYYY-MM-DD` date strings and `HH:MM(:SS)` time strings.
 * Parsing year/month/day manually avoids UTC midnight shift bugs.
 */

export function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function toIsoDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getTodayIsoDate(): string {
  return toIsoDate(new Date())
}

export function addDaysIso(iso: string, days: number): string {
  const date = parseIsoDate(iso)
  date.setDate(date.getDate() + days)
  return toIsoDate(date)
}

export function addMonthsIso(iso: string, months: number): string {
  const date = parseIsoDate(iso)
  date.setMonth(date.getMonth() + months)
  return toIsoDate(date)
}

/** ISO weekday: 1 = Monday ... 7 = Sunday. */
export function getIsoDayOfWeek(iso: string): number {
  const jsDay = parseIsoDate(iso).getDay()
  return jsDay === 0 ? 7 : jsDay
}

export function clampDateRange(
  startIso: string,
  endIso: string,
  minIso: string,
  maxIso: string,
): { start: string; end: string } | null {
  const start = startIso > minIso ? startIso : minIso
  const end = endIso < maxIso ? endIso : maxIso
  if (end < start) return null
  return { start, end }
}

export function formatDateShort(iso: string): string {
  if (!iso) return ''
  const date = parseIsoDate(iso)
  return date.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
}

export function formatDateRange(startIso: string, endIso: string): string {
  if (!startIso || !endIso) return ''
  const start = parseIsoDate(startIso)
  const end = parseIsoDate(endIso)
  const sameYear = start.getFullYear() === end.getFullYear()
  const startText = start.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
  const endText = end.toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  return `${startText} – ${endText}`
}

/** Strips seconds from PostgreSQL `HH:MM:SS` strings for `<input type="time" />`. */
export function stripSeconds(timeStr: string): string {
  return timeStr.slice(0, 5)
}

/** Formats `HH:MM` or `HH:MM:SS` into clean 12-hour clock text like `9:30 AM`. */
export function formatTime12h(timeStr: string): string {
  const [rawHour = '0', rawMin = '00'] = timeStr.split(':')
  const hour24 = Number.parseInt(rawHour, 10)
  const minute = rawMin.padStart(2, '0')
  const suffix = hour24 >= 12 ? 'PM' : 'AM'
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12
  return `${hour12}:${minute} ${suffix}`
}

/** Ensures `HH:MM` converts to `HH:MM:00` for consistent PostgreSQL TIME storage. */
export function normalizeTimeForDb(timeStr: string): string {
  const parts = timeStr.trim().split(':')
  const hh = (parts[0] ?? '00').padStart(2, '0')
  const mm = (parts[1] ?? '00').padStart(2, '0')
  const ss = (parts[2] ?? '00').padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

/**
 * Builds a valid update payload for retiring a `timetable_slots` row without
 * violating `timetable_slots_valid_effective_dates` (`effective_until >= effective_from`).
 * If the slot hasn't started yet (`yesterday < effective_from`), deactivate it with
 * `effective_until = effective_from` instead of setting `effective_until = yesterday`.
 */
export function buildCloseSlotPayload(
  effectiveFrom: string,
  yesterdayIso: string,
): { is_active?: boolean; effective_until: string } {
  if (yesterdayIso < effectiveFrom) {
    return { is_active: false, effective_until: effectiveFrom }
  }
  return { effective_until: yesterdayIso }
}

/**
 * Computes constraint-safe `(effective_from, effective_until)` bounds for a new
 * `timetable_slots` row inside a semester.
 */
export function resolveSlotEffectiveDates(
  semesterStart: string,
  semesterEnd: string | null | undefined,
  preferredStart: string,
): { effective_from: string; effective_until: string | null } {
  const effective_from = preferredStart > semesterStart ? preferredStart : semesterStart
  const effective_until =
    semesterEnd && semesterEnd >= effective_from ? semesterEnd : null
  return { effective_from, effective_until }
}
