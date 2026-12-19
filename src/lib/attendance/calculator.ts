import type { SessionStatus } from '../../types/domain.ts'

export interface AttendanceSessionLike {
  status: SessionStatus
  /** Attendance units for this session (default 1 = session-based). */
  weight: number
}

export type AttendanceHealthStatus = 'no-classes' | 'on-track' | 'below-target'

export interface SubjectAttendanceStats {
  /** Number of class entries (ignores weight). */
  presentSessions: number
  absentSessions: number
  conductedSessions: number
  pendingSessions: number
  cancelledSessions: number
  rescheduledSessions: number

  /** Total attendance units (sum of weights). */
  presentUnits: number
  absentUnits: number
  conductedUnits: number
  pendingUnits: number

  /** Exact target percentage integer used for checks (e.g. 75). */
  targetPct: number
  /** Exact floating-point percentage for progress bars/charts, or null when conductedUnits === 0. */
  percentage: number | null
  /** Display-safe percentage string (never rounds 74.99% up to 75.0%). */
  displayPercentage: string

  /** True when conductedUnits === 0 or 100 * P >= p * C. */
  meetsTarget: boolean
  /** True when conductedUnits > 0 and 100 * P === p * C exactly. */
  isAtBoundary: boolean
  status: AttendanceHealthStatus

  /** Max consecutive future attendance units that can be skipped while staying >= targetPct. */
  safeBunks: number
  /**
   * Min consecutive future attendance units required to reach >= targetPct.
   * `null` means mathematically impossible (e.g. target is 100% with at least 1 absence).
   */
  mustAttend: number | null
}

export interface RemainingPendingSummary {
  pendingSessions: number
  pendingUnits: number
}

export interface SessionBunkAllowance {
  /** Whole upcoming sessions that can be skipped (in chronological order). */
  sessionsCanSkip: number
  /** Sum of weights of those skippable sessions. */
  unitsCanSkip: number
}

export interface SessionRecoveryPlan {
  /** Whole upcoming sessions required to attend (in chronological order), or null if unreachable. */
  sessionsNeeded: number | null
  /** Sum of weights of those sessions, or null if unreachable. */
  unitsNeeded: number | null
  /** True if targetPct can be met using the remaining upcoming sessions. */
  isAchievable: boolean
  /** Total attendance units available in remaining upcoming sessions. */
  unitsAvailable: number
}

function assertValidTargetPct(targetPct: number): number {
  if (!Number.isInteger(targetPct) || targetPct < 1 || targetPct > 100) {
    throw new RangeError(`targetPct must be an integer between 1 and 100 (received ${targetPct}).`)
  }
  return targetPct
}

function normalizeWeight(weight: number): number {
  if (!Number.isFinite(weight) || weight < 1) {
    throw new RangeError(`Session weight must be >= 1 (received ${weight}).`)
  }
  return Math.trunc(weight)
}

/**
 * Formats attendance percentage without misleadingly rounding up.
 * Example: 299 / 399 (74.937%) displays as "74.9%", never "75.0%".
 */
export function formatTruncatedPercentage(presentUnits: number, conductedUnits: number): string {
  if (conductedUnits === 0) return '—'
  const tenths = Math.floor((presentUnits * 1000) / conductedUnits)
  return `${(tenths / 10).toFixed(1)}%`
}

/**
 * Pure attendance calculation engine using exact integer math.
 *
 * Rules:
 * - Only `present` and `absent` count toward conducted classes (`C = P + A`).
 * - `pending`, `cancelled`, and `rescheduled` are completely excluded.
 * - Threshold checks use `100 * P >= p * C` (never rounded display strings).
 */
