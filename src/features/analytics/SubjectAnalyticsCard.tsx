import { useState } from 'react'
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, SlidersHorizontal } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { WhatIfSimulator } from '@/features/analytics/WhatIfSimulator'
import type { SubjectAnalyticsItem } from '@/features/analytics/useAnalyticsData'
import { cn } from '@/lib/utils'

interface SubjectAnalyticsCardProps {
  item: SubjectAnalyticsItem
  semesterEndDate: string
}

export function SubjectAnalyticsCard({ item, semesterEndDate }: SubjectAnalyticsCardProps) {
  const { subject, stats, upcomingWeights, safeBunkAllowance, recoveryPlan, usesWeightedSessions } =
    item
  const [showSimulator, setShowSimulator] = useState(false)

  const progressWidth = stats.percentage === null ? 0 : Math.min(100, Math.max(0, stats.percentage))

  return (
    <div className="flex flex-col rounded-lg border border-border bg-background p-4">
      {/* Top Row: Subject Identity & Percentage */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <span
            className="mt-1 h-8 w-1 shrink-0 rounded-full"
            style={{ backgroundColor: subject.color_hex }}
            aria-hidden="true"
          />
          <div className="min-w-0 space-y-1">
            <h3 className="truncate text-sm font-semibold text-foreground">{subject.name}</h3>
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="outline" className="font-mono text-[10px]">
                {subject.short_code}
              </Badge>
              <Badge variant="secondary" className="tabular-nums text-[10px]">
                Target {stats.targetPct}%
              </Badge>
            </div>
          </div>
        </div>

        <div className="text-right shrink-0">
          <p
            className={cn(
              'text-xl font-semibold tabular-nums leading-none tracking-tight',
              stats.status === 'no-classes' && 'text-muted-foreground',
              stats.status === 'on-track' && 'text-emerald-700 dark:text-emerald-400',
              stats.status === 'below-target' && 'text-red-600 dark:text-red-400',
            )}
          >
            {stats.displayPercentage}
          </p>
          <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
            {stats.status === 'no-classes'
              ? 'No classes yet'
              : `${stats.presentUnits}/${stats.conductedUnits} units`}
          </p>
        </div>
      </div>

      {/* Minimalist Progress Bar with Target Tick Mark */}
      <div className="relative mt-4 h-1.5 w-full overflow-visible rounded-full bg-muted">
        <div
          className={cn(
            'h-full rounded-full transition-all',
            stats.status === 'no-classes' && 'bg-muted-foreground/20',
            stats.status === 'on-track' && 'bg-emerald-600',
            stats.status === 'below-target' && 'bg-red-500',
          )}
          style={{ width: `${progressWidth}%` }}
        />
        <span
          className="absolute -top-0.5 h-2.5 w-[2px] -translate-x-1/2 rounded-full bg-foreground/45"
          style={{ left: `${stats.targetPct}%` }}
          title={`Target threshold: ${stats.targetPct}%`}
          aria-hidden="true"
        />
      </div>

      {/* Session Breakdown Row */}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
        {usesWeightedSessions && stats.conductedSessions > 0 && (
          <span>
            {stats.presentSessions}/{stats.conductedSessions} sessions
          </span>
        )}
        <span>{stats.pendingSessions} pending</span>
        {stats.cancelledSessions > 0 && (
          <span>{stats.cancelledSessions} cancelled</span>
        )}
        {stats.rescheduledSessions > 0 && (
          <span>{stats.rescheduledSessions} moved</span>
        )}
      </div>

      {/* Safe Bunk / Recovery Status Callout */}
      <div className="mt-3.5">
        {stats.status === 'no-classes' && (
          <div className="rounded-md border border-border bg-muted/25 px-3 py-2 text-xs text-muted-foreground">
            {stats.cancelledSessions > 0
              ? `No conducted classes yet (${stats.cancelledSessions} cancelled — excluded from attendance math).`
              : 'No classes conducted yet. Once you mark Present or Absent, bunk and recovery limits will appear here.'}
          </div>
        )}

        {stats.status === 'on-track' && (
          <div className="flex items-start gap-2 rounded-md border border-emerald-200/80 bg-emerald-50/60 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/45 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <div className="space-y-0.5">
              {stats.safeBunks > 0 ? (
                <p>
                  Safe to miss{' '}
                  <strong className="font-semibold tabular-nums">{stats.safeBunks}</strong>{' '}
                  attendance {stats.safeBunks === 1 ? 'unit' : 'units'} and stay ≥ {stats.targetPct}%.
                </p>
              ) : (
                <p>
                  Exactly at your <strong className="font-semibold">{stats.targetPct}%</strong>{' '}
                  threshold — avoid missing the next class.
                </p>
              )}

              {upcomingWeights.length > 0 && stats.safeBunks > 0 && (
                <p className="text-[11px] text-emerald-800/90 tabular-nums dark:text-emerald-300/90">
                  From upcoming schedule: up to{' '}
                  <strong>{safeBunkAllowance.sessionsCanSkip}</strong> whole session
                  {safeBunkAllowance.sessionsCanSkip === 1 ? '' : 's'} (
                  {safeBunkAllowance.unitsCanSkip} unit
                  {safeBunkAllowance.unitsCanSkip === 1 ? '' : 's'}).
                </p>
              )}
            </div>
          </div>
        )}

        {stats.status === 'below-target' && (
          <div className="flex items-start gap-2 rounded-md border border-red-200/90 bg-red-50/70 px-3 py-2 text-xs text-red-900 dark:border-red-900 dark:bg-red-950/45 dark:text-red-200">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-600 dark:text-red-400" />
            <div className="space-y-0.5">
              {stats.mustAttend === null ? (
                <p>
                  Reaching <strong>100%</strong> is mathematically unreachable after an absence.
                </p>
              ) : (
                <p>
                  Attend the next{' '}
                  <strong className="font-semibold tabular-nums">{stats.mustAttend}</strong>{' '}
                  consecutive {stats.mustAttend === 1 ? 'unit' : 'units'} to reach{' '}
                  <strong>{stats.targetPct}%</strong>.
                </p>
              )}

              {stats.mustAttend !== null && (
                <p className="text-[11px] text-red-800/90 tabular-nums dark:text-red-300/90">
                  {recoveryPlan.isAchievable ? (
                    <>
                      Achievable within{' '}
                      <strong>{recoveryPlan.sessionsNeeded}</strong> upcoming session
                      {recoveryPlan.sessionsNeeded === 1 ? '' : 's'} ({recoveryPlan.unitsNeeded}{' '}
                      unit{recoveryPlan.unitsNeeded === 1 ? '' : 's'} needed,{' '}
                      {recoveryPlan.unitsAvailable} available).
                    </>
                  ) : (
                    <>
                      Only <strong>{recoveryPlan.unitsAvailable}</strong> scheduled unit
                      {recoveryPlan.unitsAvailable === 1 ? '' : 's'} remain — extra classes will be
                      needed to reach {stats.targetPct}%.
                    </>
                  )}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Expandable What-If Predictor */}
      <div className="mt-3 pt-2 border-t border-border/70">
        <button
          type="button"
          onClick={() => setShowSimulator((prev) => !prev)}
          className="flex w-full items-center justify-between text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer"
        >
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Simulate semester end
          </span>
          {showSimulator ? (
            <ChevronUp className="h-3.5 w-3.5" />
          ) : (
            <ChevronDown className="h-3.5 w-3.5" />
          )}
        </button>

        {showSimulator && (
          <div className="mt-3">
            <WhatIfSimulator
              presentUnits={stats.presentUnits}
              conductedUnits={stats.conductedUnits}
              targetPct={stats.targetPct}
              remainingWeights={upcomingWeights}
              semesterEndDate={semesterEndDate}
              usesWeightedSessions={usesWeightedSessions}
            />
          </div>
        )}
      </div>
    </div>
  )
}
