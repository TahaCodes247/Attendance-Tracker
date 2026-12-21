import { useMemo, useState, type DragEvent } from 'react'
import { Check, Loader2, MapPin, Pencil, Plus, Trash2, X } from 'lucide-react'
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

export type ActiveDragItem =
  | { kind: 'subject'; id: string }
  | { kind: 'slot'; id: string }
  | null

interface WeeklyBuilderGridProps {
  visibleDays: ReadonlyArray<DayOption>
  periodRows: PeriodRow[]
  slots: TimetableSlot[]
  subjectById: Map<string, Subject>
  armedSubjectId: string | null
  activeDrag: ActiveDragItem
  busySlotId: string | null
  editPeriodsMode: boolean
  onToggleEditPeriods: () => void
  onDropSubject: (subjectId: string, dayOfWeek: number, period: PeriodRow) => void
  onMoveSlot: (slotId: string, dayOfWeek: number, period: PeriodRow) => void
  onStartDragSlot: (event: DragEvent<HTMLDivElement>, slot: TimetableSlot) => void
  onEndDrag: () => void
  onSelectSlot: (slot: TimetableSlot) => void
  onRemoveSlot: (slot: TimetableSlot) => void
  onAddPeriod: () => void
  onUpdatePeriod: (
    oldPeriod: PeriodRow,
    newStart: string,
    newEnd: string,
  ) => Promise<{ error: string | null }>
  onDeletePeriod: (period: PeriodRow, rowSlots: TimetableSlot[]) => Promise<void>
}

