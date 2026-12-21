import { useMemo } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Bell, CalendarDays, Clock, LogOut, User as UserIcon, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { useAuth } from '@/features/auth/AuthContext'
import { usePendingCount } from '@/features/calendar/PendingCountContext'
import { useDailyReminder } from '@/features/notifications/useDailyReminder'
import { SemesterSwitcher } from '@/features/semesters/SemesterSwitcher'
import { SemesterManagerDialog } from '@/features/semesters/SemesterManagerDialog'
import { ThemeToggle } from '@/components/layout/ThemeToggle'
import { NAV_ITEMS } from '@/components/layout/navigation'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface AppShellProps {
  /** True only when inspecting the layout before Supabase credentials are configured. */
  isPreview?: boolean
}

function getInitials(name?: string | null, email?: string | null): string {
  const source = name?.trim() || email?.trim() || 'ST'
  const parts = source.split(/[\s@._-]+/).filter(Boolean)
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
  }
  return source.slice(0, 2).toUpperCase()
}

export function AppShell({ isPreview = false }: AppShellProps) {
  const { user, signOut } = useAuth()
  const { pendingCount } = usePendingCount()
  const location = useLocation()
  const navigate = useNavigate()

  const basePath = isPreview ? '/preview' : ''

  const { shouldShowBanner, todayUnloggedCount, dismissBanner } = useDailyReminder(() =>
    navigate(`${basePath}/pending`),
  )

  const resolvedNavItems = useMemo(
    () =>
      NAV_ITEMS.map((item) => ({
        ...item,
        href:
          item.to === '/' ? (isPreview ? '/preview' : '/') : `${basePath}${item.to}`,
      })),
    [basePath, isPreview],
  )

  const currentNav =
    resolvedNavItems.find((item) => item.href === location.pathname) ?? resolvedNavItems[0]

  const displayName =
    (user?.user_metadata?.full_name as string | undefined)?.trim() ||
    user?.email?.split('@')[0] ||
    'Preview Student'
  const displayEmail = user?.email ?? 'preview@local.dev'
  const initials = getInitials(displayName, displayEmail)

  async function handleSignOut() {
    if (isPreview) {
      navigate('/login')
      return
    }
    await signOut()
    navigate('/login')
  }

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      {/* Desktop Sidebar */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-border bg-muted/40 md:flex">
        {/* Brand */}
        <div className="flex h-14 items-center gap-2.5 px-4">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-background">
            <CalendarDays className="h-4 w-4 text-primary" />
          </div>
          <span className="truncate text-sm font-semibold tracking-tight">
            Attendance
          </span>
        </div>

        <Separator />

        {/* Semester switcher (desktop sidebar) */}
        <div className="px-3 pt-4 pb-2">
          <SemesterSwitcher isPreview={isPreview} />
        </div>

        {/* Navigation Links */}
        <nav aria-label="Main navigation" className="flex-1 space-y-0.5 px-3 py-2">
          {resolvedNavItems.map((item) => {
            const Icon = item.icon
            const isExactRoot = item.to === '/'
            return (
              <NavLink
                key={item.to}
                to={item.href}
                end={isExactRoot}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors',
                    isActive
                      ? 'bg-primary/10 font-medium text-primary'
                      : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span className="truncate">{item.label}</span>
              </NavLink>
            )
          })}
        </nav>

        <Separator />

        {/* Desktop Account Footer */}
        <div className="p-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent cursor-pointer"
              >
                <Avatar className="h-7 w-7">
                  <AvatarFallback>{initials}</AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-foreground">{displayName}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{displayEmail}</p>
                </div>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" side="top" className="w-52">
              <DropdownMenuLabel className="font-normal">
                <p className="truncate text-xs font-medium text-foreground">{displayName}</p>
                <p className="truncate text-[11px] text-muted-foreground">{displayEmail}</p>
              </DropdownMenuLabel>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={() => navigate(`${basePath}/settings`)}>
                <UserIcon />
                <span>Settings</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onClick={handleSignOut}>
                <LogOut />
                <span>{isPreview ? 'Exit preview' : 'Sign out'}</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Header */}
        <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center justify-between border-b border-border bg-background/95 px-4 backdrop-blur-sm md:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            {/* Compact brand mark on mobile */}
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-border bg-background md:hidden">
              <CalendarDays className="h-4 w-4 text-primary" />
            </div>
            <h1 className="truncate text-base font-semibold tracking-tight">
              {currentNav.label}
            </h1>
            {isPreview && (
              <span className="hidden rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-800 sm:inline-flex">
                Layout Preview
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Compact semester switcher in mobile top bar */}
            <div className="md:hidden">
              <SemesterSwitcher compact isPreview={isPreview} />
            </div>

            {/* Prominent Pending Attendance Entry Point (always visible even if push alerts fail) */}
            <Button
              variant="outline"
              size="sm"
              className={cn(
                'gap-1.5',
                !isPreview && pendingCount > 0
                  ? 'border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-100 hover:text-amber-950 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200 dark:hover:bg-amber-900/60'
                  : 'text-muted-foreground',
              )}
              onClick={() => navigate(`${basePath}/pending`)}
            >
              <Clock className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pending</span>
              <span
                className={cn(
                  'rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums',
                  !isPreview && pendingCount > 0
                    ? 'bg-amber-200/80 text-amber-950 dark:bg-amber-800/80 dark:text-amber-100'
                    : 'bg-muted text-foreground',
                )}
              >
                {isPreview ? 0 : pendingCount}
              </span>
            </Button>

            {/* Global Light / Dark Theme Toggle */}
            <ThemeToggle />

            {/* Mobile account menu */}
            <div className="md:hidden">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label="Account menu"
                    className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer"
                  >
                    <Avatar className="h-8 w-8">
                      <AvatarFallback>{initials}</AvatarFallback>
                    </Avatar>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52">
                  <DropdownMenuLabel className="font-normal">
                    <p className="truncate text-xs font-medium text-foreground">{displayName}</p>
                    <p className="truncate text-[11px] text-muted-foreground">{displayEmail}</p>
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={() => navigate(`${basePath}/timetable`)}>
                    <span>Timetable</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={handleSignOut}>
                    <LogOut />
                    <span>{isPreview ? 'Exit preview' : 'Sign out'}</span>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
        </header>

        {/* Subtle End-of-Day In-App Reminder Banner */}
        {!isPreview && shouldShowBanner && todayUnloggedCount > 0 && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 dark:border-amber-800 dark:bg-amber-950/60 md:px-6">
            <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 text-xs text-amber-950 dark:text-amber-200">
              <button
                type="button"
                onClick={() => navigate('/pending')}
                className="flex min-w-0 flex-1 items-center gap-2 text-left hover:underline cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
                <span className="truncate">
                  You have <strong>{todayUnloggedCount}</strong> unlogged class
                  {todayUnloggedCount === 1 ? '' : 'es'} today — tap to mark attendance.
                </span>
              </button>
              <button
                type="button"
                onClick={dismissBanner}
                aria-label="Dismiss reminder"
                className="rounded p-0.5 text-amber-800 hover:bg-amber-200/60 dark:text-amber-200 dark:hover:bg-amber-900/60 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Page Content */}
        <main className="flex-1 overflow-y-auto px-4 py-5 pb-20 md:px-6 md:pb-6">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-20 flex h-16 items-center justify-around border-t border-border bg-background/95 px-1 backdrop-blur-sm md:hidden"
      >
        {resolvedNavItems
          .filter((item) => item.showOnMobile)
          .map((item) => {
            const Icon = item.icon
            const isExactRoot = item.to === '/'
            return (
              <NavLink
                key={item.to}
                to={item.href}
                end={isExactRoot}
                className={({ isActive }) =>
                  cn(
                    'flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-md py-1.5 text-[11px] transition-colors',
                    isActive
                      ? 'font-medium text-primary'
                      : 'text-muted-foreground hover:text-foreground',
                  )
                }
              >
                <Icon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                <span className="truncate">{item.shortLabel}</span>
              </NavLink>
            )
          })}
      </nav>

      {/* Semester Create / Edit / Switch Dialog */}
      {!isPreview && <SemesterManagerDialog />}
    </div>
  )
}
