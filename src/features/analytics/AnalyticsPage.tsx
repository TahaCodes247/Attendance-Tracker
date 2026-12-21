import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  BookOpen,
  CalendarOff,
  FlaskConical,
  History,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { useSemesters } from '@/features/semesters/SemesterContext'
import { SemesterEmptyState } from '@/features/semesters/SemesterEmptyState'
import { useAnalyticsData } from '@/features/analytics/useAnalyticsData'
import { SubjectAnalyticsCard } from '@/features/analytics/SubjectAnalyticsCard'
import { HistoryTab } from '@/features/analytics/HistoryTab'
import { NonTeachingDatesDialog } from '@/features/calendar/NonTeachingDatesDialog'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type AnalyticsTab = 'theory' | 'practical' | 'history'

export function AnalyticsPage() {
  const { activeSemester, isLoading: loadingSemesters } = useSemesters()
  const {
    subjects,
    subjectById,
    analyticsItems,
    recordedSessions,
    hydratedAuditLogs,
    isLoading,
    error,
    refresh,
  } = useAnalyticsData(activeSemester)

  const [activeTab, setActiveTab] = useState<AnalyticsTab>('theory')
  const [holidaysOpen, setHolidaysOpen] = useState(false)

  const theoryItems = useMemo(
    () => analyticsItems.filter((item) => item.subject.subject_type === 'theory'),
    [analyticsItems],
  )
  const practicalItems = useMemo(
    () => analyticsItems.filter((item) => item.subject.subject_type === 'practical'),
    [analyticsItems],
  )

  const currentItems = activeTab === 'practical' ? practicalItems : theoryItems

  const currentSummary = useMemo(() => {
    let onTrack = 0
    let belowTarget = 0
    let noClasses = 0
    for (const item of currentItems) {
      if (item.stats.status === 'on-track') onTrack += 1
      else if (item.stats.status === 'below-target') belowTarget += 1
      else noClasses += 1
    }
    return { onTrack, belowTarget, noClasses }
  }, [currentItems])

  if (loadingSemesters) {
    return (
      <div className="flex min-h-[240px] items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading workspace...
      </div>
    )
  }

  if (!activeSemester) {
    return <SemesterEmptyState />
  }

  return (
    <div className="space-y-5">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            Attendance analytics
          </h2>
          <p className="text-xs text-muted-foreground">
            {activeSemester.name} · Theory and Practical metrics are calculated independently.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setHolidaysOpen(true)}
          >
            <CalendarOff className="h-3.5 w-3.5" />
            Holidays &amp; Exams
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refresh()}
            disabled={isLoading}
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isLoading && 'animate-spin')} />
            Refresh
          </Button>
        </div>
      </div>

      {/* Tabs: Theory | Practical | History */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div role="tablist" aria-label="Analytics view" className="inline-flex flex-wrap items-center gap-1.5">
          <button
            role="tab"
            type="button"
            aria-selected={activeTab === 'theory'}
            onClick={() => setActiveTab('theory')}
            className={cn(
              'inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              activeTab === 'theory'
                ? 'border-border bg-primary/10 text-primary'
                : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Theory Subjects
            <span className="rounded bg-background/80 px-1.5 py-0.5 text-[11px] tabular-nums text-foreground">
              {theoryItems.length}
            </span>
          </button>

          <button
            role="tab"
            type="button"
            aria-selected={activeTab === 'practical'}
            onClick={() => setActiveTab('practical')}
            className={cn(
              'inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              activeTab === 'practical'
                ? 'border-border bg-primary/10 text-primary'
                : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <FlaskConical className="h-3.5 w-3.5" />
            Practical / Labs
            <span className="rounded bg-background/80 px-1.5 py-0.5 text-[11px] tabular-nums text-foreground">
              {practicalItems.length}
            </span>
          </button>

          <button
            role="tab"
            type="button"
            aria-selected={activeTab === 'history'}
            onClick={() => setActiveTab('history')}
            className={cn(
              'inline-flex items-center gap-2 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
              activeTab === 'history'
                ? 'border-border bg-primary/10 text-primary'
                : 'border-transparent text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <History className="h-3.5 w-3.5" />
            History
          </button>
        </div>

        {/* Calm scoped count strip (strictly for active tab, never mixing Theory & Practical) */}
        {activeTab !== 'history' && currentItems.length > 0 && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs tabular-nums text-muted-foreground">
            <span>
              <strong className="font-medium text-emerald-700 dark:text-emerald-400">
                {currentSummary.onTrack}
              </strong>{' '}
              on track
            </span>
            <span>
              <strong className="font-medium text-red-600 dark:text-red-400">
                {currentSummary.belowTarget}
              </strong>{' '}
              below target
            </span>
            {currentSummary.noClasses > 0 && (
              <span>
                <strong className="font-medium text-foreground">{currentSummary.noClasses}</strong>{' '}
                no classes yet
              </span>
            )}
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {isLoading ? (
        <div className="flex min-h-[240px] items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Calculating analytics...
        </div>
      ) : activeTab === 'history' ? (
        <HistoryTab
          subjects={subjects}
          subjectById={subjectById}
          recordedSessions={recordedSessions}
          auditLogs={hydratedAuditLogs}
        />
      ) : currentItems.length === 0 ? (
        <div className="flex min-h-[260px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-12 text-center">
          <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-muted/40">
            {activeTab === 'theory' ? (
              <BookOpen className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
            ) : (
              <FlaskConical className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
            )}
          </div>
          <h3 className="text-sm font-medium text-foreground">
            No {activeTab === 'theory' ? 'theory subjects' : 'practical labs'} yet
          </h3>
          <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
            Add subjects in <strong>{activeSemester.name}</strong> to track attendance percentages,
            safe bunk limits, and semester-end forecasts.
          </p>
          <Button asChild variant="outline" size="sm" className="mt-4">
            <Link to="/subjects">Go to Subjects</Link>
          </Button>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {currentItems.map((item) => (
            <SubjectAnalyticsCard
              key={item.subject.id}
              item={item}
              semesterEndDate={activeSemester.end_date}
            />
          ))}
        </div>
      )}

      <NonTeachingDatesDialog
        open={holidaysOpen}
        activeSemester={activeSemester}
        onClose={() => setHolidaysOpen(false)}
        onChanged={() => refresh()}
      />
    </div>
  )
}
