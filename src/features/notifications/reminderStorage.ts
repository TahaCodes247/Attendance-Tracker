export interface DailyReminderSettings {
  enabled: boolean
  /** 24-hour local time `HH:MM`, default `17:30` (5:30 PM). */
  time: string
}

const SETTINGS_KEY = 'smart_attendance_daily_reminder'
const LAST_NOTIFIED_DATE_KEY = 'smart_attendance_reminder_last_notified'
const DISMISSED_BANNER_DATE_KEY = 'smart_attendance_reminder_banner_dismissed'

export const DEFAULT_REMINDER_SETTINGS: DailyReminderSettings = {
  enabled: false,
  time: '17:30',
}

export function loadReminderSettings(): DailyReminderSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY)
    if (!raw) return DEFAULT_REMINDER_SETTINGS
    const parsed = JSON.parse(raw) as Partial<DailyReminderSettings>
    return {
      enabled: Boolean(parsed.enabled),
      time:
        typeof parsed.time === 'string' && /^\d{2}:\d{2}$/.test(parsed.time)
          ? parsed.time
          : DEFAULT_REMINDER_SETTINGS.time,
    }
  } catch {
    return DEFAULT_REMINDER_SETTINGS
  }
}

export function saveReminderSettings(settings: DailyReminderSettings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    window.dispatchEvent(new CustomEvent('attendance-reminder-settings-changed'))
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

export function getLastNotifiedDate(): string | null {
  try {
    return window.localStorage.getItem(LAST_NOTIFIED_DATE_KEY)
  } catch {
    return null
  }
}

export function setLastNotifiedDate(dateIso: string): void {
  try {
    window.localStorage.setItem(LAST_NOTIFIED_DATE_KEY, dateIso)
  } catch {
    // Ignore.
  }
}

export function getDismissedBannerDate(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_BANNER_DATE_KEY)
  } catch {
    return null
  }
}

export function setDismissedBannerDate(dateIso: string): void {
  try {
    window.localStorage.setItem(DISMISSED_BANNER_DATE_KEY, dateIso)
  } catch {
    // Ignore.
  }
}

export function isPastReminderTime(targetHHMM: string): boolean {
  const [targetH = '17', targetM = '30'] = targetHHMM.split(':')
  const now = new Date()
  const currentMinutes = now.getHours() * 60 + now.getMinutes()
  const targetMinutes =
    (Number.parseInt(targetH, 10) || 17) * 60 + (Number.parseInt(targetM, 10) || 30)
  return currentMinutes >= targetMinutes
}
