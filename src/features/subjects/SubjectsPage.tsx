import { useMemo, useState } from 'react'
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  BookOpen,
  FlaskConical,
  Link2,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Trash2,
  User,
} from 'lucide-react'
import { useSemesters } from '@/features/semesters/SemesterContext'
import { SemesterEmptyState } from '@/features/semesters/SemesterEmptyState'
import { usePendingCount } from '@/features/calendar/PendingCountContext'
import { useSubjects, type SubjectUsageCounts } from '@/features/subjects/useSubjects'
import { SubjectFormDialog } from '@/features/subjects/SubjectFormDialog'
import { DeleteSubjectDialog } from '@/features/subjects/DeleteSubjectDialog'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import type { Subject, SubjectInput, SubjectType } from '@/types/domain'

export function SubjectsPage() {
  const { activeSemester, isLoading: loadingSemesters } = useSemesters()
  const { notifyScheduleChanged } = usePendingCount()
  const {
    subjects,
    isLoading: loadingSubjects,
    error,
    createSubject,
    updateSubject,
    toggleArchiveSubject,
    getSubjectUsageCounts,
    deleteSubject,
  } = useSubjects(activeSemester?.id ?? null)

  const [activeTab, setActiveTab] = useState<SubjectType>('theory')
  const [showArchived, setShowArchived] = useState(false)
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null)
  const [archivingId, setArchivingId] = useState<string | null>(null)
  const [deleteTarget, setDeleteTarget] = useState<Subject | null>(null)
  const [deleteUsage, setDeleteUsage] = useState<SubjectUsageCounts>({
    slotCount: 0,
    markedSessionCount: 0,
  })
  const [actionError, setActionError] = useState<string | null>(null)

  const subjectById = useMemo(() => {
    const map = new Map<string, Subject>()
    for (const s of subjects) {
      map.set(s.id, s)
    }
    return map
  }, [subjects])

  const theoryActive = useMemo(
    () => subjects.filter((s) => s.subject_type === 'theory' && !s.is_archived),
    [subjects],
  )
  const practicalActive = useMemo(
    () => subjects.filter((s) => s.subject_type === 'practical' && !s.is_archived),
    [subjects],
  )
  const archivedCount = useMemo(
    () => subjects.filter((s) => s.subject_type === activeTab && s.is_archived).length,
    [activeTab, subjects],
  )

  const visibleSubjects = useMemo(
    () =>
      subjects.filter(
        (s) => s.subject_type === activeTab && (showArchived || !s.is_archived),
      ),
    [activeTab, showArchived, subjects],
  )

  if (loadingSemesters) {
    return (
      <div className="flex min-h-[240px] items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading semester...
      </div>
    )
  }

  if (!activeSemester) {
    return (
      <SemesterEmptyState description="Create your first semester before adding Theory subjects and Practical labs. Each semester keeps its own separate subject list." />
    )
  }

  function openCreateDialog() {
    setEditingSubject(null)
    setActionError(null)
    setDialogOpen(true)
  }

  function openEditDialog(subject: Subject) {
    setEditingSubject(subject)
    setActionError(null)
    setDialogOpen(true)
  }

  async function handleFormSubmit(input: SubjectInput, editingId: string | null) {
    const result = editingId
      ? await updateSubject(editingId, input)
      : await createSubject(input)
    if (!result.error && !editingId) {
      // Switch to the tab of the newly created subject so the user immediately sees it.
      setActiveTab(input.subject_type)
    }
    return { error: result.error }
  }

  async function handleArchiveToggle(subject: Subject) {
    setArchivingId(subject.id)
    setActionError(null)
    const result = await toggleArchiveSubject(subject)
    setArchivingId(null)
    if (result.error) {
      setActionError(result.error)
      return
    }
    notifyScheduleChanged()
  }

  async function handleRequestDelete(subject: Subject) {
    setActionError(null)
    setArchivingId(subject.id)
    const usage = await getSubjectUsageCounts(subject.id)
    setArchivingId(null)
    setDeleteUsage(usage)
    setDeleteTarget(subject)
  }

  async function handleConfirmDelete(subject: Subject) {
    setActionError(null)
    const result = await deleteSubject(subject.id)
    setDeleteTarget(null)
    if (result.error) {
      setActionError(result.error)
      return
    }
    notifyScheduleChanged()
  }

  async function handleArchiveFromDialog(subject: Subject) {
    setActionError(null)
    const result = await toggleArchiveSubject(subject)
    setDeleteTarget(null)
    if (result.error) {
      setActionError(result.error)
      return
    }
    notifyScheduleChanged()
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-foreground">
            {activeSemester.name}
          </h2>
          <p className="text-xs text-muted-foreground">
            Default target{' '}
            <span className="font-medium tabular-nums text-foreground">
              {activeSemester.min_attendance_pct}%
            </span>{' '}
            · Theory and Practical subjects are tracked independently.
          </p>
        </div>

        <Button size="sm" onClick={openCreateDialog}>
          <Plus />
          Add {activeTab === 'theory' ? 'theory subject' : 'practical lab'}
        </Button>
      </div>

      {/* Separated Theory / Practical Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div role="tablist" aria-label="Subject type" className="inline-flex items-center gap-1.5">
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
              {theoryActive.length}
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
              {practicalActive.length}
            </span>
          </button>
        </div>

        {(archivedCount > 0 || showArchived) && (
          <button
            type="button"
            onClick={() => setShowArchived((prev) => !prev)}
            className="text-xs text-muted-foreground hover:text-foreground cursor-pointer"
          >
            {showArchived ? 'Hide archived' : `Show archived (${archivedCount})`}
          </button>
        )}
      </div>

      {/* Error State */}
      {(error || actionError) && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
        >
          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error || actionError}</span>
        </div>
      )}

      {/* Subject List */}
      {loadingSubjects ? (
        <div className="flex min-h-[200px] items-center justify-center text-sm text-muted-foreground">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Loading subjects...
        </div>
      ) : visibleSubjects.length === 0 ? (
        <div className="flex min-h-[240px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-12 text-center">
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
            {activeTab === 'theory'
              ? 'Add lecture courses for this semester. You can set a subtle color and customize the attendance target if needed.'
              : 'Add lab courses separately from theory so their percentages and bunk limits never mix.'}
          </p>
          <Button type="button" variant="outline" size="sm" className="mt-4" onClick={openCreateDialog}>
            <Plus />
            Add {activeTab === 'theory' ? 'theory subject' : 'practical lab'}
          </Button>
        </div>
      ) : (
        <div className="divide-y divide-border rounded-lg border border-border bg-background">
          {visibleSubjects.map((subject) => {
            const effectiveTarget =
              subject.min_attendance_pct ?? activeSemester.min_attendance_pct
            const isCustomTarget = subject.min_attendance_pct !== null
            const paired = subject.paired_subject_id
              ? subjectById.get(subject.paired_subject_id)
              : undefined
            const isArchiving = archivingId === subject.id

            return (
              <div
                key={subject.id}
                className={cn(
                  'flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between',
                  subject.is_archived && 'bg-muted/30 opacity-75',
                )}
              >
                <div className="flex min-w-0 items-start gap-3">
                  {/* Subtle vertical color bar */}
                  <span
                    className="mt-0.5 h-10 w-1 shrink-0 rounded-full"
                    style={{ backgroundColor: subject.color_hex }}
                    aria-hidden="true"
                  />

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-medium text-foreground">
                        {subject.name}
                      </span>
                      <Badge variant="outline" className="font-mono text-[11px]">
                        {subject.short_code}
                      </Badge>
                      {subject.is_archived && <Badge variant="secondary">Archived</Badge>}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span className="tabular-nums">
                        Target <strong className="font-medium text-foreground">{effectiveTarget}%</strong>
                        {!isCustomTarget && ' (sem)'}
                      </span>
                      <span className="tabular-nums">
                        {subject.default_weight === 1
                          ? '1 entry / session'
                          : `${subject.default_weight} units / session`}
                      </span>
                      {subject.default_room && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {subject.default_room}
                        </span>
                      )}
                      {subject.teacher_name && (
                        <span className="inline-flex items-center gap-1">
                          <User className="h-3 w-3" />
                          {subject.teacher_name}
                        </span>
                      )}
                      {paired && (
                        <span className="inline-flex items-center gap-1 text-foreground/80">
                          <Link2 className="h-3 w-3" />
                          Paired: {paired.short_code}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 pl-4 shrink-0 sm:pl-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => openEditDialog(subject)}
                    disabled={isArchiving}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                    <span className="sm:sr-only">Edit</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleArchiveToggle(subject)}
                    disabled={isArchiving}
                    title={subject.is_archived ? 'Restore subject' : 'Archive subject'}
                  >
                    {isArchiving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : subject.is_archived ? (
                      <ArchiveRestore className="h-3.5 w-3.5" />
                    ) : (
                      <Archive className="h-3.5 w-3.5" />
                    )}
                    <span className="sm:sr-only">
                      {subject.is_archived ? 'Restore' : 'Archive'}
                    </span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void handleRequestDelete(subject)}
                    disabled={isArchiving}
                    title="Delete subject"
                    className="text-muted-foreground hover:bg-red-50 hover:text-destructive dark:hover:bg-red-950/60"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="sm:sr-only">Delete</span>
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {/* Create / Edit Subject Modal */}
      <SubjectFormDialog
        open={dialogOpen}
        onClose={() => setDialogOpen(false)}
        activeSemester={activeSemester}
        defaultType={activeTab}
        editingSubject={editingSubject}
        allSubjects={subjects}
        onSubmit={handleFormSubmit}
      />

      {/* Safe Delete / Archive Confirmation */}
      <DeleteSubjectDialog
        subject={deleteTarget}
        usage={deleteUsage}
        onClose={() => setDeleteTarget(null)}
        onConfirmDelete={handleConfirmDelete}
        onArchiveInstead={handleArchiveFromDialog}
      />
    </div>
  )
}
