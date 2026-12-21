import { useState } from 'react'
import { AlertTriangle, Archive, Loader2, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import type { Subject } from '@/types/domain'
import type { SubjectUsageCounts } from '@/features/subjects/useSubjects'

interface BulkDeleteSubjectsDialogProps {
  subjects: Subject[]
  usage: SubjectUsageCounts
  open: boolean
  onClose: () => void
  onConfirmDelete: (subjects: Subject[]) => Promise<void>
  onArchiveInstead?: (subjects: Subject[]) => Promise<void>
}

export function BulkDeleteSubjectsDialog({
  subjects,
  usage,
  open,
  onClose,
  onConfirmDelete,
  onArchiveInstead,
}: BulkDeleteSubjectsDialogProps) {
  const [busyAction, setBusyAction] = useState<'delete' | 'archive' | null>(null)

  if (!open || subjects.length === 0) return null

  const codesList = subjects.map((s) => s.short_code).join(', ')
  const hasSlots = usage.slotCount > 0
  const hasMarkedHistory = usage.markedSessionCount > 0

  async function handleDelete() {
    setBusyAction('delete')
    await onConfirmDelete(subjects)
    setBusyAction(null)
  }

  async function handleArchive() {
    if (!onArchiveInstead) return
    setBusyAction('archive')
    await onArchiveInstead(subjects)
    setBusyAction(null)
  }

  return (
    <Dialog
      open={open}
      onClose={busyAction ? () => undefined : onClose}
      title={`Delete ${subjects.length} subject${subjects.length === 1 ? '' : 's'}?`}
      description={`(${codesList})`}
      className="max-w-md"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {subjects.map((subject) => (
            <span
              key={subject.id}
              className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/40 px-2 py-0.5 text-xs"
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: subject.color_hex }}
                aria-hidden="true"
              />
              <span className="font-mono font-medium text-foreground">{subject.short_code}</span>
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge variant="secondary" className="tabular-nums text-[11px]">
            {usage.slotCount} weekly slot{usage.slotCount === 1 ? '' : 's'}
          </Badge>
          {hasMarkedHistory && (
            <Badge variant="warning" className="tabular-nums text-[11px]">
              {usage.markedSessionCount} marked record{usage.markedSessionCount === 1 ? '' : 's'}
            </Badge>
          )}
        </div>

        {hasSlots || hasMarkedHistory ? (
          <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
              <div className="space-y-1.5">
                {hasSlots && (
                  <p>
                    Delete <strong>{subjects.length}</strong> subject
                    {subjects.length === 1 ? '' : 's'} ({codesList})? This will also remove{' '}
                    <strong>
                      {usage.slotCount} scheduled weekly slot{usage.slotCount === 1 ? '' : 's'}
                    </strong>{' '}
                    from your timetable and calendar.
                  </p>
                )}
                {hasMarkedHistory && (
                  <p>
                    Past attendance logs (
                    <strong>
                      {usage.markedSessionCount} marked record
                      {usage.markedSessionCount === 1 ? '' : 's'}
                    </strong>
                    ) for these subjects will also be permanently deleted. Consider{' '}
                    <strong>archiving</strong> them instead to keep your history.
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-muted-foreground">
            Delete <strong>{subjects.length}</strong> subject
            {subjects.length === 1 ? '' : 's'} ({codesList})? None of them are placed on the
            weekly timetable or have attendance history.
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busyAction !== null}
            onClick={onClose}
          >
            Cancel
          </Button>

          {hasMarkedHistory && onArchiveInstead && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={busyAction !== null}
              onClick={() => void handleArchive()}
            >
              {busyAction === 'archive' ? (
                <Loader2 className="animate-spin" />
              ) : (
                <Archive className="h-3.5 w-3.5" />
              )}
              Archive Selected
            </Button>
          )}

          <Button
            type="button"
            variant="destructive"
            size="sm"
            disabled={busyAction !== null}
            onClick={() => void handleDelete()}
          >
            {busyAction === 'delete' ? (
              <Loader2 className="animate-spin" />
            ) : (
              <Trash2 className="h-3.5 w-3.5" />
            )}
            Delete Selected ({subjects.length})
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
