import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileUp,
  Loader2,
  Minus,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthContext'
import { usePendingCount } from '@/features/calendar/PendingCountContext'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import { formatTime12h } from '@/lib/dates'
import {
  computeTimetableDiff,
  matchExtractedSubject,
} from '@/lib/attendance/timetableDiff'
import {
  applyTimetableImport,
  getNewSubjectsPreview,
  toIncomingDiffSlots,
} from '@/features/timetable-import/applyTimetableImport'
import {
  DAY_OF_WEEK_OPTIONS,
  type ExtractedTimetableSlot,
  type ReviewedTimetableSlot,
  type Semester,
  type Subject,
  type SubjectType,
  type TimetableSlot,
} from '@/types/domain'

type ImportStep = 'upload' | 'review' | 'diff'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const ACCEPTED_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
])

const SECTION_STORAGE_KEY = 'smart_attendance_last_section'

function dayShortLabel(day: number): string {
  return DAY_OF_WEEK_OPTIONS.find((d) => d.value === day)?.short ?? `Day ${day}`
}

function sanitizeFilename(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-80)
}

function makeLocalId(): string {
  return `row_${Math.random().toString(36).slice(2, 10)}`
}

interface TimetableImportModalProps {
  open: boolean
  activeSemester: Semester
  existingSubjects: Subject[]
  existingSlots: TimetableSlot[]
  onClose: () => void
  onApplied: (message: string) => void | Promise<void>
}

