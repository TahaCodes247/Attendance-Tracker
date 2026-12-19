import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { AlertCircle, Check, Loader2, Minus, Plus } from 'lucide-react'
import { Dialog } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import {
  MAX_ALLOWED_ATTENDANCE_PCT,
  MIN_ALLOWED_ATTENDANCE_PCT,
  SUBJECT_COLORS,
  type Semester,
  type Subject,
  type SubjectInput,
  type SubjectType,
} from '@/types/domain'

interface SubjectFormDialogProps {
  open: boolean
  onClose: () => void
  activeSemester: Semester
  defaultType: SubjectType
  editingSubject: Subject | null
  allSubjects: Subject[]
  onSubmit: (input: SubjectInput, editingId: string | null) => Promise<{ error: string | null }>
}

export function SubjectFormDialog({
  open,
  onClose,
  activeSemester,
  defaultType,
  editingSubject,
  allSubjects,
  onSubmit,
}: SubjectFormDialogProps) {
  const [name, setName] = useState('')
  const [shortCode, setShortCode] = useState('')
  const [subjectType, setSubjectType] = useState<SubjectType>(defaultType)
  const [colorHex, setColorHex] = useState<string>(SUBJECT_COLORS[0].hex)
  const [useSemesterTarget, setUseSemesterTarget] = useState(true)
  const [customMinPct, setCustomMinPct] = useState<number>(activeSemester.min_attendance_pct)
  const [defaultWeight, setDefaultWeight] = useState<number>(1)
  const [defaultRoom, setDefaultRoom] = useState('')
  const [teacherName, setTeacherName] = useState('')
  const [pairedSubjectId, setPairedSubjectId] = useState<string>('')

  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setErrorMessage(null)

    if (editingSubject) {
      setName(editingSubject.name)
      setShortCode(editingSubject.short_code)
      setSubjectType(editingSubject.subject_type)
      setColorHex(editingSubject.color_hex)
      if (editingSubject.min_attendance_pct === null) {
        setUseSemesterTarget(true)
        setCustomMinPct(activeSemester.min_attendance_pct)
      } else {
        setUseSemesterTarget(false)
        setCustomMinPct(editingSubject.min_attendance_pct)
      }
      setDefaultWeight(editingSubject.default_weight)
      setDefaultRoom(editingSubject.default_room ?? '')
      setTeacherName(editingSubject.teacher_name ?? '')
      setPairedSubjectId(editingSubject.paired_subject_id ?? '')
    } else {
      setName('')
      setShortCode('')
      setSubjectType(defaultType)
      // Pick a varied muted color based on how many subjects already exist.
      setColorHex(SUBJECT_COLORS[allSubjects.length % SUBJECT_COLORS.length].hex)
      setUseSemesterTarget(true)
      setCustomMinPct(activeSemester.min_attendance_pct)
      setDefaultWeight(1)
      setDefaultRoom('')
      setTeacherName('')
      setPairedSubjectId('')
    }
  }, [activeSemester.min_attendance_pct, allSubjects.length, defaultType, editingSubject, open])

  // Offer opposite-type subjects from the same semester for optional visual grouping.
  const pairableSubjects = useMemo(() => {
    const oppositeType: SubjectType = subjectType === 'theory' ? 'practical' : 'theory'
    return allSubjects.filter(
      (s) =>
        s.subject_type === oppositeType &&
        s.id !== editingSubject?.id &&
        (!s.is_archived || s.id === pairedSubjectId),
    )
  }, [allSubjects, editingSubject?.id, pairedSubjectId, subjectType])

  function handleTypeChange(nextType: SubjectType) {
    setSubjectType(nextType)
    setPairedSubjectId('')
  }

  function adjustCustomPct(delta: number) {
    setCustomMinPct((prev) =>
      Math.min(MAX_ALLOWED_ATTENDANCE_PCT, Math.max(MIN_ALLOWED_ATTENDANCE_PCT, prev + delta)),
    )
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage(null)

    if (!name.trim()) {
      setErrorMessage('Please enter a subject name.')
      return
    }

    if (!shortCode.trim()) {
      setErrorMessage('Please enter a short code (e.g. DSA or DBMS-L).')
      return
    }

    if (!useSemesterTarget) {
      if (
        !Number.isInteger(customMinPct) ||
        customMinPct < MIN_ALLOWED_ATTENDANCE_PCT ||
        customMinPct > MAX_ALLOWED_ATTENDANCE_PCT
      ) {
        setErrorMessage(
          `Minimum attendance must be a whole number between ${MIN_ALLOWED_ATTENDANCE_PCT}% and ${MAX_ALLOWED_ATTENDANCE_PCT}%.`,
        )
        return
      }
    }

    if (!Number.isInteger(defaultWeight) || defaultWeight < 1) {
      setErrorMessage('Session weight must be at least 1.')
      return
    }

    setSubmitting(true)
    const result = await onSubmit(
      {
        name: name.trim(),
        short_code: shortCode.trim().toUpperCase(),
        subject_type: subjectType,
        color_hex: colorHex,
        min_attendance_pct: useSemesterTarget ? null : customMinPct,
        default_weight: defaultWeight,
        default_room: defaultRoom.trim() || null,
        teacher_name: teacherName.trim() || null,
        paired_subject_id: pairedSubjectId || null,
      },
      editingSubject?.id ?? null,
    )
    setSubmitting(false)

    if (result.error) {
      setErrorMessage(result.error)
      return
    }

    onClose()
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={editingSubject ? 'Edit subject' : 'Add subject'}
      description={`Scoped to ${activeSemester.name}. Theory and Practical calculations always stay separate.`}
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Subject Type Segmented Toggle */}
        <div className="space-y-1.5">
          <Label>Subject type</Label>
          <div className="grid grid-cols-2 gap-1 rounded-md border border-border bg-muted/50 p-1">
            <button
              type="button"
              onClick={() => handleTypeChange('theory')}
              className={cn(
                'rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                subjectType === 'theory'
                  ? 'bg-background text-foreground border border-border'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Theory
            </button>
            <button
              type="button"
              onClick={() => handleTypeChange('practical')}
              className={cn(
                'rounded px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer',
                subjectType === 'practical'
                  ? 'bg-background text-foreground border border-border'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              Practical / Lab
            </button>
          </div>
        </div>

        {/* Name & Short Code */}
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="subject-name">Subject name</Label>
            <Input
              id="subject-name"
              placeholder={subjectType === 'practical' ? 'e.g. Data Structures Lab' : 'e.g. Data Structures'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="subject-code">Short code</Label>
            <Input
              id="subject-code"
              placeholder={subjectType === 'practical' ? 'DSA-L' : 'DSA'}
              value={shortCode}
              onChange={(e) => setShortCode(e.target.value.toUpperCase())}
              maxLength={12}
              disabled={submitting}
              required
            />
          </div>
        </div>

        {/* Subtle Curated Color Picker */}
        <div className="space-y-1.5">
          <Label>Color indicator</Label>
          <div className="flex flex-wrap gap-2">
            {SUBJECT_COLORS.map((swatch) => {
              const selected = swatch.hex.toLowerCase() === colorHex.toLowerCase()
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  onClick={() => setColorHex(swatch.hex)}
                  title={swatch.label}
                  aria-label={`Select ${swatch.label} color`}
                  aria-pressed={selected}
                  className={cn(
                    'flex h-7 w-7 items-center justify-center rounded-full border transition-colors cursor-pointer',
                    selected ? 'border-foreground ring-2 ring-ring/30' : 'border-border',
                  )}
                  style={{ backgroundColor: swatch.hex }}
                >
                  {selected && <Check className="h-3.5 w-3.5 text-white" strokeWidth={2.5} />}
                </button>
              )
            })}
          </div>
        </div>

        {/* Minimum Attendance Target */}
        <div className="space-y-2 rounded-md border border-border bg-muted/30 p-3">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor="subject-use-default" className="text-xs font-medium cursor-pointer">
              Use semester default target ({activeSemester.min_attendance_pct}%)
            </Label>
            <input
              id="subject-use-default"
              type="checkbox"
              checked={useSemesterTarget}
              onChange={(e) => setUseSemesterTarget(e.target.checked)}
              className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
            />
          </div>

          {!useSemesterTarget && (
            <div className="flex items-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8"
                aria-label="Decrease target percentage"
                disabled={submitting || customMinPct <= MIN_ALLOWED_ATTENDANCE_PCT}
                onClick={() => adjustCustomPct(-1)}
              >
                <Minus className="h-3.5 w-3.5" />
              </Button>
              <Input
                type="number"
                min={MIN_ALLOWED_ATTENDANCE_PCT}
                max={MAX_ALLOWED_ATTENDANCE_PCT}
                step={1}
                value={customMinPct}
                onChange={(e) => {
                  const parsed = Number.parseInt(e.target.value, 10)
                  setCustomMinPct(Number.isNaN(parsed) ? MIN_ALLOWED_ATTENDANCE_PCT : parsed)
                }}
                className="h-8 w-20 text-center text-xs tabular-nums"
                disabled={submitting}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-8 w-8"
                aria-label="Increase target percentage"
                disabled={submitting || customMinPct >= MAX_ALLOWED_ATTENDANCE_PCT}
                onClick={() => adjustCustomPct(1)}
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
              <span className="text-[11px] text-muted-foreground">
                % ({MIN_ALLOWED_ATTENDANCE_PCT}–{MAX_ALLOWED_ATTENDANCE_PCT}%)
              </span>
            </div>
          )}
        </div>

        {/* Default Session Weight */}
        <div className="space-y-1.5">
          <Label htmlFor="subject-weight">Attendance units per session</Label>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label="Decrease session weight"
              disabled={submitting || defaultWeight <= 1}
              onClick={() => setDefaultWeight((w) => Math.max(1, w - 1))}
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Input
              id="subject-weight"
              type="number"
              min={1}
              step={1}
              value={defaultWeight}
              onChange={(e) => {
                const parsed = Number.parseInt(e.target.value, 10)
                setDefaultWeight(Number.isNaN(parsed) || parsed < 1 ? 1 : parsed)
              }}
              className="h-8 w-20 text-center text-xs tabular-nums"
              disabled={submitting}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-8 w-8"
              aria-label="Increase session weight"
              disabled={submitting}
              onClick={() => setDefaultWeight((w) => w + 1)}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
            <span className="text-[11px] text-muted-foreground">
              Default is 1 (session-based, even for 2–3 hr labs)
            </span>
          </div>
        </div>

        {/* Optional Details */}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="subject-room">Room / Lab (optional)</Label>
            <Input
              id="subject-room"
              placeholder={subjectType === 'practical' ? 'e.g. Lab 302' : 'e.g. Room 204'}
              value={defaultRoom}
              onChange={(e) => setDefaultRoom(e.target.value)}
              disabled={submitting}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="subject-teacher">Instructor (optional)</Label>
            <Input
              id="subject-teacher"
              placeholder="e.g. Prof. Rao"
              value={teacherName}
              onChange={(e) => setTeacherName(e.target.value)}
              disabled={submitting}
            />
          </div>
        </div>

        {/* Optional Visual Pairing */}
        <div className="space-y-1.5">
          <Label htmlFor="subject-paired">
            Pair visually with {subjectType === 'theory' ? 'practical lab' : 'theory subject'}{' '}
            (optional)
          </Label>
          <select
            id="subject-paired"
            value={pairedSubjectId}
            onChange={(e) => setPairedSubjectId(e.target.value)}
            disabled={submitting || pairableSubjects.length === 0}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <option value="">None</option>
            {pairableSubjects.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.short_code} — {candidate.name}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-muted-foreground">
            {pairableSubjects.length === 0
              ? `Add a ${subjectType === 'theory' ? 'practical lab' : 'theory subject'} first to link them visually.`
              : 'Visual grouping only — attendance percentages stay completely separate.'}
          </p>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting && <Loader2 className="animate-spin" />}
            {editingSubject ? 'Save changes' : 'Add subject'}
          </Button>
        </div>
      </form>
    </Dialog>
  )
}