export function calculateSubjectStats(
  sessions: ReadonlyArray<AttendanceSessionLike>,
  targetPct: number,
): SubjectAttendanceStats {
  const p = assertValidTargetPct(targetPct)

  let presentSessions = 0
  let absentSessions = 0
  let pendingSessions = 0
  let cancelledSessions = 0
  let rescheduledSessions = 0

  let presentUnits = 0
  let absentUnits = 0
  let pendingUnits = 0

  for (const session of sessions) {
    const w = normalizeWeight(session.weight)

    switch (session.status) {
      case 'present':
        presentSessions += 1
        presentUnits += w
        break
      case 'absent':
        absentSessions += 1
        absentUnits += w
        break
      case 'pending':
        pendingSessions += 1
        pendingUnits += w
        break
      case 'cancelled':
        cancelledSessions += 1
        break
      case 'rescheduled':
        rescheduledSessions += 1
        break
    }
  }

  const conductedSessions = presentSessions + absentSessions
  const conductedUnits = presentUnits + absentUnits

  if (conductedUnits === 0) {
    return {
      presentSessions,
      absentSessions,
      conductedSessions,
      pendingSessions,
      cancelledSessions,
      rescheduledSessions,
      presentUnits,
      absentUnits,
      conductedUnits,
      pendingUnits,
      targetPct: p,
      percentage: null,
      displayPercentage: '—',
      meetsTarget: true,
      isAtBoundary: false,
      status: 'no-classes',
      safeBunks: 0,
      mustAttend: 0,
    }
  }

  const left = 100 * presentUnits
  const right = p * conductedUnits
  const meetsTarget = left >= right
  const isAtBoundary = left === right

  let safeBunks = 0
  let mustAttend: number | null = 0

  if (meetsTarget) {
    // Max x where 100 * P >= p * (C + x)  =>  x <= (100 * P - p * C) / p
    safeBunks = Math.floor((left - right) / p)
  } else if (p === 100) {
    // With even 1 missed unit, attending infinitely many classes can never reach 100%.
    mustAttend = null
  } else {
    // Min y where 100 * (P + y) >= p * (C + y)  =>  y >= (p * C - 100 * P) / (100 - p)
    const numerator = right - left
    const denominator = 100 - p
    mustAttend = Math.ceil(numerator / denominator)
  }

  return {
    presentSessions,
    absentSessions,
    conductedSessions,
    pendingSessions,
    cancelledSessions,
    rescheduledSessions,
    presentUnits,
    absentUnits,
    conductedUnits,
    pendingUnits,
    targetPct: p,
    percentage: (presentUnits * 100) / conductedUnits,
    displayPercentage: formatTruncatedPercentage(presentUnits, conductedUnits),
    meetsTarget,
    isAtBoundary,
    status: meetsTarget ? 'on-track' : 'below-target',
    safeBunks,
    mustAttend,
  }
}

/** Counts remaining pending sessions and their combined attendance units. */
export function calculateRemainingPendingWeight(
  sessions: ReadonlyArray<AttendanceSessionLike>,
): RemainingPendingSummary {
  let pendingSessions = 0
  let pendingUnits = 0

  for (const session of sessions) {
    if (session.status === 'pending') {
      pendingSessions += 1
      pendingUnits += normalizeWeight(session.weight)
    }
  }

  return { pendingSessions, pendingUnits }
}

/**
 * Weight-aware safe bunk allowance over upcoming scheduled sessions (in chronological order).
 * Distinguishes clearly between how many whole *sessions* and *attendance units* you can miss.
 */
export function calculateSafeBunksBySessions(
  presentUnits: number,
  conductedUnits: number,
  targetPct: number,
  upcomingWeights: ReadonlyArray<number>,
): SessionBunkAllowance {
  const p = assertValidTargetPct(targetPct)
  if (conductedUnits === 0 || 100 * presentUnits < p * conductedUnits) {
    return { sessionsCanSkip: 0, unitsCanSkip: 0 }
  }

  let skippedUnits = 0
  let sessionsCanSkip = 0

  for (const rawWeight of upcomingWeights) {
    const w = normalizeWeight(rawWeight)
    if (100 * presentUnits >= p * (conductedUnits + skippedUnits + w)) {
      skippedUnits += w
      sessionsCanSkip += 1
    } else {
      break
    }
  }

  return { sessionsCanSkip, unitsCanSkip: skippedUnits }
}

