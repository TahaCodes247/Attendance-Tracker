import { CheckCircle2, AlertCircle, CalendarDays, Layers, ShieldCheck } from 'lucide-react'
import { useAuth } from '@/features/auth/AuthContext'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'

export function OverviewPage() {
  const { user, isConfigured } = useAuth()

  return (
    <div className="space-y-6">
      {/* Phase 0 Calm Status Card */}
      <Card>
        <CardHeader className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">Workspace ready</CardTitle>
            <Badge variant="default">Phase 0 Complete</Badge>
          </div>
          <CardDescription>
            Your minimalist responsive shell is set up. Future modules will appear inside this
            layout phase by phase.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-md border border-border bg-muted/30 p-3.5">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-foreground">
              <CalendarDays className="h-3.5 w-3.5 text-primary" />
              Layout Shell
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Sidebar on desktop, bottom tabs on mobile. Resize the browser to test both views.
            </p>
          </div>

          <div className="rounded-md border border-border bg-muted/30 p-3.5">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-foreground">
              {isConfigured ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
              )}
              Supabase
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {isConfigured
                ? 'Connected via environment variables.'
                : 'Awaiting credentials in .env.local.'}
            </p>
          </div>

          <div className="rounded-md border border-border bg-muted/30 p-3.5">
            <div className="mb-1.5 flex items-center gap-2 text-xs font-medium text-foreground">
              <ShieldCheck className="h-3.5 w-3.5 text-primary" />
              Authentication
            </div>
            <p className="truncate text-xs leading-relaxed text-muted-foreground">
              {user ? `Signed in as ${user.email}` : 'Preview mode (no active session).'}
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Upcoming Calendar Canvas Placeholder */}
      <div className="flex min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-12 text-center">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-muted/40">
          <Layers className="h-5 w-5 text-muted-foreground" />
        </div>
        <h2 className="text-sm font-medium text-foreground">Calendar canvas reserved</h2>
        <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
          The Monday–Friday desktop grid (auto-expanding to weekends when needed) and compact
          mobile daily agenda will be built in Phase 3 after database setup (Phase 1) and the
          attendance calculation engine (Phase 2).
        </p>
      </div>
    </div>
  )
}
