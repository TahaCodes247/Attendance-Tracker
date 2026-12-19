export interface ExistingDiffSlot {
  id: string
  subject_id: string
  day_of_week: number
  start_time: string
  end_time: string
  room: string | null
  weight: number
}

export interface IncomingDiffSlot {
  localId: string
  /** Existing `subject.id` OR deterministic new-subject key `new:CODE:type`. */
  subjectKey: string
  subjectLabel: string
  day_of_week: number
  start_time: string
  end_time: string
  room: string | null
  weight: number
}

export interface ChangedSlotPair {
  existing: ExistingDiffSlot
  incoming: IncomingDiffSlot
  existingLabel: string
  changes: string[]
}

export interface RemovedSlotItem {
  existing: ExistingDiffSlot
  existingLabel: string
}

export interface TimetableDiffResult {
  added: IncomingDiffSlot[]
  changed: ChangedSlotPair[]
  removed: RemovedSlotItem[]
  unchanged: Array<{ existing: ExistingDiffSlot; incoming: IncomingDiffSlot }>
}

export interface MatchableSubject {
  id: string
  name: string
  short_code: string
  subject_type: 'theory' | 'practical'
  is_archived: boolean
}

function normTime(t: string): string {
  return t.trim().slice(0, 5)
}

function normRoom(r: string | null): string {
  return (r ?? '').trim().toLowerCase()
}

function timeToMinutes(t: string): number {
  const [h = '0', m = '0'] = normTime(t).split(':')
  return (Number.parseInt(h, 10) || 0) * 60 + (Number.parseInt(m, 10) || 0)
}

function buildFieldChanges(a: ExistingDiffSlot, b: IncomingDiffSlot): string[] {
  const changes: string[] = []
  const aStart = normTime(a.start_time)
  const aEnd = normTime(a.end_time)
  const bStart = normTime(b.start_time)
  const bEnd = normTime(b.end_time)

  if (aStart !== bStart || aEnd !== bEnd) {
    changes.push(`Time: ${aStart}–${aEnd} → ${bStart}–${bEnd}`)
  }
  if (normRoom(a.room) !== normRoom(b.room)) {
    changes.push(`Room: ${a.room?.trim() || 'None'} → ${b.room?.trim() || 'None'}`)
  }
  if (a.weight !== b.weight) {
    changes.push(`Weight: ${a.weight} → ${b.weight}`)
  }
  return changes
}

/**
 * Compares reviewed uploaded timetable slots against the active semester's
 * current active `timetable_slots` so users can review every change before applying.
 */
export function computeTimetableDiff(
  existingSlots: ReadonlyArray<ExistingDiffSlot>,
  incomingSlots: ReadonlyArray<IncomingDiffSlot>,
  subjectLabelById: ReadonlyMap<string, string>,
): TimetableDiffResult {
  const usedExisting = new Set<string>()
  const usedIncoming = new Set<string>()

  const unchanged: Array<{ existing: ExistingDiffSlot; incoming: IncomingDiffSlot }> = []
  const changed: ChangedSlotPair[] = []

  // Pass 1: Exact matches (unchanged)
  for (const incoming of incomingSlots) {
    const exactMatch = existingSlots.find(
      (ex) =>
        !usedExisting.has(ex.id) &&
        ex.subject_id === incoming.subjectKey &&
        ex.day_of_week === incoming.day_of_week &&
        normTime(ex.start_time) === normTime(incoming.start_time) &&
        normTime(ex.end_time) === normTime(incoming.end_time) &&
        normRoom(ex.room) === normRoom(incoming.room) &&
        ex.weight === incoming.weight,
    )

    if (exactMatch) {
      usedExisting.add(exactMatch.id)
      usedIncoming.add(incoming.localId)
      unchanged.push({ existing: exactMatch, incoming })
    }
  }

  // Pass 2: Same subject & day with modified time, room, or weight -> changed
  const remainingIncoming = incomingSlots.filter((inc) => !usedIncoming.has(inc.localId))
  for (const incoming of remainingIncoming) {
    const candidates = existingSlots.filter(
      (ex) =>
        !usedExisting.has(ex.id) &&
        ex.subject_id === incoming.subjectKey &&
        ex.day_of_week === incoming.day_of_week,
    )

    if (candidates.length === 0) continue

    // Pick candidate with closest start time.
    const incStartMin = timeToMinutes(incoming.start_time)
    candidates.sort(
      (a, b) =>
        Math.abs(timeToMinutes(a.start_time) - incStartMin) -
        Math.abs(timeToMinutes(b.start_time) - incStartMin),
    )

    const best = candidates[0]
    usedExisting.add(best.id)
    usedIncoming.add(incoming.localId)
    changed.push({
      existing: best,
      incoming,
      existingLabel: subjectLabelById.get(best.subject_id) ?? incoming.subjectLabel,
      changes: buildFieldChanges(best, incoming),
    })
  }

  const added = incomingSlots.filter((inc) => !usedIncoming.has(inc.localId))
  const removed: RemovedSlotItem[] = existingSlots
    .filter((ex) => !usedExisting.has(ex.id))
    .map((existing) => ({
      existing,
      existingLabel: subjectLabelById.get(existing.subject_id) ?? 'Unknown',
    }))

  return { added, changed, removed, unchanged }
}

/**
 * Best-effort matcher to pre-link an AI-extracted subject to an existing
 * non-archived subject in the active semester (keeping Theory & Practical distinct).
 */
export function matchExtractedSubject(
  shortCode: string,
  subjectName: string,
  subjectType: 'theory' | 'practical',
  existingSubjects: ReadonlyArray<MatchableSubject>,
): MatchableSubject | null {
  const normCode = shortCode.trim().toUpperCase()
  const normName = subjectName.trim().toLowerCase()

  const sameType = existingSubjects.filter(
    (s) => !s.is_archived && s.subject_type === subjectType,
  )

  const codeMatch = sameType.find((s) => s.short_code.trim().toUpperCase() === normCode)
  if (codeMatch) return codeMatch

  const nameMatch = sameType.find((s) => s.name.trim().toLowerCase() === normName)
  if (nameMatch) return nameMatch

  return null
}

/** Deterministic key representing a new subject to be auto-created during import apply. */
export function buildNewSubjectKey(
  shortCode: string,
  subjectType: 'theory' | 'practical',
): string {
  return `new:${shortCode.trim().toUpperCase()}:${subjectType}`
}