export function WeeklyBuilderGrid({
  visibleDays,
  periodRows,
  slots,
  subjectById,
  armedSubjectId,
  activeDrag,
  busySlotId,
  editPeriodsMode,
  onToggleEditPeriods,
  onDropSubject,
  onMoveSlot,
  onStartDragSlot,
  onEndDrag,
  onSelectSlot,
  onRemoveSlot,
  onAddPeriod,
  onUpdatePeriod,
  onDeletePeriod,
}: WeeklyBuilderGridProps) {
  const [hoverCellKey, setHoverCellKey] = useState<string | null>(null)
  const [editingPeriodKey, setEditingPeriodKey] = useState<string | null>(null)
  const [editStart, setEditStart] = useState('')
  const [editEnd, setEditEnd] = useState('')
  const [periodError, setPeriodError] = useState<string | null>(null)
  const [savingPeriod, setSavingPeriod] = useState(false)
  const [confirmDeletePeriodKey, setConfirmDeletePeriodKey] = useState<string | null>(null)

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
    event.dataTransfer.dropEffect = activeDrag?.kind === 'slot' ? 'move' : 'copy'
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

    // Prefer React drag state (100% reliable across browsers), falling back to dataTransfer.
    if (activeDrag?.kind === 'subject') {
      onDropSubject(activeDrag.id, dayOfWeek, period)
      return
    }
    if (activeDrag?.kind === 'slot') {
      onMoveSlot(activeDrag.id, dayOfWeek, period)
      return
    }

    const raw = event.dataTransfer.getData('text/plain').trim()
    if (!raw) return
    if (raw.startsWith('slot:')) {
      onMoveSlot(raw.slice(5), dayOfWeek, period)
    } else {
      onDropSubject(raw, dayOfWeek, period)
    }
  }

  function beginEditPeriod(period: PeriodRow) {
    setEditingPeriodKey(period.key)
    setEditStart(period.startTime)
    setEditEnd(period.endTime)
    setPeriodError(null)
    setConfirmDeletePeriodKey(null)
  }

  async function saveEditPeriod(period: PeriodRow) {
    setPeriodError(null)
    if (!editStart || !editEnd || editEnd <= editStart) {
      setPeriodError('End must be after start.')
      return
    }

    setSavingPeriod(true)
    const result = await onUpdatePeriod(period, editStart, editEnd)
    setSavingPeriod(false)

    if (result.error) {
      setPeriodError(result.error)
      return
    }
    setEditingPeriodKey(null)
  }

  async function handleConfirmDeletePeriod(period: PeriodRow, rowSlots: TimetableSlot[]) {
    setSavingPeriod(true)
    await onDeletePeriod(period, rowSlots)
    setSavingPeriod(false)
    setConfirmDeletePeriodKey(null)
  }

  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-border bg-background">
        <table className="w-full min-w-[740px] border-collapse table-fixed">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="w-32 border-r border-border px-2.5 py-2.5 text-left">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    Time
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onToggleEditPeriods()
                      setEditingPeriodKey(null)
                      setConfirmDeletePeriodKey(null)
                      setPeriodError(null)
                    }}
                    title="Edit, add, or remove periods"
                    className={cn(
                      'rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors cursor-pointer',
                      editPeriodsMode
                        ? 'bg-primary/15 text-primary'
                        : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                    )}
                  >
                    {editPeriodsMode ? 'Done' : 'Edit'}
                  </button>
                </div>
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
            {periodRows.length === 0 ? (
              <tr>
                <td
                  colSpan={visibleDays.length + 1}
                  className="px-4 py-10 text-center text-xs text-muted-foreground"
                >
                  No periods yet. Click <strong>+ Add Period</strong> below to create your first
                  time slot.
                </td>
              </tr>
            ) : (
              periodRows.map((period) => {
                const rowSlots = slots.filter(
                  (s) => stripSeconds(s.start_time) === period.startTime,
                )
                const isEditingTime = editingPeriodKey === period.key
                const isConfirmingDelete = confirmDeletePeriodKey === period.key

                return (
                  <tr key={period.key} className="border-b border-border last:border-b-0">
                    {/* Left Editable Time Cell */}
                    <th
                      scope="row"
                      className="h-16 border-r border-border bg-muted/25 px-2 py-2 text-left align-top font-normal"
                    >
                      {isEditingTime ? (
                        <div className="space-y-1.5">
                          <Input
                            type="time"
                            value={editStart}
                            onChange={(e) => setEditStart(e.target.value)}
                            disabled={savingPeriod}
                            aria-label="Period start time"
                            className="h-7 bg-background px-1.5 text-[11px] tabular-nums"
                          />
                          <Input
                            type="time"
                            value={editEnd}
                            onChange={(e) => setEditEnd(e.target.value)}
                            disabled={savingPeriod}
                            aria-label="Period end time"
                            className="h-7 bg-background px-1.5 text-[11px] tabular-nums"
                          />
                          {periodError && (
                            <p className="text-[10px] leading-tight text-destructive">
                              {periodError}
                            </p>
                          )}
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              size="sm"
                              className="h-6 px-2 text-[10px]"
                              disabled={savingPeriod}
                              onClick={() => void saveEditPeriod(period)}
                            >
                              {savingPeriod ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                              Save
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-6 px-1.5 text-[10px]"
                              disabled={savingPeriod}
                              onClick={() => {
                                setEditingPeriodKey(null)
                                setPeriodError(null)
                              }}
                            >
                              <X className="h-3 w-3" />
                            </Button>
                          </div>
                        </div>
                      ) : isConfirmingDelete ? (
                        <div className="space-y-1.5 text-[10px]">
                          <p className="leading-snug text-destructive">
                            Remove {rowSlots.length} class{rowSlots.length === 1 ? '' : 'es'} too?
                          </p>
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="destructive"
                              size="sm"
                              className="h-6 px-2 text-[10px]"
                              disabled={savingPeriod}
                              onClick={() => void handleConfirmDeletePeriod(period, rowSlots)}
                            >
                              Delete
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-6 px-1.5 text-[10px]"
                              disabled={savingPeriod}
                              onClick={() => setConfirmDeletePeriodKey(null)}
                            >
                              No
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-1">
                          <button
                            type="button"
                            onClick={() => beginEditPeriod(period)}
                            title="Click to edit start and end times"
                            className="group/time flex flex-col items-start rounded px-1 py-0.5 text-left transition-colors hover:bg-accent cursor-pointer"
                          >
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums text-foreground">
                              {formatCompactTime(period.startTime)}
                              <Pencil className="h-2.5 w-2.5 text-muted-foreground opacity-0 transition-opacity group-hover/time:opacity-100" />
                            </span>
                            <span className="text-[10px] tabular-nums text-muted-foreground">
                              {formatCompactTime(period.endTime)}
                            </span>
                          </button>

                          {editPeriodsMode && (
                            <button
                              type="button"
                              onClick={() => {
                                if (rowSlots.length > 0) {
                                  setConfirmDeletePeriodKey(period.key)
                                } else {
                                  void handleConfirmDeletePeriod(period, [])
                                }
                              }}
                              title="Delete period row"
                              aria-label={`Delete period ${period.startTime}–${period.endTime}`}
                              className="rounded p-1 text-muted-foreground hover:bg-red-50 hover:text-destructive dark:hover:bg-red-950/60 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      )}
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
                          onDragLeave={(e) => {
                            // Ignore leaves caused by hovering child elements inside the same cell.
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                              setHoverCellKey((curr) => (curr === cellKey ? null : curr))
                            }
                          }}
                          onDrop={(e) => handleCellDrop(e, day.value, period)}
                          onClick={() => {
                            if (armedSubjectId && cellSlots.length === 0) {
                              onDropSubject(armedSubjectId, day.value, period)
                            }
                          }}
                          className={cn(
                            'border-r border-border p-1 align-top transition-colors last:border-r-0',
                            isHovered &&
                              'bg-primary/10 ring-2 ring-inset ring-primary/50',
                            !isHovered &&
                              canTapAssign &&
                              'cursor-pointer hover:bg-primary/[0.06]',
                          )}
                        >
                          {cellSlots.length === 0 ? (
                            <div
                              className={cn(
                                'pointer-events-none flex h-14 items-center justify-center rounded-md text-[10px] transition-colors',
                                isHovered
                                  ? 'font-medium text-primary'
                                  : canTapAssign
                                    ? 'border border-dashed border-primary/35 text-primary/80'
                                    : 'text-transparent',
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
                                    draggable={true}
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
                                      'group relative flex flex-1 overflow-hidden rounded-md border border-border bg-card text-left transition-colors hover:bg-accent/60 cursor-grab active:cursor-grabbing',
                                      isMulti ? 'min-h-[116px]' : 'min-h-[54px]',
                                      isBusy && 'opacity-60',
                                    )}
                                  >
                                    <span
                                      className="pointer-events-none w-1 shrink-0"
                                      style={{ backgroundColor: subject?.color_hex ?? '#5f6f81' }}
                                      aria-hidden="true"
                                    />

                                    <div className="pointer-events-none flex min-w-0 flex-1 flex-col justify-between px-2 py-1.5 pr-5">
                                      <div className="space-y-0.5">
                                        <div className="flex items-center gap-1">
                                          <span className="truncate font-mono text-[11px] font-semibold leading-tight text-foreground">
                                            {subject?.short_code ?? '???'}
                                          </span>
                                          <span className="rounded border border-border/80 bg-muted px-1 text-[9px] font-medium leading-[13px] text-muted-foreground">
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
                                      className="pointer-events-auto absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded text-muted-foreground/70 transition-colors hover:bg-red-50 hover:text-destructive dark:hover:bg-red-950/60 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 cursor-pointer"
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
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Bottom Controls: + Add Period (auto-increments by 1 hour) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onAddPeriod}>
            <Plus className="h-3.5 w-3.5" />
            Add Period
          </Button>
          <Button
            type="button"
            variant={editPeriodsMode ? 'secondary' : 'ghost'}
            size="sm"
            onClick={() => {
              onToggleEditPeriods()
              setEditingPeriodKey(null)
              setConfirmDeletePeriodKey(null)
              setPeriodError(null)
            }}
          >
            {editPeriodsMode ? 'Done Editing Periods' : 'Edit Periods'}
          </Button>
        </div>

        <span className="text-[11px] text-muted-foreground">
          Click any time label to edit it, or click a placed class to adjust room &amp; lab span.
        </span>
      </div>
    </div>
  )
}