export function TimetableImportModal({
  open,
  activeSemester,
  existingSubjects,
  existingSlots,
  onClose,
  onApplied,
}: TimetableImportModalProps) {
  const { user } = useAuth()
  const { refreshPendingCount } = usePendingCount()
  const fileInputRef = useRef<HTMLInputElement>(null)

  const [step, setStep] = useState<ImportStep>('upload')
  const [dragActive, setDragActive] = useState(false)
  const [sectionInput, setSectionInput] = useState<string>(() => {
    try {
      return window.localStorage.getItem(SECTION_STORAGE_KEY) ?? ''
    } catch {
      return ''
    }
  })
  const [electivesInput, setElectivesInput] = useState('')
  const [activeSectionFilter, setActiveSectionFilter] = useState<string>('all')
  const [isProcessing, setIsProcessing] = useState(false)
  const [processingLabel, setProcessingLabel] = useState('')
  const [importId, setImportId] = useState<string | null>(null)
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null)
  const [rows, setRows] = useState<ReviewedTimetableSlot[]>([])
  const [isApplying, setIsApplying] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setStep('upload')
    setDragActive(false)
    setActiveSectionFilter('all')
    setIsProcessing(false)
    setProcessingLabel('')
    setImportId(null)
    setUploadedFileName(null)
    setRows([])
    setIsApplying(false)
    setErrorMessage(null)
  }, [open])

  const activeSubjects = useMemo(
    () => existingSubjects.filter((s) => !s.is_archived),
    [existingSubjects],
  )

  const subjectById = useMemo(
    () => new Map(existingSubjects.map((s) => [s.id, s])),
    [existingSubjects],
  )

  const subjectLabelById = useMemo(
    () => new Map(existingSubjects.map((s) => [s.id, s.short_code])),
    [existingSubjects],
  )

  // Distinct section tags extracted from the uploaded timetable (e.g. "A", "B").
  const detectedSections = useMemo(() => {
    const tags = new Set<string>()
    for (const row of rows) {
      if (row.section_tag) tags.add(row.section_tag.toUpperCase())
    }
    return Array.from(tags).sort()
  }, [rows])

  // Rows kept active by the selected section filter chip (shared lectures always stay included).
  const activeRows = useMemo(() => {
    if (activeSectionFilter === 'all') return rows
    return rows.filter(
      (row) =>
        !row.section_tag ||
        row.section_tag.toUpperCase() === activeSectionFilter.toUpperCase(),
    )
  }, [activeSectionFilter, rows])

  const hiddenBySectionCount = rows.length - activeRows.length

  // Day-completeness check across Monday–Friday (1..5) so truncated AI responses are obvious.
  const weekdayCounts = useMemo(() => {
    const counts = new Map<number, number>()
    for (let d = 1; d <= 7; d += 1) counts.set(d, 0)
    for (const row of activeRows) {
      counts.set(row.day_of_week, (counts.get(row.day_of_week) ?? 0) + 1)
    }
    return counts
  }, [activeRows])

  const missingWeekdays = useMemo(() => {
    const names = [
      { value: 1, label: 'Monday' },
      { value: 2, label: 'Tuesday' },
      { value: 3, label: 'Wednesday' },
      { value: 4, label: 'Thursday' },
      { value: 5, label: 'Friday' },
    ]
    return names.filter((d) => (weekdayCounts.get(d.value) ?? 0) === 0)
  }, [weekdayCounts])

  const diff = useMemo(() => {
    const incoming = toIncomingDiffSlots(activeRows, subjectById)
    return computeTimetableDiff(existingSlots, incoming, subjectLabelById)
  }, [activeRows, existingSlots, subjectById, subjectLabelById])

  const newSubjectsPreview = useMemo(
    () => getNewSubjectsPreview(activeRows, existingSubjects.length),
    [activeRows, existingSubjects.length],
  )

  async function processFile(file: File) {
    if (!supabase || !user) {
      setErrorMessage('Please sign in before uploading a timetable.')
      return
    }
    setErrorMessage(null)

    if (!ACCEPTED_TYPES.has(file.type)) {
      setErrorMessage('Unsupported file type. Upload a PDF, PNG, JPG, or WEBP file.')
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMessage('File is larger than 10 MB. Please upload a smaller image or PDF.')
      return
    }

    setIsProcessing(true)
    setUploadedFileName(file.name)
    setProcessingLabel('Uploading file securely...')

    const filePath = `${user.id}/${Date.now()}_${sanitizeFilename(file.name)}`

    const { error: uploadError } = await supabase.storage
      .from('timetables')
      .upload(filePath, file, { contentType: file.type, upsert: false })

    if (uploadError) {
      setIsProcessing(false)
      setErrorMessage(`Upload failed: ${uploadError.message}`)
      return
    }

    const { data: importRow, error: importInsertError } = await supabase
      .from('timetable_imports')
      .insert({
        user_id: user.id,
        semester_id: activeSemester.id,
        file_path: filePath,
        file_type: file.type,
        status: 'processing',
      })
      .select('id')
      .single()

    if (importInsertError || !importRow) {
      setIsProcessing(false)
      setErrorMessage(importInsertError?.message || 'Could not create timetable import record.')
      return
    }

    setImportId(importRow.id)
    setProcessingLabel('Extracting weekly classes with AI...')

    try {
      const trimmedSection = sectionInput.trim()
      if (trimmedSection) {
        window.localStorage.setItem(SECTION_STORAGE_KEY, trimmedSection)
      }
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }

    const { data: fnData, error: fnError } = await supabase.functions.invoke<{
      import_id?: string
      slots?: ExtractedTimetableSlot[]
      error?: string
    }>('parse-timetable', {
      body: {
        import_id: importRow.id,
        file_path: filePath,
        mime_type: file.type,
        section: sectionInput.trim() || undefined,
        electives: electivesInput.trim() || undefined,
      },
    })

    setIsProcessing(false)

    if (fnError || fnData?.error) {
      let detailedMessage = fnData?.error || ''

      // Supabase wraps non-2xx Edge Function responses in a generic FunctionsHttpError.
      // Read the underlying JSON/text response body to surface the real server message.
      if (!detailedMessage && fnError && typeof fnError === 'object' && 'context' in fnError) {
        const ctx = (fnError as { context?: unknown }).context
        if (ctx instanceof Response) {
          try {
            const payload = (await ctx.clone().json()) as {
              error?: unknown
              error_message?: unknown
              message?: unknown
            }
            if (typeof payload.error === 'string' && payload.error.trim()) {
              detailedMessage = payload.error.trim()
            } else if (typeof payload.error_message === 'string' && payload.error_message.trim()) {
              detailedMessage = payload.error_message.trim()
            } else if (typeof payload.message === 'string' && payload.message.trim()) {
              detailedMessage = payload.message.trim()
            }
          } catch {
            try {
              const text = (await ctx.clone().text()).trim()
              if (text) detailedMessage = text.slice(0, 300)
            } catch {
              // Ignore body read error and fall back below.
            }
          }
        }
      }

      // Final fallback: read `error_message` saved directly on `timetable_imports`.
      if (!detailedMessage) {
        const { data: failedRow } = await supabase
          .from('timetable_imports')
          .select('error_message')
          .eq('id', importRow.id)
          .eq('user_id', user.id)
          .maybeSingle()

        if (failedRow?.error_message) {
          detailedMessage = failedRow.error_message
        }
      }

      setErrorMessage(
        detailedMessage ||
          fnError?.message ||
          'Failed to parse timetable. Make sure the parse-timetable Edge Function and GROQ_API_KEY secret are deployed.',
      )
      return
    }

    const extracted = fnData?.slots ?? []
    if (extracted.length === 0) {
      setErrorMessage('No classes were extracted from this file. Try a clearer image or PDF.')
      return
    }

    const reviewed: ReviewedTimetableSlot[] = extracted.map((slot) => {
      const matched = matchExtractedSubject(
        slot.short_code,
        slot.subject_name,
        slot.subject_type,
        activeSubjects,
      )
      return {
        ...slot,
        localId: makeLocalId(),
        mappedSubjectId: matched ? matched.id : '__new__',
      }
    })

    setRows(reviewed)
    setActiveSectionFilter('all')
    setStep('review')
  }

  function updateRow(localId: string, patch: Partial<ReviewedTimetableSlot>) {
    setRows((prev) =>
      prev.map((row) => (row.localId === localId ? { ...row, ...patch } : row)),
    )
  }

  function addBlankRow() {
    setRows((prev) => [
      ...prev,
      {
        localId: makeLocalId(),
        day_of_week: 1,
        start_time: '09:00',
        end_time: '10:00',
        subject_name: '',
        short_code: '',
        subject_type: 'theory',
        room: null,
        weight: 1,
        mappedSubjectId: '__new__',
      },
    ])
  }

  function removeRow(localId: string) {
    setRows((prev) => prev.filter((row) => row.localId !== localId))
  }

  function proceedToDiff() {
    setErrorMessage(null)

    if (activeRows.length === 0) {
      setErrorMessage('Add or include at least one class row before continuing.')
      return
    }

    for (let i = 0; i < activeRows.length; i += 1) {
      const r = activeRows[i]
      if (r.mappedSubjectId === '__new__' && (!r.subject_name.trim() || !r.short_code.trim())) {
        setErrorMessage(`Row ${i + 1}: enter both a subject name and short code (or map to an existing subject).`)
        return
      }
      if (!r.start_time || !r.end_time || r.end_time <= r.start_time) {
        setErrorMessage(`Row ${i + 1}: end time must be later than start time.`)
        return
      }
      if (!Number.isInteger(r.weight) || r.weight < 1) {
        setErrorMessage(`Row ${i + 1}: weight must be at least 1.`)
        return
      }
    }

    setStep('diff')
  }

  async function handleApply() {
    if (!user || !importId) return
    setIsApplying(true)
    setErrorMessage(null)

    const result = await applyTimetableImport({
      userId: user.id,
      importId,
      activeSemester,
      existingSlots,
      existingSubjects,
      reviewedRows: activeRows,
    })

    setIsApplying(false)

    if (result.error) {
      setErrorMessage(result.error)
      return
    }

    void refreshPendingCount()

    const s = result.summary
    const summaryText = s
      ? `Timetable applied: ${s.addedSlots} added, ${s.changedSlots} changed, ${s.removedSlots} removed${s.subjectsCreated > 0 ? `, ${s.subjectsCreated} new subject${s.subjectsCreated === 1 ? '' : 's'} created` : ''}. ${s.generatedSessions} session${s.generatedSessions === 1 ? '' : 's'} generated.`
      : 'Timetable import applied cleanly.'

    await onApplied(summaryText)
    onClose()
  }

  const dialogTitle =
    step === 'upload'
      ? 'Import timetable from PDF / Image'
      : step === 'review'
        ? 'Review & edit extracted classes'
        : 'Confirm timetable changes'

  const dialogDescription =
    step === 'upload'
      ? `Upload your timetable for ${activeSemester.name}. Nothing is saved to your calendar until you review and approve.`
      : step === 'review'
        ? `Check every extracted slot${uploadedFileName ? ` from ${uploadedFileName}` : ''}. Map to existing subjects or auto-create new ones.`
        : 'Compare the uploaded schedule with your current timetable. Past marked attendance is never altered.'

  return (
    <Dialog
      open={open}
      onClose={isProcessing || isApplying ? () => undefined : onClose}
      title={dialogTitle}
      description={dialogDescription}
      className={step === 'upload' ? 'max-w-lg' : 'max-w-4xl'}
    >
      <div className="space-y-4">
        {/* Step Indicator */}
        <div className="flex items-center gap-2 text-[11px] font-medium text-muted-foreground">
          {(['upload', 'review', 'diff'] as const).map((key, idx) => (
            <div key={key} className="flex items-center gap-2">
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5',
                  step === key
                    ? 'border-primary/40 bg-primary/10 text-primary'
                    : 'border-border bg-muted/30 text-muted-foreground',
                )}
              >
                <span className="tabular-nums">{idx + 1}.</span>
                {key === 'upload' ? 'Upload' : key === 'review' ? 'Review' : 'Compare & Apply'}
              </span>
              {idx < 2 && <span className="text-border">→</span>}
            </div>
          ))}
        </div>

        {/* Error Alert */}
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* STEP 1: Upload */}
        {step === 'upload' && (
          <div className="space-y-4">
            <div
              onDragOver={(e) => {
                e.preventDefault()
                setDragActive(true)
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault()
                setDragActive(false)
                const dropped = e.dataTransfer.files?.[0]
                if (dropped) void processFile(dropped)
              }}
              className={cn(
                'flex min-h-[210px] flex-col items-center justify-center rounded-lg border border-dashed px-6 py-10 text-center transition-colors',
                dragActive ? 'border-primary bg-primary/5' : 'border-border bg-muted/20',
              )}
            >
              {isProcessing ? (
                <div className="flex flex-col items-center gap-3">
                  <Loader2 className="h-7 w-7 animate-spin text-primary" />
                  <div className="space-y-1">
                    <p className="text-sm font-medium text-foreground">{processingLabel}</p>
                    <p className="text-xs text-muted-foreground">{uploadedFileName}</p>
                  </div>
                </div>
              ) : (
                <>
                  <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-background">
                    <FileUp className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    Drag &amp; drop your timetable here
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    PDF, PNG, JPG, or WEBP · Up to 10 MB · Stored privately
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const picked = e.target.files?.[0]
                      if (picked) void processFile(picked)
                      e.target.value = ''
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="mt-4"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <Upload className="h-3.5 w-3.5" />
                    Choose file
                  </Button>
                </>
              )}
            </div>

            {/* Optional Section & Elective Filters */}
            <div className="grid gap-3 rounded-md border border-border bg-muted/20 p-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label htmlFor="import-section" className="text-xs">
                  Your Section (optional)
                </Label>
                <Input
                  id="import-section"
                  placeholder="e.g. A, Section A, or blank for all"
                  value={sectionInput}
                  onChange={(e) => setSectionInput(e.target.value)}
                  disabled={isProcessing}
                  className="h-8 bg-background text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="import-electives" className="text-xs">
                  Your Elective(s) (optional)
                </Label>
                <Input
                  id="import-electives"
                  placeholder="e.g. Entrepreneurship, MC24105"
                  value={electivesInput}
                  onChange={(e) => setElectivesInput(e.target.value)}
                  disabled={isProcessing}
                  className="h-8 bg-background text-xs"
                />
              </div>
            </div>

            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Tip: Use a clear PNG, JPG, or WEBP screenshot for best extraction accuracy. Add your
              section or elective above to skip other sections and &ldquo;Any One&rdquo; options automatically.
            </p>
          </div>
        )}

        {/* STEP 2: Editable Review Grid */}
        {step === 'review' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                Showing <strong className="tabular-nums text-foreground">{activeRows.length}</strong>{' '}
                of <strong className="tabular-nums text-foreground">{rows.length}</strong> slot
                {rows.length === 1 ? '' : 's'}
                {hiddenBySectionCount > 0 && (
                  <span>
                    {' '}
                    ({hiddenBySectionCount} from other section
                    {hiddenBySectionCount === 1 ? '' : 's'} hidden)
                  </span>
                )}
              </p>
              <Button type="button" variant="outline" size="sm" onClick={addBlankRow}>
                <Plus className="h-3.5 w-3.5" />
                Add row
              </Button>
            </div>

            {/* Weekday Completeness Bar & Warning */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {DAY_OF_WEEK_OPTIONS.slice(0, 6).map((d) => {
                  const count = weekdayCounts.get(d.value) ?? 0
                  const isMissingRequired = d.value <= 5 && count === 0
                  return (
                    <span
                      key={d.value}
                      className={cn(
                        'inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[10px] font-medium tabular-nums',
                        isMissingRequired
                          ? 'border-amber-200 bg-amber-50 text-amber-800'
                          : 'border-border bg-muted/30 text-muted-foreground',
                      )}
                    >
                      {d.short}: <strong className="text-foreground">{count}</strong>
                    </span>
                  )
                })}
              </div>

              {missingWeekdays.length > 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900"
                >
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-700" />
                  <span>
                    <strong>{missingWeekdays.map((d) => d.label).join(', ')}</strong> classes were
                    not detected — you can add them manually below or re-run import.
                  </span>
                </div>
              )}
            </div>

            {/* Dynamic Section Filter Chips */}
            {detectedSections.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 rounded-md border border-border bg-muted/20 px-3 py-2">
                <span className="mr-1 text-[11px] font-medium text-muted-foreground">
                  Filter section:
                </span>
                <button
                  type="button"
                  onClick={() => setActiveSectionFilter('all')}
                  className={cn(
                    'rounded-md border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                    activeSectionFilter === 'all'
                      ? 'border-primary/40 bg-primary/10 text-primary'
                      : 'border-border bg-background text-muted-foreground hover:text-foreground',
                  )}
                >
                  All
                </button>
                {detectedSections.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setActiveSectionFilter(sec)}
                    className={cn(
                      'rounded-md border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer',
                      activeSectionFilter === sec
                        ? 'border-primary/40 bg-primary/10 text-primary'
                        : 'border-border bg-background text-muted-foreground hover:text-foreground',
                    )}
                  >
                    Section {sec}
                  </button>
                ))}
                {activeSectionFilter !== 'all' && (
                  <span className="ml-1 text-[10px] text-muted-foreground">
                    Shared lectures stay included.
                  </span>
                )}
              </div>
            )}

            <div className="max-h-[50vh] space-y-2.5 overflow-y-auto pr-1">
              {activeRows.map((row) => (
                <div
                  key={row.localId}
                  className={cn(
                    'grid gap-2.5 rounded-md border p-3 sm:grid-cols-12 sm:items-end',
                    row.is_elective
                      ? 'border-amber-200 bg-amber-50/40'
                      : 'border-border bg-muted/15',
                  )}
                >
                  {/* Row Tags (Section / Elective Option) */}
                  {(row.section_tag || row.is_elective) && (
                    <div className="flex flex-wrap items-center gap-1.5 sm:col-span-12">
                      {row.section_tag && (
                        <Badge variant="outline" className="text-[10px]">
                          Section {row.section_tag}
                        </Badge>
                      )}
                      {row.is_elective && (
                        <Badge variant="warning" className="text-[10px]">
                          Elective option — keep yours, delete others
                        </Badge>
                      )}
                    </div>
                  )}
                  {/* Mapping */}
                  <div className="space-y-1 sm:col-span-3">
                    <label className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Map subject
                    </label>
                    <select
                      value={row.mappedSubjectId}
                      onChange={(e) => {
                        const val = e.target.value
                        if (val === '__new__') {
                          updateRow(row.localId, { mappedSubjectId: '__new__' })
                        } else {
                          const target = subjectById.get(val)
                          updateRow(row.localId, {
                            mappedSubjectId: val,
                            ...(target
                              ? {
                                  subject_name: target.name,
                                  short_code: target.short_code,
                                  subject_type: target.subject_type,
                                }
                              : {}),
                          })
                        }
                      }}
                      className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <option value="__new__">+ Create new subject</option>
                      {activeSubjects.map((s) => (
                        <option key={s.id} value={s.id}>
                          [{s.subject_type === 'practical' ? 'Lab' : 'T'}] {s.short_code} — {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Subject Name */}
                  <div className="space-y-1 sm:col-span-3">
                    <label className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Subject name
                    </label>
                    <Input
                      value={row.subject_name}
                      disabled={row.mappedSubjectId !== '__new__'}
                      onChange={(e) => updateRow(row.localId, { subject_name: e.target.value })}
                      placeholder="Database Systems"
                      className="h-8 bg-background text-xs"
                    />
                  </div>

                  {/* Code */}
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Code
                    </label>
                    <Input
                      value={row.short_code}
                      disabled={row.mappedSubjectId !== '__new__'}
                      onChange={(e) =>
                        updateRow(row.localId, { short_code: e.target.value.toUpperCase() })
                      }
                      placeholder="DBMS"
                      className="h-8 bg-background font-mono text-xs"
                    />
                  </div>

                  {/* Type */}
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Type
                    </label>
                    <select
                      value={row.subject_type}
                      disabled={row.mappedSubjectId !== '__new__'}
                      onChange={(e) =>
                        updateRow(row.localId, { subject_type: e.target.value as SubjectType })
                      }
                      className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs disabled:opacity-60"
                    >
                      <option value="theory">Theory</option>
                      <option value="practical">Practical</option>
                    </select>
                  </div>

                  {/* Day */}
                  <div className="space-y-1 sm:col-span-2">
                    <label className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Day
                    </label>
                    <select
                      value={row.day_of_week}
                      onChange={(e) =>
                        updateRow(row.localId, { day_of_week: Number.parseInt(e.target.value, 10) })
                      }
                      className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs"
                    >
                      {DAY_OF_WEEK_OPTIONS.map((d) => (
                        <option key={d.value} value={d.value}>
                          {d.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Start Time */}
                  <div className="space-y-1 sm:col-span-3">
                    <label className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Start
                    </label>
                    <Input
                      type="time"
                      value={row.start_time}
                      onChange={(e) => updateRow(row.localId, { start_time: e.target.value })}
                      className="h-8 bg-background text-xs tabular-nums"
                    />
                  </div>

                  {/* End Time */}
                  <div className="space-y-1 sm:col-span-3">
                    <label className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      End
                    </label>
                    <Input
                      type="time"
                      value={row.end_time}
                      onChange={(e) => updateRow(row.localId, { end_time: e.target.value })}
                      className="h-8 bg-background text-xs tabular-nums"
                    />
                  </div>

                  {/* Room */}
                  <div className="space-y-1 sm:col-span-3">
                    <label className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                      Room
                    </label>
                    <Input
                      value={row.room ?? ''}
                      onChange={(e) =>
                        updateRow(row.localId, { room: e.target.value || null })
                      }
                      placeholder="Optional"
                      className="h-8 bg-background text-xs"
                    />
                  </div>

                  {/* Weight + Delete */}
                  <div className="flex items-end justify-between gap-2 sm:col-span-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                        Units
                      </label>
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          disabled={row.weight <= 1}
                          onClick={() => updateRow(row.localId, { weight: Math.max(1, row.weight - 1) })}
                          aria-label="Decrease weight"
                        >
                          <Minus className="h-3 w-3" />
                        </Button>
                        <span className="w-6 text-center text-xs font-medium tabular-nums">
                          {row.weight}
                        </span>
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => updateRow(row.localId, { weight: row.weight + 1 })}
                          aria-label="Increase weight"
                        >
                          <Plus className="h-3 w-3" />
                        </Button>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-muted-foreground hover:bg-red-50 hover:text-destructive"
                      aria-label="Delete extracted row"
                      onClick={() => removeRow(row.localId)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border">
              <Button type="button" variant="outline" size="sm" onClick={() => setStep('upload')}>
                <ArrowLeft className="h-3.5 w-3.5" />
                Upload different file
              </Button>
              <Button type="button" size="sm" onClick={proceedToDiff}>
                Compare changes
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}

        {/* STEP 3: Change Comparison Diff */}
        {step === 'diff' && (
          <div className="space-y-4">
            {/* Summary Counts */}
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-md border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
                <p className="text-[11px] font-medium text-emerald-800">Added</p>
                <p className="text-lg font-semibold tabular-nums text-emerald-900">
                  {diff.added.length}
                </p>
              </div>
              <div className="rounded-md border border-blue-200 bg-blue-50/70 px-3 py-2.5">
                <p className="text-[11px] font-medium text-blue-800">Changed</p>
                <p className="text-lg font-semibold tabular-nums text-blue-900">
                  {diff.changed.length}
                </p>
              </div>
              <div className="rounded-md border border-amber-200 bg-amber-50/70 px-3 py-2.5">
                <p className="text-[11px] font-medium text-amber-800">Removed</p>
                <p className="text-lg font-semibold tabular-nums text-amber-900">
                  {diff.removed.length}
                </p>
              </div>
              <div className="rounded-md border border-border bg-muted/30 px-3 py-2.5">
                <p className="text-[11px] font-medium text-muted-foreground">Unchanged</p>
                <p className="text-lg font-semibold tabular-nums text-foreground">
                  {diff.unchanged.length}
                </p>
              </div>
            </div>

            {/* New Subjects to Auto-Create */}
            {newSubjectsPreview.length > 0 && (
              <div className="rounded-md border border-border bg-muted/20 p-3">
                <p className="mb-2 text-xs font-medium text-foreground">
                  New subjects to be created ({newSubjectsPreview.length})
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {newSubjectsPreview.map((subj) => (
                    <span
                      key={subj.key}
                      className="inline-flex items-center gap-1.5 rounded-md border border-border bg-background px-2 py-1 text-xs"
                    >
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: subj.color_hex }}
                      />
                      <span className="font-medium">{subj.short_code}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {subj.subject_type === 'practical' ? 'Lab' : 'Theory'}
                      </span>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Diff Details */}
            <div className="max-h-[40vh] space-y-3 overflow-y-auto pr-1">
              {diff.added.length === 0 &&
                diff.changed.length === 0 &&
                diff.removed.length === 0 && (
                  <div className="rounded-md border border-border bg-muted/20 p-6 text-center text-xs text-muted-foreground">
                    No differences detected — your active timetable already matches this upload.
                  </div>
                )}

              {diff.added.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-emerald-800">Added slots</p>
                  <div className="divide-y divide-border rounded-md border border-emerald-200 bg-background">
                    {diff.added.map((slot) => (
                      <div key={slot.localId} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                        <span className="font-medium text-foreground">
                          {dayShortLabel(slot.day_of_week)} · {slot.subjectLabel}
                        </span>
                        <span className="tabular-nums text-muted-foreground">
                          {formatTime12h(slot.start_time)} – {formatTime12h(slot.end_time)}
                          {slot.room ? ` · ${slot.room}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {diff.changed.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-blue-800">Changed slots</p>
                  <div className="divide-y divide-border rounded-md border border-blue-200 bg-background">
                    {diff.changed.map((pair) => (
                      <div key={pair.existing.id} className="space-y-0.5 px-3 py-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-foreground">
                            {dayShortLabel(pair.existing.day_of_week)} · {pair.existingLabel}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            Updated
                          </Badge>
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {pair.changes.join(' · ')}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {diff.removed.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-amber-800">
                    Removed slots (past marked attendance stays preserved)
                  </p>
                  <div className="divide-y divide-border rounded-md border border-amber-200 bg-background">
                    {diff.removed.map((item) => (
                      <div key={item.existing.id} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
                        <span className="font-medium text-foreground">
                          {dayShortLabel(item.existing.day_of_week)} · {item.existingLabel}
                        </span>
                        <span className="tabular-nums text-muted-foreground line-through">
                          {formatTime12h(item.existing.start_time)} –{' '}
                          {formatTime12h(item.existing.end_time)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-border">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={isApplying}
                onClick={() => setStep('review')}
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Back to review
              </Button>
              <Button type="button" size="sm" disabled={isApplying} onClick={() => void handleApply()}>
                {isApplying ? <Loader2 className="animate-spin" /> : <CheckCircle2 />}
                Apply to Timetable
              </Button>
            </div>
          </div>
        )}
      </div>
    </Dialog>
  )
}
