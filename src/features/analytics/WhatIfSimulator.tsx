import { useMemo, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { simulateSemesterEnd } from '@/lib/attendance/calculator'
import { formatDateShort } from '@/lib/dates'
import { cn } from '@/lib/utils'

interface WhatIfSimulatorProps {
  presentUnits: number
  conductedUnits: number
  targetPct: number
  remainingWeights: number[]
  semesterEndDate: string
  usesWeightedSessions: boolean
}

export function WhatIfSimulator({
  presentUnits,
  conductedUnits,
  targetPct,
  remainingWeights,
  semesterEndDate,
  usesWeightedSessions,
}: WhatIfSimulatorProps) {
  const totalRemaining = remainingWeights.length
  const [attendCount, setAttendCount] = useState<number>(totalRemaining)

  const clampedAttend = Math.max(0, Math.min(totalRemaining, attendCount))

  const result = useMemo(
    () =>
      simulateSemesterEnd(
        presentUnits,
        conductedUnits,
        targetPct,
        remainingWeights,
        clampedAttend,
      ),
    [clampedAttend, conductedUnits, presentUnits, remainingWeights, targetPct],
  )

  if (totalRemaining === 0) {
    return (
      <div className="rounded-md border border-border bg-muted/25 p-3 text-xs text-muted-foreground">
        No remaining scheduled pending sessions left before {formatDateShort(semesterEndDate)}.
        Add extra classes on the calendar if you need to raise this percentage.
      </div>
    )
  }

  const presets = [
    { label: 'All', value: totalRemaining },
    { label: '80%', value: Math.ceil(totalRemaining * 0.8) },
    { label: '50%', value: Math.ceil(totalRemaining * 0.5) },
    { label: 'None', value: 0 },
  ]

  return (
    <div className="space-y-3 rounded-md border border-border bg-muted/25 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-foreground">
          Semester-end forecast (until {formatDateShort(semesterEndDate)})
        </p>
        <div className="flex items-center gap-1">
          {presets.map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => setAttendCount(preset.value)}
              className={cn(
                'rounded border px-2 py-0.5 text-[10px] font-medium transition-colors cursor-pointer',
                clampedAttend === preset.value
                  ? 'border-primary/40 bg-primary/10 text-primary'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground',
              )}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Interactive Slider + Stepper */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>
            If I attend{' '}
            <strong className="font-semibold tabular-nums text-foreground">{clampedAttend}</strong>{' '}
            of the remaining{' '}
            <strong className="font-semibold tabular-nums text-foreground">{totalRemaining}</strong>{' '}
            scheduled class{totalRemaining === 1 ? '' : 'es'}
            {usesWeightedSessions && (
              <span className="tabular-nums">
                {' '}
                ({result.attendedUnits}/{result.totalRemainingUnits} units)
              </span>
            )}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7 shrink-0"
            aria-label="Decrease attended classes"
            disabled={clampedAttend <= 0}
            onClick={() => setAttendCount((prev) => Math.max(0, Math.min(totalRemaining, prev) - 1))}
          >
            <Minus className="h-3 w-3" />
          </Button>
          <input
            type="range"
            min={0}
            max={totalRemaining}
            step={1}
            value={clampedAttend}
            onChange={(e) => setAttendCount(Number.parseInt(e.target.value, 10))}
            aria-label="Remaining classes to attend"
            className="h-1.5 flex-1 accent-primary cursor-pointer"
          />
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-7 w-7 shrink-0"
            aria-label="Increase attended classes"
            disabled={clampedAttend >= totalRemaining}
            onClick={() =>
              setAttendCount((prev) => Math.max(0, Math.min(totalRemaining, prev) + 1))
            }
          >
            <Plus className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {/* Projected Outcome */}
      <div className="flex items-center justify-between gap-3 rounded-md border border-border bg-background px-3 py-2">
        <div className="text-[11px] text-muted-foreground tabular-nums">
          Projected: {result.projectedPresentUnits}/{result.projectedConductedUnits} units
          {result.skippedSessions > 0 && (
            <span>
              {' '}
              · Skip {result.skippedSessions} ({result.skippedUnits}u)
            </span>
          )}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span
            className={cn(
              'text-sm font-semibold tabular-nums',
              result.projectedPercentage === null
                ? 'text-muted-foreground'
                : result.meetsTarget
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-600 dark:text-red-400',
            )}
          >
            {result.displayProjectedPercentage}
          </span>
          {result.projectedPercentage !== null && (
            <span
              className={cn(
                'rounded px-1.5 py-0.5 text-[10px] font-medium',
                result.meetsTarget
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300',
              )}
            >
              {result.meetsTarget ? 'Meets target' : `Below ${targetPct}%`}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
