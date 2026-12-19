import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateRecoveryBySessions,
  calculateRemainingPendingWeight,
  calculateSafeBunksBySessions,
  calculateSubjectStats,
  formatTruncatedPercentage,
  simulateSemesterEnd,
  type AttendanceSessionLike,
} from './calculator.ts'

function repeat(status: AttendanceSessionLike['status'], count: number, weight = 1): AttendanceSessionLike[] {
  return Array.from({ length: count }, () => ({ status, weight }))
}

describe('calculateSubjectStats', () => {
  it('handles zero conducted classes without NaN or false percentages', () => {
    const stats = calculateSubjectStats([], 75)
    assert.equal(stats.conductedUnits, 0)
    assert.equal(stats.percentage, null)
    assert.equal(stats.displayPercentage, '—')
    assert.equal(stats.status, 'no-classes')
    assert.equal(stats.safeBunks, 0)
    assert.equal(stats.mustAttend, 0)
  })

  it('excludes pending, cancelled, and rescheduled sessions completely', () => {
    const sessions: AttendanceSessionLike[] = [
      ...repeat('present', 3),
      ...repeat('absent', 1),
      ...repeat('pending', 5),
      ...repeat('cancelled', 4),
      ...repeat('rescheduled', 2),
    ]

    const stats = calculateSubjectStats(sessions, 75)
    assert.equal(stats.presentSessions, 3)
    assert.equal(stats.absentSessions, 1)
    assert.equal(stats.conductedSessions, 4)
    assert.equal(stats.pendingSessions, 5)
    assert.equal(stats.cancelledSessions, 4)
    assert.equal(stats.rescheduledSessions, 2)
    assert.equal(stats.percentage, 75)
    assert.equal(stats.displayPercentage, '75.0%')
    assert.equal(stats.isAtBoundary, true)
    assert.equal(stats.safeBunks, 0)
    assert.equal(stats.mustAttend, 0)
  })

  it('handles exact integer boundary precision (3/4 vs 14/19 vs 299/399)', () => {
    const exact75 = calculateSubjectStats([...repeat('present', 3), ...repeat('absent', 1)], 75)
    assert.equal(exact75.meetsTarget, true)
    assert.equal(exact75.isAtBoundary, true)
    assert.equal(exact75.status, 'on-track')
    assert.equal(exact75.safeBunks, 0)
    assert.equal(exact75.mustAttend, 0)

    const fourteenOfNineteen = calculateSubjectStats(
      [...repeat('present', 14), ...repeat('absent', 5)],
      75,
    )
    assert.equal(fourteenOfNineteen.meetsTarget, false)
    assert.equal(fourteenOfNineteen.status, 'below-target')
    assert.equal(fourteenOfNineteen.displayPercentage, '73.6%')
    // (14 + y) / (19 + y) >= 0.75 => 14 + y >= 14.25 + 0.75y => 0.25y >= 0.25 => y = 1
    assert.equal(fourteenOfNineteen.mustAttend, 1)

    // 299 / 399 = 74.937% must stay below 75% and never round up to 75.0%
    assert.equal(formatTruncatedPercentage(299, 399), '74.9%')
    const nearBoundary = calculateSubjectStats(
      [...repeat('present', 299), ...repeat('absent', 100)],
      75,
    )
    assert.equal(nearBoundary.meetsTarget, false)
    assert.equal(nearBoundary.displayPercentage, '74.9%')
    assert.equal(nearBoundary.mustAttend, 1)
  })

  it('calculates safe bunks accurately using exact integer math', () => {
    // 15 / 16 at 75%: (1500 - 1200) / 75 = 4 safe bunks => 15 / 20 = 75.0%
    const stats = calculateSubjectStats([...repeat('present', 15), ...repeat('absent', 1)], 75)
    assert.equal(stats.status, 'on-track')
    assert.equal(stats.safeBunks, 4)
    assert.equal(stats.mustAttend, 0)
  })

  it('calculates recovery accurately when below target', () => {
    // 10 / 16 (62.5%) at 75%: ceil((1200 - 1000) / 25) = 8 => 18 / 24 = 75.0%
    const stats = calculateSubjectStats([...repeat('present', 10), ...repeat('absent', 6)], 75)
    assert.equal(stats.status, 'below-target')
    assert.equal(stats.safeBunks, 0)
    assert.equal(stats.mustAttend, 8)
  })

  it('distinguishes sessions from attendance units for weighted labs (weight = 2)', () => {
    const sessions: AttendanceSessionLike[] = [
      { status: 'present', weight: 2 },
      { status: 'present', weight: 2 },
      { status: 'present', weight: 2 },
      { status: 'absent', weight: 2 },
      { status: 'pending', weight: 2 },
    ]

    const stats = calculateSubjectStats(sessions, 75)
    assert.equal(stats.presentSessions, 3)
    assert.equal(stats.absentSessions, 1)
    assert.equal(stats.conductedSessions, 4)
    assert.equal(stats.presentUnits, 6)
    assert.equal(stats.absentUnits, 2)
    assert.equal(stats.conductedUnits, 8)
    assert.equal(stats.pendingSessions, 1)
    assert.equal(stats.pendingUnits, 2)
    assert.equal(stats.percentage, 75)
    assert.equal(stats.safeBunks, 0)
  })

  it('handles 100% target edge cases cleanly (unreachable once an absence exists)', () => {
    const perfect = calculateSubjectStats(repeat('present', 5), 100)
    assert.equal(perfect.meetsTarget, true)
    assert.equal(perfect.safeBunks, 0)
    assert.equal(perfect.mustAttend, 0)

    const withOneAbsence = calculateSubjectStats(
      [...repeat('present', 5), ...repeat('absent', 1)],
      100,
    )
    assert.equal(withOneAbsence.meetsTarget, false)
    assert.equal(withOneAbsence.status, 'below-target')
    assert.equal(withOneAbsence.safeBunks, 0)
    assert.equal(withOneAbsence.mustAttend, null)
  })
})

