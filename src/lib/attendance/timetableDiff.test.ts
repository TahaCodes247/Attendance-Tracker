import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import {
  buildNewSubjectKey,
  computeTimetableDiff,
  matchExtractedSubject,
  type ExistingDiffSlot,
  type IncomingDiffSlot,
} from './timetableDiff.ts'

describe('computeTimetableDiff', () => {
  it('classifies unchanged, changed, added, and removed slots accurately', () => {
    const existing: ExistingDiffSlot[] = [
      { id: 'e1', subject_id: 's1', day_of_week: 1, start_time: '09:00:00', end_time: '10:00:00', room: '204', weight: 1 },
      { id: 'e2', subject_id: 's2', day_of_week: 2, start_time: '11:00:00', end_time: '12:00:00', room: '301', weight: 1 },
      { id: 'e3', subject_id: 's3', day_of_week: 3, start_time: '14:00:00', end_time: '16:00:00', room: 'Lab 1', weight: 1 },
    ]

    const incoming: IncomingDiffSlot[] = [
      // Unchanged e1
      { localId: 'i1', subjectKey: 's1', subjectLabel: 'DSA', day_of_week: 1, start_time: '09:00', end_time: '10:00', room: '204', weight: 1 },
      // Changed e2 (time + room updated)
      { localId: 'i2', subjectKey: 's2', subjectLabel: 'DBMS', day_of_week: 2, start_time: '10:00', end_time: '11:00', room: '305', weight: 1 },
      // Added new subject lab on Friday
      { localId: 'i3', subjectKey: buildNewSubjectKey('OS-L', 'practical'), subjectLabel: 'OS-L', day_of_week: 5, start_time: '14:00', end_time: '16:00', room: 'Lab 2', weight: 1 },
    ]

    const labels = new Map([
      ['s1', 'DSA'],
      ['s2', 'DBMS'],
      ['s3', 'CN-L'],
    ])

    const diff = computeTimetableDiff(existing, incoming, labels)
    assert.equal(diff.unchanged.length, 1)
    assert.equal(diff.changed.length, 1)
    assert.equal(diff.added.length, 1)
    assert.equal(diff.removed.length, 1)
    assert.equal(diff.removed[0].existing.id, 'e3')
    assert.deepEqual(diff.changed[0].changes, [
      'Time: 11:00–12:00 → 10:00–11:00',
      'Room: 301 → 305',
    ])
  })

  it('matches extracted subjects strictly within the same Theory/Practical type', () => {
    const subjects = [
      { id: 't1', name: 'DBMS', short_code: 'DBMS', subject_type: 'theory' as const, is_archived: false },
      { id: 'p1', name: 'DBMS Lab', short_code: 'DBMS-L', subject_type: 'practical' as const, is_archived: false },
    ]

    assert.equal(matchExtractedSubject('DBMS', 'Database Systems', 'theory', subjects)?.id, 't1')
    assert.equal(matchExtractedSubject('DBMS', 'DBMS', 'practical', subjects), null)
    assert.equal(matchExtractedSubject('dbms-l', 'DBMS Lab', 'practical', subjects)?.id, 'p1')
  })
})
