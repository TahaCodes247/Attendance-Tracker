import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  expandDateRangeClamped,
  groupDayCancellations,
} from './nonTeachingDates.ts'

describe('nonTeachingDates helpers', () => {
  it('expands and clamps a date range strictly inside semester boundaries', () => {
    const dates = expandDateRangeClamped(
      '2027-01-25',
      '2027-02-02',
      '2027-01-28',
      '2027-01-31',
    )
    assert.deepEqual(dates, ['2027-01-28', '2027-01-29', '2027-01-30', '2027-01-31'])

    const outside = expandDateRangeClamped(
      '2026-12-01',
      '2026-12-10',
      '2027-01-01',
      '2027-05-01',
    )
    assert.deepEqual(outside, [])
  })

  it('groups consecutive dates with the same reason into readable ranges', () => {
    const grouped = groupDayCancellations([
      { id: '1', cancel_date: '2027-01-26', reason: 'Republic Day' },
      { id: '2', cancel_date: '2027-03-01', reason: 'Mid-Sem Exams' },
      { id: '3', cancel_date: '2027-03-02', reason: 'Mid-Sem Exams' },
      { id: '4', cancel_date: '2027-03-03', reason: 'mid-sem exams' },
      { id: '5', cancel_date: '2027-03-05', reason: 'Mid-Sem Exams' },
      { id: '6', cancel_date: '2027-03-04', reason: 'Spring Break' },
    ])

    assert.equal(grouped.length, 4)
    assert.deepEqual(
      { start: grouped[0].startDate, end: grouped[0].endDate, count: grouped[0].dayCount },
      { start: '2027-01-26', end: '2027-01-26', count: 1 },
    )
    assert.deepEqual(
      { start: grouped[1].startDate, end: grouped[1].endDate, count: grouped[1].dayCount },
      { start: '2027-03-01', end: '2027-03-03', count: 3 },
    )
    assert.equal(grouped[2].reason, 'Spring Break')
    assert.equal(grouped[3].startDate, '2027-03-05')
  })
})
