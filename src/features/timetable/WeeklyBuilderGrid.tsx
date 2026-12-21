import { useMemo, useState, type DragEvent, type FormEvent } from 'react'
import { Loader2, MapPin, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { stripSeconds } from '@/lib/dates'
import {
  computeSlotRowSpan,
  formatCompactTime,
  type PeriodRow,
} from '@/features/timetable/timetablePeriods'
import type { Subject, TimetableSlot } from '@/types/domain'

export interface DayOption {
  value: number
  label: string
  short: string
}

interface WeeklyBuilderGridProps {
  visibleDays: ReadonlyArray<DayOption>
  periodRows: PeriodRow[]
  slots: TimetableSlot[]
  subjectById: Map<string, Subject>
  armedSubjectId: string | null
  busySlotId: string | null
  onDropSubject: (subjectId: string, dayOfWeek: number, period: PeriodRow) => void
  onMoveSlot: (slotId: string, dayOfWeek: number, period: PeriodRow) => void
  onStartDragSlot: (event: DragEvent<HTMLDivElement>, slot: TimetableSlot) => void
  onEndDrag: () => void
  onSelectSlot: (slot: TimetableSlot) => void
  onRemoveSlot: (slot: TimetableSlot) => void
  onAddCustomPeriod: (startTime: string, endTime: string) => void
  onRemoveCustomPeriod: (key: string) => void
}

export function WeeklyBuilderGrid({
  visibleDays,
  periodRows,
  slots,
  subjectById,
  armedSubjectId,
  busySlotId,
  onDropSubject,
  onMoveSlot,
  onStartDragSlot,
  onEndDrag,
  onSelectSlot,
  onRemoveSlot,
  onAddCustomPeriod,
  onRemoveCustomPeriod,
}: WeeklyBuilderGridProps) {
  const [hoverCellKey, setHoverCellKey] = useState<string | null>(null)
  const [addingPeriod, setAddingPeriod] = useState(false)
  const [newStart, setNewStart] = useState('17:30')
  const [newEnd, setNewEnd] = useState('18:20')
  const [periodError, setPeriodError] = useState<string | null>(null)

  // Map (day_of_week, startTime) -> slots starting in that cell.
  const slotsByCell = useMemo(() => {
    const map = new Map<string, TimetableSlot[]>()
    for (const slot of slots) {
      const start = stripSeconds(slot.start_time)
      const key = `${slot.day_of_week}_${start}`
      const list = map.get(key)
      if (list) list.push(slot)
      else map.set(key, [slot])
    }
    return map
  }, [slots])

  // Track cells covered vertically by a multi-period continuous lab (`rowSpan > 1`).
  const { coveredCells, cellRowSpans } = useMemo(() => {
    const covered = new Set<string>()
    const spans = new Map<string, number>()

    for (const day of visibleDays) {
      for (let rowIdx = 0; rowIdx < periodRows.length; rowIdx += 1) {
        const period = periodRows[rowIdx]
        const cellKey = `${day.value}_${period.startTime}`
        const cellSlots = slotsByCell.get(cellKey)
        if (!cellSlots || cellSlots.length === 0) continue

        let maxSpan = 1
        for (const slot of cellSlots) {
          const s = computeSlotRowSpan(slot, periodRows, rowIdx)
          if (s > maxSpan) maxSpan = s
        }

        if (maxSpan > 1) {
          spans.set(cellKey, maxSpan)
          for (let offset = 1; offset < maxSpan; offset += 1) {
            if (rowIdx + offset < periodRows.length) {
              covered.add(`${day.value}_${periodRows[rowIdx + offset].startTime}`)
            }
          }
        }
      }
    }

    return { coveredCells: covered, cellRowSpans: spans }
  }, [periodRows, slotsByCell, visibleDays])

  function handleCellDragOver(event: DragEvent<HTMLTableCellElement>, cellKey: string) {
    event.preventDefault()
    event.dataTransfer.dropEffect = 'move'
    if (hoverCellKey !== cellKey) {
      setHoverCellKey(cellKey)
    }
  }

  function handleCellDrop(
    event: DragEvent<HTMLTableCellElement>,
    dayOfWeek: number,
    period: PeriodRow,
  ) {
    event.preventDefault()
    setHoverCellKey(null)

    const raw = event.dataTransfer.getData('text/plain')
    if (!raw) return

    try {
      const payload = JSON.parse(raw) as
        | { kind: 'subject'; subjectId: string }
        | { kind: 'slot'; slotId: string }
      if (payload.kind === 'subject' && payload.subjectId) {
        onDropSubject(payload.subjectId, dayOfWeek, period)
      } else if (payload.kind === 'slot' && payload.slotId) {
        onMoveSlot(payload.slotId, dayOfWeek, period)
      }
    } catch {
      // Ignore unrelated drags.
    }
  }

  function handleAddPeriodSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPeriodError(null)
    if (!newStart || !newEnd || newEnd <= newStart) {
      setPeriodError('End time must be later than start time.')
      return
    }
    onAddCustomPeriod(newStart, newEnd)
    setAddingPeriod(false)
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-border bg-background">
        <table className="w-full min-w-[700px] border-collapse table-fixed">
          <thead>
            <tr className="border-b border-border bg-muted/35">
              <th className="w-24 border-r border-border px-2.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Time
              </th>
              {visibleDays.map((day) => (
                <th
                  key={day.value}
                  className="border-r border-border px-2 py-2.5 text-center text-xs font-semibold text-foreground last:border-r-0"
                >
                  {day.label}
                </th>
              ))}
            </tr>
          </thead>

          <tbody>
            {periodRows.map((period) => {
              const rowHasSlots = visibleDays.some(
                (day) => (slotsByCell.get(`${day.value}_${period.startTime}`)?.length ?? 0) > 0,
              )

              return (
                <tr key={period.key} className="border-b border-border last:border-b-0">
                  {/* Left Period Label */}
                  <th
                    scope="row"
                    className="h-16 border-r border-border bg-muted/20 px-2.5 py-2 text-left align-top font-normal"
                  >
                    <div className="flex items-start justify-between gap-1">
                      <div className="tabular-nums leading-tight">
                        <p className="text-[11px] font-semibold text-foreground">
                          {formatCompactTime(period.startTime)}
                        </p>
                        <p className="text-[10px] text-muted-foreground">
                          {formatCompactTime(period.endTime)}
                        </p>
                      </div>
                      {period.isCustom && !rowHasSlots && (
                        <button
                          type="button"
                          onClick={() => onRemoveCustomPeriod(period.key)}
                          title="Remove empty custom period"
                          aria-label={`Remove ${period.startTime}–${period.endTime}`}
                          className="rounded p-0.5 text-muted-foreground/60 hover:bg-accent hover:text-foreground cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  </th>

                  {/* Day Cells */}
                  {visibleDays.map((day) => {
                    const cellKey = `${day.value}_${period.startTime}`
                    if (coveredCells.has(cellKey)) {
                      return null
                    }

                    const cellSlots = slotsByCell.get(cellKey) ?? []
                    const rowSpan = cellRowSpans.get(cellKey) ?? 1
                    const isHovered = hoverCellKey === cellKey
                    const canTapAssign = Boolean(armedSubjectId) && cellSlots.length === 0

                    return (
                      <td
                        key={cellKey}
                        rowSpan={rowSpan}
                        onDragOver={(e) => handleCellDragOver(e, cellKey)}
                        onDragLeave={() => {
                          if (hoverCellKey === cellKey) setHoverCellKey(null)
                        }}
                        onDrop={(e) => handleCellDrop(e, day.value, period)}
                        onClick={() => {
                          if (armedSubjectId && cellSlots.length === 0) {
                            onDropSubject(armedSubjectId, day.value, period)
                          }
                        }}
                        className={cn(
                          'border-r border-border p-1 align-top transition-colors last:border-r-0',
                          isHovered && 'bg-primary/[0.08] ring-2 ring-inset ring-primary/40',
                          !isHovered && canTapAssign && 'cursor-pointer hover:bg-primary/[0.05]',
                        )}
                      >
                        {cellSlots.length === 0 ? (
                          <div
                            className={cn(
                              'flex h-14 items-center justify-center rounded-md text-[10px] transition-colors',
                              isHovered
                                ? 'font-medium text-primary'
                                : canTapAssign
                                  ? 'border border-dashed border-primary/30 text-primary/70'
                                  : 'text-transparent hover:text-muted-foreground/50',
                            )}
                          >
                            {isHovered ? 'Drop here' : canTapAssign ? 'Tap to place' : ''}
                          </div>
                        ) : (
                          <div className="flex h-full flex-col gap-1">
                            {cellSlots.map((slot) => {
                              const subject = subjectById.get(slot.subject_id)
                              const roomLabel = slot.room || subject?.default_room
                              const isBusy = busySlotId === slot.id
                              const isMulti = rowSpan > 1

                              return (
                                <div
                                  key={slot.id}
                                  draggable
                                  onDragStart={(e) => {
                                    e.stopPropagation()
                                    onStartDragSlot(e, slot)
                                  }}
                                  onDragEnd={onEndDrag}
                                  onClick={(e) => {
                                    e.stopPropagation()
                                    onSelectSlot(slot)
                                  }}
                                  role="button"
                                  tabIndex={0}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter' || e.key === ' ') {
                                      e.preventDefault()
                                      onSelectSlot(slot)
                                    }
                                  }}
                                  title={`${subject?.name ?? 'Class'} (${stripSeconds(slot.start_time)}–${stripSeconds(slot.end_time)}) — Drag to move or click to edit`}
                                  className={cn(
                                    'group relative flex flex-1 overflow-hidden rounded-md border border-border bg-muted/20 text-left transition-colors hover:bg-muted/45 cursor-grab active:cursor-grabbing',
                                    isMulti ? 'min-h-[116px]' : 'min-h-[54px]',
                                    isBusy && 'opacity-60',
                                  )}
                                >
                                  <span
                                    className="w-1 shrink-0"
                                    style={{ backgroundColor: subject?.color_hex ?? '#5f6f81' }}
                                    aria-hidden="true"
                                  />

                                  <div className="flex min-w-0 flex-1 flex-col justify-between px-2 py-1.5 pr-5">
                                    <div className="space-y-0.5">
                                      <div className="flex items-center gap-1">
                                        <span className="truncate font-mono text-[11px] font-semibold leading-tight text-foreground">
                                          {subject?.short_code ?? '???'}
                                        </span>
                                        <span className="rounded border border-border/80 bg-background px-1 text-[9px] font-medium leading-[13px] text-muted-foreground">
                                          {subject?.subject_type === 'practical' ? 'L' : 'T'}
                                        </span>
                                      </div>

                                      {isMulti && subject?.name && (
                                        <p className="line-clamp-2 text-[10px] leading-tight text-muted-foreground">
                                          {subject.name}
                                        </p>
                                      )}
                                    </div>

                                    <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] tabular-nums text-muted-foreground">
                                      {isMulti && (
                                        <span>
                                          {formatCompactTime(slot.start_time)}–
                                          {formatCompactTime(slot.end_time)}
                                        </span>
                                      )}
                                      {roomLabel && (
                                        <span className="inline-flex items-center gap-0.5 truncate">
                                          <MapPin className="h-2.5 w-2.5 shrink-0" />
                                          {roomLabel}
                                        </span>
                                      )}
                                      {slot.weight > 1 && (
                                        <span className="font-medium text-foreground/80">
                                          {slot.weight}u
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {/* Quick Remove Button (`×`) */}
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={(e) => {
                                      e.stopPropagation()
                                      onRemoveSlot(slot)
                                    }}
                                    aria-label={`Remove ${subject?.short_code ?? 'class'}`}
                                    title="Remove class from timetable"
                                    className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded text-muted-foreground/70 transition-colors hover:bg-red-50 hover:text-destructive sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 cursor-pointer"
                                  >
                                    {isBusy ? (
                                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                    ) : (
                                      <X className="h-3 w-3" />
                                    )}
                                  </button>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </td>
                    )
                  })}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {/* Add Custom Time Slot Bar */}
      {addingPeriod ? (
        <form
          onSubmit={handleAddPeriodSubmit}
          className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-muted/20 p-2.5"
        >
          <span className="text-xs font-medium text-foreground">New period:</span>
          <Input
            type="time"
            value={newStart}
            onChange={(e) => setNewStart(e.target.value)}
            className="h-8 w-28 bg-background text-xs tabular-nums"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <Input
            type="time"
            value={newEnd}
            onChange={(e) => setNewEnd(e.target.value)}
            className="h-8 w-28 bg-background text-xs tabular-nums"
          />
          <Button type="submit" size="sm" className="h-8">
            Add
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-8"
            onClick={() => {
              setAddingPeriod(false)
              setPeriodError(null)
            }}
          >
            Cancel
          </Button>
          {periodError && (
            <span className="text-xs text-red-600">{periodError}</span>
          )}
        </form>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAddingPeriod(true)}
          >
            <Plus className="h-3.5 w-3.5" />
            Add Time Slot
          </Button>
          <span className="text-[11px] text-muted-foreground">
            Tip: Click any placed class to change its room or expand it into a 2–3 hour lab.
          </span>
        </div>
      )}
    </div>
  )
}