/**
 * Weight-aware recovery plan over upcoming scheduled sessions (in chronological order).
 * Reports whether recovery is achievable before semester end given the actual remaining schedule.
 */
export function calculateRecoveryBySessions(
  presentUnits: number,
  conductedUnits: number,
  targetPct: number,
  upcomingWeights: ReadonlyArray<number>,
): SessionRecoveryPlan {
  const p = assertValidTargetPct(targetPct)
  const unitsAvailable = upcomingWeights.reduce((sum, w) => sum + normalizeWeight(w), 0)

  if (conductedUnits === 0 || 100 * presentUnits >= p * conductedUnits) {
    return {
      sessionsNeeded: 0,
      unitsNeeded: 0,
      isAchievable: true,
      unitsAvailable,
    }
  }

  if (p === 100) {
    return {
      sessionsNeeded: null,
      unitsNeeded: null,
      isAchievable: false,
      unitsAvailable,
    }
  }

  let attendedUnits = 0
  let sessionsNeeded = 0

  for (const rawWeight of upcomingWeights) {
    const w = normalizeWeight(rawWeight)
    attendedUnits += w
    sessionsNeeded += 1

    if (100 * (presentUnits + attendedUnits) >= p * (conductedUnits + attendedUnits)) {
      return {
        sessionsNeeded,
        unitsNeeded: attendedUnits,
        isAchievable: true,
        unitsAvailable,
      }
    }
  }

  return {
    sessionsNeeded: null,
    unitsNeeded: null,
    isAchievable: false,
    unitsAvailable,
  }
}

export interface SemesterSimulationResult {
  totalRemainingSessions: number
  totalRemainingUnits: number
  attendedSessions: number
  attendedUnits: number
  skippedSessions: number
  skippedUnits: number
  projectedPresentUnits: number
  projectedConductedUnits: number
  projectedPercentage: number | null
  displayProjectedPercentage: string
  meetsTarget: boolean
}

/**
 * Simulates semester-end attendance assuming the student attends `attendSessionCount`
 * out of the remaining scheduled sessions (exact integer threshold check).
 */
export function simulateSemesterEnd(
  presentUnits: number,
  conductedUnits: number,
  targetPct: number,
  remainingWeights: ReadonlyArray<number>,
  attendSessionCount: number,
): SemesterSimulationResult {
  const p = assertValidTargetPct(targetPct)
  const weights = remainingWeights.map(normalizeWeight)
  const totalRemainingSessions = weights.length
  const totalRemainingUnits = weights.reduce((sum, w) => sum + w, 0)

  const clampedAttend = Math.max(0, Math.min(totalRemainingSessions, Math.trunc(attendSessionCount)))
  let attendedUnits = 0
  for (let i = 0; i < clampedAttend; i += 1) {
    attendedUnits += weights[i]
  }

  const skippedSessions = totalRemainingSessions - clampedAttend
  const skippedUnits = totalRemainingUnits - attendedUnits
  const projectedPresentUnits = presentUnits + attendedUnits
  const projectedConductedUnits = conductedUnits + totalRemainingUnits

  if (projectedConductedUnits === 0) {
    return {
      totalRemainingSessions,
      totalRemainingUnits,
      attendedSessions: clampedAttend,
      attendedUnits,
      skippedSessions,
      skippedUnits,
      projectedPresentUnits,
      projectedConductedUnits,
      projectedPercentage: null,
      displayProjectedPercentage: '—',
      meetsTarget: true,
    }
  }

  return {
    totalRemainingSessions,
    totalRemainingUnits,
    attendedSessions: clampedAttend,
    attendedUnits,
    skippedSessions,
    skippedUnits,
    projectedPresentUnits,
    projectedConductedUnits,
    projectedPercentage: (projectedPresentUnits * 100) / projectedConductedUnits,
    displayProjectedPercentage: formatTruncatedPercentage(
      projectedPresentUnits,
      projectedConductedUnits,
    ),
    meetsTarget: 100 * projectedPresentUnits >= p * projectedConductedUnits,
  }
}
