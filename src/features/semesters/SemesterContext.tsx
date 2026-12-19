import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthContext'
import type { Semester, SemesterInput } from '@/types/domain'

interface ActionResult {
  error: string | null
  semester?: Semester
}

interface SemesterContextValue {
  semesters: Semester[]
  activeSemester: Semester | null
  isLoading: boolean
  error: string | null
  isManagerOpen: boolean
  openManager: () => void
  closeManager: () => void
  refreshSemesters: () => Promise<void>
  createSemester: (input: SemesterInput) => Promise<ActionResult>
  updateSemester: (id: string, input: SemesterInput) => Promise<ActionResult>
  setActiveSemester: (id: string) => Promise<{ error: string | null }>
  deleteSemester: (id: string) => Promise<{ error: string | null }>
}

const SemesterContext = createContext<SemesterContextValue | undefined>(undefined)

export function SemesterProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [semesters, setSemesters] = useState<Semester[]>([])
  const [isLoading, setIsLoading] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const [isManagerOpen, setIsManagerOpen] = useState<boolean>(false)

  const refreshSemesters = useCallback(async () => {
    if (!supabase || !user) {
      setSemesters([])
      setError(null)
      setIsLoading(false)
      return
    }

    setIsLoading(true)
    setError(null)

    const { data, error: fetchError } = await supabase
      .from('semesters')
      .select('*')
      .eq('user_id', user.id)
      .order('is_active', { ascending: false })
      .order('start_date', { ascending: false })

    if (fetchError) {
      setError(fetchError.message)
      setIsLoading(false)
      return
    }

    setSemesters(data ?? [])
    setIsLoading(false)
  }, [user])

  useEffect(() => {
    void refreshSemesters()
  }, [refreshSemesters])

  const activeSemester = useMemo(
    () => semesters.find((s) => s.is_active) ?? semesters[0] ?? null,
    [semesters],
  )

  const setActiveSemester = useCallback(
    async (id: string): Promise<{ error: string | null }> => {
      if (!supabase || !user) {
        return { error: 'Not signed in.' }
      }

      const target = semesters.find((s) => s.id === id)
      if (!target) {
        return { error: 'Semester not found.' }
      }
      if (target.is_active) {
        return { error: null }
      }

      const previousActive = semesters.find((s) => s.is_active)

      // Clear the current active flag first so the partial unique index
      // (`uq_semesters_one_active_per_user`) is never violated.
      const { error: clearError } = await supabase
        .from('semesters')
        .update({ is_active: false })
        .eq('user_id', user.id)
        .eq('is_active', true)

      if (clearError) {
        return { error: clearError.message }
      }

      const { error: activateError } = await supabase
        .from('semesters')
        .update({ is_active: true })
        .eq('id', id)
        .eq('user_id', user.id)

      if (activateError) {
        // Attempt to restore previous active semester on unexpected failure.
        if (previousActive) {
          await supabase
            .from('semesters')
            .update({ is_active: true })
            .eq('id', previousActive.id)
            .eq('user_id', user.id)
        }
        return { error: activateError.message }
      }

      setSemesters((prev) =>
        prev
          .map((s) => ({ ...s, is_active: s.id === id }))
          .sort((a, b) => Number(b.is_active) - Number(a.is_active) || b.start_date.localeCompare(a.start_date)),
      )

      return { error: null }
    },
    [semesters, user],
  )

  const createSemester = useCallback(
    async (input: SemesterInput): Promise<ActionResult> => {
      if (!supabase || !user) {
        return { error: 'Not signed in.' }
      }

      const hasActive = semesters.some((s) => s.is_active)
      const makeActive = !hasActive

      const { data, error: insertError } = await supabase
        .from('semesters')
        .insert({
          user_id: user.id,
          name: input.name.trim(),
          start_date: input.start_date,
          end_date: input.end_date,
          min_attendance_pct: input.min_attendance_pct,
          is_active: makeActive,
        })
        .select('*')
        .single()

      if (insertError) {
        return { error: insertError.message }
      }

      await refreshSemesters()
      return { error: null, semester: data }
    },
    [refreshSemesters, semesters, user],
  )

  const updateSemester = useCallback(
    async (id: string, input: SemesterInput): Promise<ActionResult> => {
      if (!supabase || !user) {
        return { error: 'Not signed in.' }
      }

      const { data, error: updateError } = await supabase
        .from('semesters')
        .update({
          name: input.name.trim(),
          start_date: input.start_date,
          end_date: input.end_date,
          min_attendance_pct: input.min_attendance_pct,
        })
        .eq('id', id)
        .eq('user_id', user.id)
        .select('*')
        .single()

      if (updateError) {
        return { error: updateError.message }
      }

      setSemesters((prev) => prev.map((s) => (s.id === id ? data : s)))
      return { error: null, semester: data }
    },
    [user],
  )

  const deleteSemester = useCallback(
    async (id: string): Promise<{ error: string | null }> => {
      if (!supabase || !user) {
        return { error: 'Not signed in.' }
      }

      const deletingActive = semesters.find((s) => s.id === id)?.is_active ?? false
      const remaining = semesters.filter((s) => s.id !== id)

      const { error: deleteError } = await supabase
        .from('semesters')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id)

      if (deleteError) {
        return { error: deleteError.message }
      }

      // If we removed the active semester, promote the most recent remaining one.
      if (deletingActive && remaining.length > 0) {
        await supabase
          .from('semesters')
          .update({ is_active: true })
          .eq('id', remaining[0].id)
          .eq('user_id', user.id)
      }

      await refreshSemesters()
      return { error: null }
    },
    [refreshSemesters, semesters, user],
  )

  const value = useMemo<SemesterContextValue>(
    () => ({
      semesters,
      activeSemester,
      isLoading,
      error,
      isManagerOpen,
      openManager: () => setIsManagerOpen(true),
      closeManager: () => setIsManagerOpen(false),
      refreshSemesters,
      createSemester,
      updateSemester,
      setActiveSemester,
      deleteSemester,
    }),
    [
      semesters,
      activeSemester,
      isLoading,
      error,
      isManagerOpen,
      refreshSemesters,
      createSemester,
      updateSemester,
      setActiveSemester,
      deleteSemester,
    ],
  )

  return <SemesterContext.Provider value={value}>{children}</SemesterContext.Provider>
}

export function useSemesters(): SemesterContextValue {
  const ctx = useContext(SemesterContext)
  if (!ctx) {
    throw new Error('useSemesters must be used inside a SemesterProvider.')
  }
  return ctx
}
