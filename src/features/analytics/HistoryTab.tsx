import { useMemo, useState } from 'react'
import { ArrowRight, History, ListChecks } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { formatDateShort, formatTime12h } from '@/lib/dates'
import type { HydratedAuditLog } from '@/features/analytics/useAnalyticsData'
import type { ClassSession, SessionStatus, Subject } from '@/types/domain'

type HistorySubView = 'sessions' | 'audit'
type StatusFilter = 'all' | 'present' | 'absent' | 'cancelled' | 'rescheduled'

const STATUS_FILTERS: ReadonlyArray<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'rescheduled', label: 'Rescheduled' },
]

function statusBadgeVariant(status: SessionStatus) {
  switch (status) {
    case 'present':
      return 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300'
    case 'absent':
      return 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/60 dark:text-red-300'
    case 'cancelled':
      return 'border-border bg-muted text-muted-foreground'
    case 'rescheduled':
      return 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/60 dark:text-blue-300'
    default:
      return 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-200'
  }
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso)
  return date.toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  })
}

interface HistoryTabProps {
  subjects: Subject[]
  subjectById: Map<string, Subject>
  recordedSessions: ClassSession[]
  auditLogs: HydratedAuditLog[]
}

export function HistoryTab({
  subjects,
  subjectById,
  recordedSessions,
  auditLogs,
}: HistoryTabProps) {
  const [subView, setSubView] = useState<HistorySubView>('sessions')
  const [subjectFilter, setSubjectFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')

  const theorySubjects = useMemo(
    () => subjects.filter((s) => s.subject_type === 'theory'),
    [subjects],
  )
  const practicalSubjects = useMemo(
    () => subjects.filter((s) => s.subject_type === 'practical'),
    [subjects],
  )

  const filteredSessions = useMemo(
    () =>
      recordedSessions.filter((s) => {
        if (subjectFilter !== 'all' && s.subject_id !== subjectFilter) return false
        if (statusFilter !== 'all' && s.status !== statusFilter) return false
        return true
      }),
    [recordedSessions, statusFilter, subjectFilter],
  )

  const filteredAuditLogs = useMemo(
    () =>
      auditLogs.filter((log) => {
        if (subjectFilter !== 'all' && log.subject.id !== subjectFilter) return false
        if (statusFilter !== 'all' && log.new_status !== statusFilter) return false
        return true
      }),
    [auditLogs, statusFilter, subjectFilter],
  )

  return (
    <div className="space-y-4">
      {/* Controls Row */}
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-background p-3.5 lg:flex-row lg:items-center lg:justify-between">
        {/* Sub-view Switch */}
        <div className="inline-flex items-center gap-1 rounded-md border border-border bg-muted/40 p-0.5 self-start">
          <button
            type="button"
            onClick={() => setSubView('sessions')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
              subView === 'sessions'
                ? 'bg-background text-foreground shadow-[0_1px_1px_rgba(0,0,0,0.04)]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <ListChecks className="h-3.5 w-3.5" />
            Records
            <span className="tabular-nums text-[10px] text-muted-foreground">
              ({filteredSessions.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setSubView('audit')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
              subView === 'audit'
                ? 'bg-background text-foreground shadow-[0_1px_1px_rgba(0,0,0,0.04)]'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <History className="h-3.5 w-3.5" />
            Modification log
            <span className="tabular-nums text-[10px] text-muted-foreground">
              ({filteredAuditLogs.length})
            </span>
          </button>
        </div>

        {/* Subject Filter Dropdown */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by subject"
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            className="h-8 rounded-md border border-input bg-background px-2.5 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <option value="all">All subjects</option>
            {theorySubjects.length > 0 && (
              <optgroup label="Theory Subjects">
                {theorySubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.short_code} — {s.name}
                  </option>
                ))}
              </optgroup>
            )}
            {practicalSubjects.length > 0 && (
              <optgroup label="Practical / Labs">
                {practicalSubjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.short_code} — {s.name}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </div>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {STATUS_FILTERS.map((filter) => (
          <button
            key={filter.value}
            type="button"
            onClick={() => setStatusFilter(filter.value)}
            className={cn(
              'rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
              statusFilter === filter.value
                ? 'border-primary/40 bg-primary/10 text-primary'
                : 'border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            {filter.label}
          </button>
        ))}
      </div>

      {/* Session Records List */}
      {subView === 'sessions' &&
        (filteredSessions.length === 0 ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-10 text-center">
            <ListChecks className="mb-2 h-6 w-6 text-muted-foreground/70" strokeWidth={1.5} />
            <p className="text-sm font-medium text-foreground">No matching class records</p>
            <p className="mt-1 text-xs text-muted-foreground">
              Recorded classes (Present, Absent, Cancelled, Rescheduled) will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border bg-background">
            {filteredSessions.map((session) => {
              const subject = subjectById.get(session.subject_id)
              if (!subject) return null

              return (
                <div
                  key={session.id}
                  className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-start gap-3">
                    <span
                      className="mt-1 h-7 w-1 shrink-0 rounded-full"
                      style={{ backgroundColor: subject.color_hex }}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate text-sm font-medium text-foreground">
                          {subject.name}
                        </span>
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {subject.short_code}
                        </Badge>
                        <span className="text-[10px] text-muted-foreground">
                          {subject.subject_type === 'practical' ? 'Lab' : 'Theory'}
                        </span>
                        {session.origin_type !== 'regular' && (
                          <Badge variant="default" className="capitalize text-[10px]">
                            {session.origin_type}
                          </Badge>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                        {formatDateShort(session.session_date)} ·{' '}
                        {formatTime12h(session.start_time)} – {formatTime12h(session.end_time)}
                        {session.weight > 1 ? ` · ${session.weight} units` : ''}
                        {session.cancelled_reason ? ` · ${session.cancelled_reason}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="pl-4 shrink-0 sm:pl-0">
                    <span
                      className={cn(
                        'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize',
                        statusBadgeVariant(session.status),
                      )}
                    >
                      {session.status}
                    </span>
                  </div>
                </div>
              )
            })}
          </div>
        ))}

      {/* Modification Audit Log */}
      {subView === 'audit' &&
        (filteredAuditLogs.length === 0 ? (
          <div className="flex min-h-[200px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-10 text-center">
            <History className="mb-2 h-6 w-6 text-muted-foreground/70" strokeWidth={1.5} />
            <p className="text-sm font-medium text-foreground">No modification history yet</p>
            <p className="mt-1 max-w-sm text-xs text-muted-foreground">
              Every time a class status changes (e.g., pending → present or present → absent), it
              is logged here automatically with its timestamp.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border bg-background">
            {filteredAuditLogs.map((log) => (
              <div
                key={log.id}
                className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    className="mt-1 h-7 w-1 shrink-0 rounded-full"
                    style={{ backgroundColor: log.subject.color_hex }}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-foreground">
                        {log.subject.short_code}
                      </span>
                      <span className="text-xs text-muted-foreground tabular-nums">
                        {formatDateShort(log.session.session_date)} ·{' '}
                        {formatTime12h(log.session.start_time)}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
                      Modified {formatTimestamp(log.changed_at)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 pl-4 shrink-0 sm:pl-0">
                  <span
                    className={cn(
                      'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize',
                      statusBadgeVariant(log.previous_status),
                    )}
                  >
                    {log.previous_status}
                  </span>
                  <ArrowRight className="h-3 w-3 text-muted-foreground" />
                  <span
                    className={cn(
                      'inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium capitalize',
                      statusBadgeVariant(log.new_status),
                    )}
                  >
                    {log.new_status}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ))}
    </div>
  )
}
