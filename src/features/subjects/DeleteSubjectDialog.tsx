import { useState } from 'react'
import { AlertTriangle, Archive, Loader2, Trash2 } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import type { Subject } from '@/types/domain'
import type { SubjectUsageCounts } from '@/features/subjects/useSubjects'

interface DeleteSubjectDialogProps {
  subject: Subject | null
  usage: SubjectUsageCounts
  onClose: () => void
  onConfirmDelete: (subject: Subject) => Promise<void>
  onArchiveInstead?: (subject: Subject) => Promise<void>
}

export function DeleteSubjectDialog({
  subject,
  usage,
  onClose,
  onConfirmDelete,
  onArchiveInstead,
}: DeleteSubjectDialogProps) {
  const [busyAction, setBusyAction] = useState<'delete' | 'archive' | null>(null)

  if (!subject) return null

  const hasSlots = usage.slotCount > 0
  const hasMarkedHistory = usage.markedSessionCount > 0

  async function handleDelete() {
    if (!subject) return
    setBusyAction('delete')
    await onConfirmDelete(subject)
    setBusyAction(null)
  }

  async function handleArchive() {
    if (!subject || !onArchiveInstead) return
    setBusyAction('archive')
    await onArchiveInstead(subject)
    setBusyAction(null)
  }

  return (
    <Dialog
      open={Boolean(subject)}
      onClose={busyAction ? () => undefined : onClose}
      title={`Delete ${subject.short_code}?`}
      description={`${subject.name} (${subject.subject_type === 'practical' ? 'Practical / Lab' : 'Theory'})`}
      className="max-w-md"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className="h-3 w-3 rounded-full border border-border"
            style={{ backgroundColor: subject.color_hex }}
            aria-hidden="true"
          />
          <Badge variant="outline" className="font-mono text-[11px]">
            {subject.short_code}
          </Badge>
          {hasSlots && (
            <Badge variant="secondary" className="tabular-nums text-[11px]">
              {usage.slotCount} weekly slot{usage.slotCount === 1 ? '' : 's'}
            </Badge>
          )}
          {hasMarkedHistory && (
            <Badge variant="warning" className="tabular-nums text-[11px]">
              {usage.markedSessionCount} marked record{usage.markedSessionCount === 1 ? '' : 's'}
            </Badge>
          )}
        </div>

        {(hasSlots || hasMarkedHistory) ? (
          <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-xs leading-relaxed text-amber-950 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700 dark:text-amber-300" />
              <div className="space-y-1.5">
                {hasSlots && (
                  <p>
                    <strong>{subject.short_code}</strong> is currently placed in{' '}
                    <strong>
                      {usage.slotCount} weekly slot{usage.slotCount === 1 ? '' : 's'}
                    </strong>
                    . Deleting this subject card will also remove those slots from your timetable
                    and calendar.
                  </p>
                )}
                {hasMarkedHistory && (
                  <p>
                    This subject also has{' '}
                    <strong>
                      {usage.markedSessionCount} historical attendance record
                      {usage.markedSessionCount === 1 ? '' : 's'}
                    </strong>{' '}
                    (Present/Absent) that will be permanently deleted. Consider{' '}
                    <strong>archiving</strong> it instead to hide it from the palette while keeping
                    your history.
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : (
          <p className="text-xs leading-relaxed text-muted-foreground">
            This subject is not placed anywhere on the weekly timetable and has no attendance logs.
            Continue to delete it?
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

          {hasMarkedHistory && onArchiveInstead && !subject.is_archived && (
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
              Archive / Hide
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
            Delete Permanently
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