describe('weight-aware upcoming session helpers', () => {
  it('computes remaining pending sessions and units separately', () => {
    const summary = calculateRemainingPendingWeight([
      { status: 'present', weight: 1 },
      { status: 'pending', weight: 1 },
      { status: 'pending', weight: 2 },
      { status: 'cancelled', weight: 2 },
    ])
    assert.deepEqual(summary, { pendingSessions: 2, pendingUnits: 3 })
  })

  it('computes safe bunks in whole upcoming sessions for mixed weights', () => {
    // 15 / 16 at 75% allows up to 4 units skipped.
    // Upcoming weights: [2, 1, 2] -> can skip first two sessions (3 units); skipping 3rd = 5 units (fails).
    const allowance = calculateSafeBunksBySessions(15, 16, 75, [2, 1, 2])
    assert.deepEqual(allowance, { sessionsCanSkip: 2, unitsCanSkip: 3 })
  })

  it('evaluates whether recovery is achievable with remaining semester sessions', () => {
    // 14 / 19 needs 1 unit -> achievable in 1 upcoming session of weight 2.
    const achievable = calculateRecoveryBySessions(14, 19, 75, [2, 1])
    assert.deepEqual(achievable, {
      sessionsNeeded: 1,
      unitsNeeded: 2,
      isAchievable: true,
      unitsAvailable: 3,
    })

    // 10 / 16 needs 8 units -> only 5 units remain -> not achievable.
    const unreachable = calculateRecoveryBySessions(10, 16, 75, [2, 1, 2])
    assert.deepEqual(unreachable, {
      sessionsNeeded: null,
      unitsNeeded: null,
      isAchievable: false,
      unitsAvailable: 5,
    })

    // 100% target with existing absence is never achievable.
    const impossible100 = calculateRecoveryBySessions(5, 6, 100, [1, 1, 1])
    assert.deepEqual(impossible100, {
      sessionsNeeded: null,
      unitsNeeded: null,
      isAchievable: false,
      unitsAvailable: 3,
    })
  })

  it('simulates semester-end scenarios accurately with mixed weights', () => {
    // Currently 10 / 16 (62.5%) at 75%. Remaining sessions: [2, 1, 1, 2] (6 units total).
    const attendAll = simulateSemesterEnd(10, 16, 75, [2, 1, 1, 2], 4)
    assert.equal(attendAll.projectedPresentUnits, 16)
    assert.equal(attendAll.projectedConductedUnits, 22)
    assert.equal(attendAll.displayProjectedPercentage, '72.7%')
    assert.equal(attendAll.meetsTarget, false)

    // Already 15 / 16 at 75%, remaining: [2, 1, 1]. Attend 1 (2 units), skip 2 (2 units) -> 17 / 20 = 85.0%
    const attendOne = simulateSemesterEnd(15, 16, 75, [2, 1, 1], 1)
    assert.equal(attendOne.attendedSessions, 1)
    assert.equal(attendOne.attendedUnits, 2)
    assert.equal(attendOne.skippedSessions, 2)
    assert.equal(attendOne.skippedUnits, 2)
    assert.equal(attendOne.displayProjectedPercentage, '85.0%')
    assert.equal(attendOne.meetsTarget, true)

    // Zero conducted and zero remaining -> stays "—", never 0.0%.
    const emptySim = simulateSemesterEnd(0, 0, 75, [], 0)
    assert.equal(emptySim.projectedPercentage, null)
    assert.equal(emptySim.displayProjectedPercentage, '—')
  })
})
