import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { SubjectAttendanceStats } from '@/lib/attendance/calculator'
import type { Subject } from '@/types/domain'

interface SubjectStatsStripProps {
  subjects: Subject[]
  statsBySubjectId: Map<string, SubjectAttendanceStats>
}

export function SubjectStatsStrip({ subjects, statsBySubjectId }: SubjectStatsStripProps) {
  const [collapsed, setCollapsed] = useState(false)
  const activeSubjects = subjects.filter((s) => !s.is_archived)

  if (activeSubjects.length === 0) return null

  return (
    <div className="rounded-lg border border-border bg-background px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
          Live attendance
        </span>
        <button
          type="button"
          onClick={() => setCollapsed((prev) => !prev)}
          className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground cursor-pointer"
        >
          {collapsed ? (
            <>
              Show <ChevronDown className="h-3 w-3" />
            </>
          ) : (
            <>
              Hide <ChevronUp className="h-3 w-3" />
            </>
          )}
        </button>
      </div>

      {!collapsed && (
        <div className="mt-2 flex items-center gap-2 overflow-x-auto pb-0.5">
          {activeSubjects.map((subject) => {
            const stats = statsBySubjectId.get(subject.id)
            const isBelow = stats?.status === 'below-target'
            const isOnTrack = stats?.status === 'on-track'

            const tooltip = !stats
              ? subject.name
              : stats.status === 'no-classes'
                ? stats.cancelledSessions > 0
                  ? `${subject.name} — No conducted classes yet (${stats.cancelledSessions} cancelled, excluded from math)`
                  : `${subject.name} — No conducted classes yet`
                : stats.status === 'on-track'
                  ? `${subject.name} — ${stats.presentUnits}/${stats.conductedUnits} units (Safe to miss ${stats.safeBunks})`
                  : stats.mustAttend === null
                    ? `${subject.name} — Target 100% unreachable`
                    : `${subject.name} — Attend next ${stats.mustAttend} unit(s)`

            return (
              <div
                key={subject.id}
                title={tooltip}
                className={cn(
                  'inline-flex shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs',
                  isBelow
                    ? 'border-red-200 bg-red-50/70 dark:border-red-900 dark:bg-red-950/50'
                    : 'border-border bg-muted/35',
                )}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: subject.color_hex }}
                  aria-hidden="true"
                />
                <span className="font-medium text-foreground">{subject.short_code}</span>
                <span className="text-[10px] text-muted-foreground">
                  {subject.subject_type === 'practical' ? 'P' : 'T'}
                </span>
                <span
                  className={cn(
                    'tabular-nums font-semibold',
                    !stats || stats.status === 'no-classes'
                      ? 'text-muted-foreground'
                      : isBelow
                        ? 'text-red-700 dark:text-red-400'
                        : isOnTrack
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-foreground',
                  )}
                >
                  {stats?.displayPercentage ?? '—'}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
