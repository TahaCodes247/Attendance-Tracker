import { Link } from 'react-router-dom'
import { ArrowRight, BookOpen, CalendarDays, Layers, Loader2, Table2 } from 'lucide-react'
import { useSemesters } from '@/features/semesters/SemesterContext'
import { SemesterEmptyState } from '@/features/semesters/SemesterEmptyState'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatDateRange } from '@/lib/dates'

export function OverviewPage() {
  const { activeSemester, isLoading, openManager } = useSemesters()

  if (isLoading) {
    return (
      <div className="flex min-h-[240px] items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading workspace...
      </div>
    )
  }

  if (!activeSemester) {
    return (
      <div className="space-y-6">
        <SemesterEmptyState />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Active Semester Summary */}
      <Card>
        <CardHeader className="space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-base">{activeSemester.name}</CardTitle>
            <Badge variant="default">Active Semester</Badge>
          </div>
          <CardDescription>
            {formatDateRange(activeSemester.start_date, activeSemester.end_date)} · Default
            minimum attendance{' '}
            <span className="font-medium tabular-nums text-foreground">
              {activeSemester.min_attendance_pct}%
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-2">
          <Button asChild size="sm">
            <Link to="/subjects">
              <BookOpen />
              Manage subjects
              <ArrowRight />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link to="/timetable">
              <Table2 />
              Edit timetable
            </Link>
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={openManager}>
            <CalendarDays />
            Switch or edit semester
          </Button>
        </CardContent>
      </Card>

      {/* Upcoming Calendar Canvas Placeholder */}
      <div className="flex min-h-[260px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-12 text-center">
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-muted/40">
          <Layers className="h-5 w-5 text-muted-foreground" />
        </div>
        <h2 className="text-sm font-medium text-foreground">Calendar canvas reserved</h2>
        <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
          The Monday–Friday desktop grid (auto-expanding to weekends when needed) and compact
          mobile daily agenda will be built in Phase 3 using your timetable and attendance engine.
        </p>
      </div>
    </div>
  )
}
