import { useCallback, useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthContext'
import { useSemesters } from '@/features/semesters/SemesterContext'
import { usePendingCount } from '@/features/calendar/PendingCountContext'
import { getTodayIsoDate } from '@/lib/dates'
import {
  getDismissedBannerDate,
  getLastNotifiedDate,
  isPastReminderTime,
  loadReminderSettings,
  setDismissedBannerDate,
  setLastNotifiedDate,
  type DailyReminderSettings,
} from '@/features/notifications/reminderStorage'

interface UseDailyReminderResult {
  shouldShowBanner: boolean
  todayUnloggedCount: number
  dismissBanner: () => void
}

/**
 * Checks once per minute (and on load/focus) after the user's chosen reminder time.
 * If today is a scheduled teaching day with unlogged classes:
 * - Fires a browser Notification once per day (if permission is granted).
 * - Shows a subtle dismissible in-app reminder banner as a fallback / quick link.
 */
export function useDailyReminder(onNavigateToToday: () => void): UseDailyReminderResult {
  const { user } = useAuth()
  const { activeSemester } = useSemesters()
  const { scheduleVersion, pendingCount } = usePendingCount()

  const [settings, setSettings] = useState<DailyReminderSettings>(() => loadReminderSettings())
  const [todayUnloggedCount, setTodayUnloggedCount] = useState(0)
  const [isBannerDismissed, setIsBannerDismissed] = useState<boolean>(
    () => getDismissedBannerDate() === getTodayIsoDate(),
  )
  const [shouldShowBanner, setShouldShowBanner] = useState(false)

  useEffect(() => {
    function handleSettingsChange() {
      setSettings(loadReminderSettings())
    }
    window.addEventListener('attendance-reminder-settings-changed', handleSettingsChange)
    window.addEventListener('storage', handleSettingsChange)
    return () => {
      window.removeEventListener('attendance-reminder-settings-changed', handleSettingsChange)
      window.removeEventListener('storage', handleSettingsChange)
    }
  }, [])

  const evaluateReminder = useCallback(async () => {
    const todayIso = getTodayIsoDate()

    if (
      !settings.enabled ||
      !supabase ||
      !user ||
      !activeSemester ||
      todayIso < activeSemester.start_date ||
      todayIso > activeSemester.end_date ||
      !isPastReminderTime(settings.time)
    ) {
      setShouldShowBanner(false)
      setTodayUnloggedCount(0)
      return
    }

    // Check if today is a holiday / exam block (non-teaching day).
    const { count: cancelCount } = await supabase
      .from('day_cancellations')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('semester_id', activeSemester.id)
      .eq('cancel_date', todayIso)

    if ((cancelCount ?? 0) > 0) {
      setShouldShowBanner(false)
      setTodayUnloggedCount(0)
      return
    }

    const { count: pendingToday } = await supabase
      .from('class_sessions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('semester_id', activeSemester.id)
      .eq('session_date', todayIso)
      .eq('status', 'pending')

    const unlogged = pendingToday ?? 0
    setTodayUnloggedCount(unlogged)

    if (unlogged === 0) {
      setShouldShowBanner(false)
      return
    }

    const message = `You have ${unlogged} unlogged class${unlogged === 1 ? '' : 'es'} today — tap to mark attendance.`

    const canNotify =
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'

    if (canNotify && getLastNotifiedDate() !== todayIso) {
      try {
        const notification = new Notification('Smart Attendance Reminder', {
          body: message,
          tag: `daily-attendance-${todayIso}`,
        })
        notification.onclick = () => {
          window.focus()
          onNavigateToToday()
          notification.close()
        }
        setLastNotifiedDate(todayIso)
      } catch {
        // Ignore browser notification constructor errors (e.g. mobile Safari).
      }
    }

    // Always show subtle dismissible in-app banner when browser notifications aren't granted
    // (or until dismissed for today).
    const dismissedToday = isBannerDismissed || getDismissedBannerDate() === todayIso
    setShouldShowBanner(!dismissedToday && !canNotify)
  }, [activeSemester, isBannerDismissed, onNavigateToToday, settings.enabled, settings.time, user])

  useEffect(() => {
    void evaluateReminder()

    const interval = window.setInterval(() => {
      void evaluateReminder()
    }, 60_000)

    function handleFocus() {
      void evaluateReminder()
    }

    window.addEventListener('focus', handleFocus)
    return () => {
      window.clearInterval(interval)
      window.removeEventListener('focus', handleFocus)
    }
  }, [evaluateReminder, pendingCount, scheduleVersion])

  function dismissBanner() {
    const todayIso = getTodayIsoDate()
    setDismissedBannerDate(todayIso)
    setIsBannerDismissed(true)
    setShouldShowBanner(false)
  }

  return { shouldShowBanner, todayUnloggedCount, dismissBanner }
}
