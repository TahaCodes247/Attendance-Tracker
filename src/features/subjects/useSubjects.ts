import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthContext'
import type { Subject, SubjectInput } from '@/types/domain'

interface SubjectActionResult {
  error: string | null
  subject?: Subject
}

export interface SubjectUsageCounts {
  slotCount: number
  markedSessionCount: number
}

export function useSubjects(semesterId: string | null) {
  const { user } = useAuth()
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)

  const refreshSubjects = useCallback(async () => {
    if (!supabase || !user || !semesterId) {
      setSubjects([])
      setError(null)
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError(null)

    const { data, error: fetchError } = await supabase
      .from('subjects')
      .select('*')
      .eq('user_id', user.id)
      .eq('semester_id', semesterId)
      .order('is_archived', { ascending: true })
      .order('name', { ascending: true })

    if (fetchError) {
      setError(fetchError.message)
      setIsLoading(false)
      return
    }

    setSubjects(data ?? [])
    setIsLoading(false)
  }, [semesterId, user])

  useEffect(() => {
    // Clear immediately when switching semesters so data from the old semester never flashes.
    setSubjects([])
    void refreshSubjects()
  }, [refreshSubjects])

  const createSubject = useCallback(
    async (input: SubjectInput): Promise<SubjectActionResult> => {
      if (!supabase || !user || !semesterId) {
        return { error: 'Please select an active semester first.' }
      }

      const { data, error: insertError } = await supabase
        .from('subjects')
        .insert({
          user_id: user.id,
          semester_id: semesterId,
          name: input.name.trim(),
          short_code: input.short_code.trim().toUpperCase(),
          subject_type: input.subject_type,
          color_hex: input.color_hex,
          min_attendance_pct: input.min_attendance_pct,
          default_weight: input.default_weight,
          default_room: input.default_room?.trim() || null,
          teacher_name: input.teacher_name?.trim() || null,
          paired_subject_id: input.paired_subject_id || null,
        })
        .select('*')
        .single()

      if (insertError) {
        return { error: insertError.message }
      }

      await refreshSubjects()
      return { error: null, subject: data }
    },
    [refreshSubjects, semesterId, user],
  )

  const updateSubject = useCallback(
    async (id: string, input: SubjectInput): Promise<SubjectActionResult> => {
      if (!supabase || !user || !semesterId) {
        return { error: 'Please select an active semester first.' }
      }

      const { data, error: updateError } = await supabase
        .from('subjects')
        .update({
          name: input.name.trim(),
          short_code: input.short_code.trim().toUpperCase(),
          subject_type: input.subject_type,
          color_hex: input.color_hex,
          min_attendance_pct: input.min_attendance_pct,
          default_weight: input.default_weight,
          default_room: input.default_room?.trim() || null,
          teacher_name: input.teacher_name?.trim() || null,
          paired_subject_id: input.paired_subject_id || null,
        })
        .eq('id', id)
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .select('*')
        .single()

      if (updateError) {
        return { error: updateError.message }
      }

      await refreshSubjects()
      return { error: null, subject: data }
    },
    [refreshSubjects, semesterId, user],
  )

  const toggleArchiveSubject = useCallback(
    async (subject: Subject): Promise<{ error: string | null }> => {
      if (!supabase || !user || !semesterId) {
        return { error: 'Please select an active semester first.' }
      }

      const { error: updateError } = await supabase
        .from('subjects')
        .update({ is_archived: !subject.is_archived })
        .eq('id', subject.id)
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)

      if (updateError) {
        return { error: updateError.message }
      }

      await refreshSubjects()
      return { error: null }
    },
    [refreshSubjects, semesterId, user],
  )

  const getSubjectUsageCounts = useCallback(
    async (subjectId: string): Promise<SubjectUsageCounts> => {
      if (!supabase || !user) {
        return { slotCount: 0, markedSessionCount: 0 }
      }

      const [slotsRes, markedRes] = await Promise.all([
        supabase
          .from('timetable_slots')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('subject_id', subjectId)
          .eq('is_active', true),
        supabase
          .from('class_sessions')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .eq('subject_id', subjectId)
          .in('status', ['present', 'absent']),
      ])

      return {
        slotCount: slotsRes.count ?? 0,
        markedSessionCount: markedRes.count ?? 0,
      }
    },
    [user],
  )

  const deleteSubject = useCallback(
    async (subjectId: string): Promise<{ error: string | null }> => {
      if (!supabase || !user || !semesterId) {
        return { error: 'Please select an active semester first.' }
      }

      // `timetable_slots`, `class_sessions`, and `attendance_audit_logs` use ON DELETE CASCADE
      // on `subjects.id`, so removing the subject row cascades cleanly without FK errors.
      const { error: deleteError } = await supabase
        .from('subjects')
        .delete()
        .eq('id', subjectId)
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)

      if (deleteError) {
        return { error: deleteError.message }
      }

      setSubjects((prev) => prev.filter((s) => s.id !== subjectId))
      return { error: null }
    },
    [semesterId, user],
  )

  const getBatchSubjectUsageCounts = useCallback(
    async (subjectIds: string[]): Promise<SubjectUsageCounts> => {
      if (!supabase || !user || subjectIds.length === 0) {
        return { slotCount: 0, markedSessionCount: 0 }
      }

      const [slotsRes, markedRes] = await Promise.all([
        supabase
          .from('timetable_slots')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .in('subject_id', subjectIds)
          .eq('is_active', true),
        supabase
          .from('class_sessions')
          .select('id', { count: 'exact', head: true })
          .eq('user_id', user.id)
          .in('subject_id', subjectIds)
          .in('status', ['present', 'absent']),
      ])

      return {
        slotCount: slotsRes.count ?? 0,
        markedSessionCount: markedRes.count ?? 0,
      }
    },
    [user],
  )

  const deleteSubjectsBatch = useCallback(
    async (subjectIds: string[]): Promise<{ error: string | null }> => {
      if (!supabase || !user || !semesterId) {
        return { error: 'Please select an active semester first.' }
      }
      if (subjectIds.length === 0) {
        return { error: null }
      }

      // Explicitly remove timetable_slots first, then delete the selected subjects
      // (`class_sessions` and `attendance_audit_logs` cascade cleanly in Postgres).
      const { error: slotsError } = await supabase
        .from('timetable_slots')
        .delete()
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .in('subject_id', subjectIds)

      if (slotsError) {
        return { error: slotsError.message }
      }

      const { error: subjectsError } = await supabase
        .from('subjects')
        .delete()
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .in('id', subjectIds)

      if (subjectsError) {
        return { error: subjectsError.message }
      }

      const deletedSet = new Set(subjectIds)
      setSubjects((prev) => prev.filter((s) => !deletedSet.has(s.id)))
      return { error: null }
    },
    [semesterId, user],
  )

  const archiveSubjectsBatch = useCallback(
    async (subjectIds: string[]): Promise<{ error: string | null }> => {
      if (!supabase || !user || !semesterId) {
        return { error: 'Please select an active semester first.' }
      }
      if (subjectIds.length === 0) {
        return { error: null }
      }

      const { error: updateError } = await supabase
        .from('subjects')
        .update({ is_archived: true })
        .eq('user_id', user.id)
        .eq('semester_id', semesterId)
        .in('id', subjectIds)

      if (updateError) {
        return { error: updateError.message }
      }

      await refreshSubjects()
      return { error: null }
    },
    [refreshSubjects, semesterId, user],
  )

  return {
    subjects,
    isLoading,
    error,
    refreshSubjects,
    createSubject,
    updateSubject,
    toggleArchiveSubject,
    getSubjectUsageCounts,
    deleteSubject,
    getBatchSubjectUsageCounts,
    deleteSubjectsBatch,
    archiveSubjectsBatch,
  }
}
