import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellRing, CheckCircle2, LogOut, Moon, Sun, User } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthContext'
import { useTheme } from '@/lib/theme/ThemeContext'
import {
  loadReminderSettings,
  saveReminderSettings,
  type DailyReminderSettings,
} from '@/features/notifications/reminderStorage'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'

type BrowserPermission = NotificationPermission | 'unsupported'

function getBrowserPermission(): BrowserPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported'
  }
  return Notification.permission
}

export function SettingsPage() {
  const { user, signOut } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()

  const [settings, setSettings] = useState<DailyReminderSettings>(() => loadReminderSettings())
  const [permission, setPermission] = useState<BrowserPermission>(getBrowserPermission)
  const [testFeedback, setTestFeedback] = useState<string | null>(null)

  async function handleToggleEnabled() {
    const nextEnabled = !settings.enabled
    let nextPermission = permission

    if (nextEnabled && typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        try {
          nextPermission = await Notification.requestPermission()
        } catch {
          nextPermission = Notification.permission
        }
        setPermission(nextPermission)
      } else {
        setPermission(Notification.permission)
      }
    }

    const nextSettings: DailyReminderSettings = { ...settings, enabled: nextEnabled }
    setSettings(nextSettings)
    saveReminderSettings(nextSettings)
    setTestFeedback(null)
  }

  function handleTimeChange(nextTime: string) {
    if (!nextTime) return
    const nextSettings: DailyReminderSettings = { ...settings, time: nextTime }
    setSettings(nextSettings)
    saveReminderSettings(nextSettings)
  }

  async function handleSendTest() {
    setTestFeedback(null)
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setTestFeedback('Browser notifications are not supported here — you will see an in-app reminder banner instead.')
      return
    }

    let current = Notification.permission
    if (current === 'default') {
      current = await Notification.requestPermission()
      setPermission(current)
    }

    if (current === 'granted') {
      const notification = new Notification('Smart Attendance Reminder (Test)', {
        body: 'You have 2 unlogged classes today — tap to mark attendance.',
      })
      notification.onclick = () => {
        window.focus()
        navigate('/pending')
        notification.close()
      }
      setTestFeedback('Test notification sent! Click it to jump to Pending attendance.')
    } else {
      setTestFeedback('Notifications are blocked in your browser — the in-app reminder banner will appear instead.')
    }
  }

  async function handleSignOut() {
    await signOut()
    navigate('/login')
  }

  const displayName =
    (user?.user_metadata?.full_name as string | undefined)?.trim() ||
    user?.email?.split('@')[0] ||
    'Student'

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h2 className="text-base font-semibold tracking-tight text-foreground">Settings</h2>
        <p className="text-xs text-muted-foreground">
          Manage your daily attendance reminder, theme appearance, and account.
        </p>
      </div>

      {/* End-of-Day Attendance Reminder */}
      <Card>
        <CardHeader className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="flex items-center gap-2 text-sm">
              <Bell className="h-4 w-4 text-primary" />
              End-of-Day Attendance Reminder
            </CardTitle>
            <Badge
              variant={
                permission === 'granted'
                  ? 'default'
                  : permission === 'denied'
                    ? 'warning'
                    : 'outline'
              }
            >
              {permission === 'granted'
                ? 'Browser allowed'
                : permission === 'denied'
                  ? 'In-app fallback'
                  : permission === 'unsupported'
                    ? 'In-app only'
                    : 'Not requested'}
            </Badge>
          </div>
          <CardDescription className="text-xs">
            Sends a reminder after your chosen time on teaching days if classes are still unlogged.
            Never auto-marks any class absent.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/25 px-3.5 py-2.5">
            <div>
              <p className="text-xs font-medium text-foreground">Daily reminder</p>
              <p className="text-[11px] text-muted-foreground">
                Saved locally on this browser/device.
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant={settings.enabled ? 'default' : 'outline'}
              onClick={() => void handleToggleEnabled()}
            >
              {settings.enabled ? 'Enabled' : 'Enable'}
            </Button>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1.5">
              <Label htmlFor="reminder-time" className="text-xs">
                Reminder time (default 5:30 PM)
              </Label>
              <Input
                id="reminder-time"
                type="time"
                value={settings.time}
                onChange={(e) => handleTimeChange(e.target.value)}
                className="h-9 w-36 tabular-nums"
              />
            </div>

            <Button type="button" variant="outline" size="sm" onClick={() => void handleSendTest()}>
              <BellRing className="h-3.5 w-3.5" />
              Send test reminder
            </Button>
          </div>

          {testFeedback && (
            <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{testFeedback}</span>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Appearance */}
      <Card>
        <CardHeader className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-sm">
            {theme === 'dark' ? (
              <Moon className="h-4 w-4 text-primary" />
            ) : (
              <Sun className="h-4 w-4 text-primary" />
            )}
            Appearance
          </CardTitle>
          <CardDescription className="text-xs">
            Choose between crisp Light mode and high-contrast Dark mode.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-muted/25 px-3.5 py-2.5">
            <span className="text-xs font-medium text-foreground capitalize">
              Current theme: {theme}
            </span>
            <Button type="button" variant="outline" size="sm" onClick={toggleTheme}>
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              Switch to {theme === 'dark' ? 'Light' : 'Dark'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Account */}
      <Card>
        <CardHeader className="space-y-1">
          <CardTitle className="flex items-center gap-2 text-sm">
            <User className="h-4 w-4 text-primary" />
            Account
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-foreground">{displayName}</p>
            <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => void handleSignOut()}>
            <LogOut className="h-3.5 w-3.5" />
            Sign out
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
