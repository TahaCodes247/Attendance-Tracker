export interface DayCancellationLike {
  id: string
  cancel_date: string
  reason: string
}

export interface GroupedNonTeachingRange {
  key: string
  startDate: string
  endDate: string
  reason: string
  dayCount: number
  ids: string[]
}

function nextIsoDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const date = new Date(y, (m || 1) - 1, (d || 1) + 1)
  const yy = date.getFullYear()
  const mm = String(date.getMonth() + 1).padStart(2, '0')
  const dd = String(date.getDate()).padStart(2, '0')
  return `${yy}-${mm}-${dd}`
}

/** Expands `[startIso, endIso]` clamped strictly inside `[minIso, maxIso]`. */
export function expandDateRangeClamped(
  startIso: string,
  endIso: string,
  minIso: string,
  maxIso: string,
): string[] {
  const start = startIso > minIso ? startIso : minIso
  const end = endIso < maxIso ? endIso : maxIso
  if (!start || !end || end < start) return []

  const dates: string[] = []
  for (let current = start; current <= end; current = nextIsoDay(current)) {
    dates.push(current)
  }
  return dates
}

/**
 * Groups consecutive calendar dates that share the same reason into readable ranges
 * (e.g., `1 Mar – 7 Mar 2027 · Mid-Sem Exams`).
 */
export function groupDayCancellations(
  rows: ReadonlyArray<DayCancellationLike>,
): GroupedNonTeachingRange[] {
  if (rows.length === 0) return []

  const sorted = [...rows].sort((a, b) => a.cancel_date.localeCompare(b.cancel_date))
  const groups: GroupedNonTeachingRange[] = []

  for (const row of sorted) {
    const cleanReason = row.reason.trim() || 'Holiday'
    const last = groups[groups.length - 1]

    if (
      last &&
      last.reason.toLowerCase() === cleanReason.toLowerCase() &&
      nextIsoDay(last.endDate) === row.cancel_date
    ) {
      last.endDate = row.cancel_date
      last.dayCount += 1
      last.ids.push(row.id)
      last.key = `${last.startDate}_${last.endDate}_${last.reason}`
    } else {
      groups.push({
        key: `${row.cancel_date}_${row.cancel_date}_${cleanReason}`,
        startDate: row.cancel_date,
        endDate: row.cancel_date,
        reason: cleanReason,
        dayCount: 1,
        ids: [row.id],
      })
    }
  }

  return groups
}
