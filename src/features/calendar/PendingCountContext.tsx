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
import { useSemesters } from '@/features/semesters/SemesterContext'
import { getTodayIsoDate } from '@/lib/dates'

interface PendingCountContextValue {
  /** Number of past or today sessions still marked `pending` in the active semester. */
  pendingCount: number
  /** Incremented whenever the timetable or holidays change so Calendar/Analytics refetch live. */
  scheduleVersion: number
  refreshPendingCount: () => Promise<void>
  notifyScheduleChanged: () => void
}

const PendingCountContext = createContext<PendingCountContextValue | undefined>(undefined)

export function PendingCountProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const { activeSemester } = useSemesters()
  const [pendingCount, setPendingCount] = useState(0)
  const [scheduleVersion, setScheduleVersion] = useState(0)

  const semesterId = activeSemester?.id ?? null

  const refreshPendingCount = useCallback(async () => {
    if (!supabase || !user || !semesterId) {
      setPendingCount(0)
      return
    }

    const today = getTodayIsoDate()
    const { count, error } = await supabase
      .from('class_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('semester_id', semesterId)
      .eq('status', 'pending')
      .lte('session_date', today)

    if (!error) {
      setPendingCount(count ?? 0)
    }
  }, [semesterId, user])

  const notifyScheduleChanged = useCallback(() => {
    setScheduleVersion((v) => v + 1)
    void refreshPendingCount()
  }, [refreshPendingCount])

  useEffect(() => {
    void refreshPendingCount()
  }, [refreshPendingCount, scheduleVersion])

  const value = useMemo<PendingCountContextValue>(
    () => ({ pendingCount, scheduleVersion, refreshPendingCount, notifyScheduleChanged }),
    [pendingCount, scheduleVersion, refreshPendingCount, notifyScheduleChanged],
  )

  return <PendingCountContext.Provider value={value}>{children}</PendingCountContext.Provider>
}

export function usePendingCount(): PendingCountContextValue {
  const ctx = useContext(PendingCountContext)
  if (!ctx) {
    throw new Error('usePendingCount must be used inside a PendingCountProvider.')
  }
  return ctx
}
