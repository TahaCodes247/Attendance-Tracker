import { useState, type DragEvent, type FormEvent } from 'react'
import { AlertCircle, Check, GripVertical, Loader2, Plus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'
import {
  SUBJECT_COLORS,
  type Subject,
  type SubjectInput,
  type SubjectType,
} from '@/types/domain'

interface SubjectBankProps {
  subjects: Subject[]
  armedSubjectId: string | null
  deletingSubjectId: string | null
  onToggleArmSubject: (subjectId: string) => void
  onDragStartSubject: (event: DragEvent<HTMLDivElement>, subject: Subject) => void
  onDragEndSubject: () => void
  onCreateSubject: (input: SubjectInput) => Promise<{ error: string | null }>
  onRequestDeleteSubject: (subject: Subject) => void
}

export function SubjectBank({
  subjects,
  armedSubjectId,
  deletingSubjectId,
  onToggleArmSubject,
  onDragStartSubject,
  onDragEndSubject,
  onCreateSubject,
  onRequestDeleteSubject,
}: SubjectBankProps) {
  const [showAddForm, setShowAddForm] = useState(subjects.length === 0)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [subjectType, setSubjectType] = useState<SubjectType>('theory')
  const [colorHex, setColorHex] = useState<string>(
    SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length].hex,
  )
  const [defaultRoom, setDefaultRoom] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)

  async function handleQuickCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage(null)

    if (!code.trim() || !name.trim()) {
      setErrorMessage('Enter both a subject code and name.')
      return
    }

    setSubmitting(true)
    const result = await onCreateSubject({
      name: name.trim(),
      short_code: code.trim().toUpperCase(),
      subject_type: subjectType,
      color_hex: colorHex,
      min_attendance_pct: null, // Inherits active semester target
      default_weight: 1,
      default_room: defaultRoom.trim() || null,
      teacher_name: null,
      paired_subject_id: null,
    })
    setSubmitting(false)

    if (result.error) {
      setErrorMessage(result.error)
      return
    }

    setCode('')
    setName('')
    setDefaultRoom('')
    setColorHex(SUBJECT_COLORS[(subjects.length + 1) % SUBJECT_COLORS.length].hex)
  }

  const armedSubject = subjects.find((s) => s.id === armedSubjectId)

  return (
    <section className="space-y-3 rounded-lg border border-border bg-background p-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-foreground">
            Subject Bank
          </h3>
          <p className="text-xs text-muted-foreground">
            Drag any card onto a period below — or tap a card, then tap a cell (mobile).
          </p>
        </div>

        <Button
          type="button"
          variant={showAddForm ? 'secondary' : 'outline'}
          size="sm"
          onClick={() => {
            setErrorMessage(null)
            setShowAddForm((prev) => !prev)
          }}
        >
          {showAddForm ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
          {showAddForm ? 'Close' : 'New Subject Card'}
        </Button>
      </div>

      {/* Inline Quick-Add Form */}
      {showAddForm && (
        <form
          onSubmit={handleQuickCreate}
          className="space-y-3 rounded-md border border-border bg-muted/25 p-3"
          noValidate
        >
          {errorMessage && (
            <div
              role="alert"
              className="flex items-center gap-1.5 rounded border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs text-red-700"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              <span>{errorMessage}</span>
            </div>
          )}

          <div className="grid gap-2.5 sm:grid-cols-12 sm:items-end">
            <div className="space-y-1 sm:col-span-2">
              <label className="text-[11px] font-medium text-muted-foreground">Code</label>
              <Input
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                placeholder="DSA"
                maxLength={12}
                disabled={submitting}
                className="h-8 bg-background font-mono text-xs"
              />
            </div>

            <div className="space-y-1 sm:col-span-4">
              <label className="text-[11px] font-medium text-muted-foreground">Subject Name</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Data Structures"
                disabled={submitting}
                className="h-8 bg-background text-xs"
              />
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="text-[11px] font-medium text-muted-foreground">Type</label>
              <select
                value={subjectType}
                onChange={(e) => setSubjectType(e.target.value as SubjectType)}
                disabled={submitting}
                className="flex h-8 w-full rounded-md border border-input bg-background px-2 text-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="theory">Theory</option>
                <option value="practical">Lab</option>
              </select>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <label className="text-[11px] font-medium text-muted-foreground">Room (opt.)</label>
              <Input
                value={defaultRoom}
                onChange={(e) => setDefaultRoom(e.target.value)}
                placeholder="208"
                disabled={submitting}
                className="h-8 bg-background text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <Button type="submit" size="sm" className="h-8 w-full" disabled={submitting}>
                {submitting ? <Loader2 className="animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Add
              </Button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] text-muted-foreground">Color:</span>
            {SUBJECT_COLORS.map((swatch) => {
              const selected = swatch.hex.toLowerCase() === colorHex.toLowerCase()
              return (
                <button
                  key={swatch.hex}
                  type="button"
                  onClick={() => setColorHex(swatch.hex)}
                  title={swatch.label}
                  aria-label={`Color ${swatch.label}`}
                  className={cn(
                    'flex h-5 w-5 items-center justify-center rounded-full border transition-colors cursor-pointer',
                    selected ? 'border-foreground ring-2 ring-ring/30' : 'border-border',
                  )}
                  style={{ backgroundColor: swatch.hex }}
                >
                  {selected && <Check className="h-3 w-3 text-white" strokeWidth={3} />}
                </button>
              )
            })}
          </div>
        </form>
      )}

      {/* Armed Card Banner (Mobile / Touch Click-to-Assign) */}
      {armedSubject && (
        <div className="flex items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs text-primary">
          <span>
            Click or tap any empty period cell to place{' '}
            <strong>{armedSubject.short_code}</strong> ({armedSubject.name}).
          </span>
          <button
            type="button"
            onClick={() => onToggleArmSubject(armedSubject.id)}
            className="font-medium underline cursor-pointer shrink-0"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Draggable Subject Cards */}
      {subjects.length === 0 ? (
        <p className="py-3 text-center text-xs text-muted-foreground">
          Create your first subject card above to start dragging classes onto the weekly grid.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {subjects.map((subject) => {
            const isArmed = armedSubjectId === subject.id
            const isDeleting = deletingSubjectId === subject.id
            return (
              <div
                key={subject.id}
                draggable={true}
                onDragStart={(e) => onDragStartSubject(e, subject)}
                onDragEnd={onDragEndSubject}
                onClick={() => onToggleArmSubject(subject.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault()
                    onToggleArmSubject(subject.id)
                  }
                }}
                aria-pressed={isArmed}
                title={`Drag ${subject.short_code} onto a day/period cell (or click to select)`}
                className={cn(
                  'group relative flex max-w-[240px] items-center gap-2 overflow-hidden rounded-md border bg-background pr-7 transition-colors select-none cursor-grab active:cursor-grabbing',
                  isArmed
                    ? 'border-primary ring-2 ring-primary/25 bg-primary/[0.04]'
                    : 'border-border hover:bg-muted/40',
                  isDeleting && 'opacity-60',
                )}
              >
                {/* Left Color Accent Bar */}
                <span
                  className="pointer-events-none h-full min-h-[44px] w-1.5 shrink-0"
                  style={{ backgroundColor: subject.color_hex }}
                  aria-hidden="true"
                />

                <GripVertical className="pointer-events-none h-3.5 w-3.5 shrink-0 text-muted-foreground/50 group-hover:text-muted-foreground" />

                <div className="pointer-events-none min-w-0 py-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono text-xs font-semibold text-foreground">
                      {subject.short_code}
                    </span>
                    <Badge variant="outline" className="px-1 py-0 text-[9px] font-medium">
                      {subject.subject_type === 'practical' ? 'Lab' : 'Theory'}
                    </Badge>
                  </div>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {subject.name}
                    {subject.default_room ? ` · ${subject.default_room}` : ''}
                  </p>
                </div>

                {/* Subtle Delete Button (stops click-to-place & drag start) */}
                <button
                  type="button"
                  draggable={false}
                  disabled={isDeleting}
                  onMouseDown={(e) => e.stopPropagation()}
                  onPointerDown={(e) => e.stopPropagation()}
                  onDragStart={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                  }}
                  onClick={(e) => {
                    e.stopPropagation()
                    onRequestDeleteSubject(subject)
                  }}
                  aria-label={`Delete ${subject.short_code} subject card`}
                  title={`Delete ${subject.short_code}`}
                  className="pointer-events-auto absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded text-muted-foreground/70 transition-colors hover:bg-red-50 hover:text-destructive dark:hover:bg-red-950/60 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-visible:opacity-100 cursor-pointer"
                >
                  {isDeleting ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <X className="h-3 w-3" />
                  )}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
