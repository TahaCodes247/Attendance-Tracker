import { Check, ChevronDown, FolderKanban, Plus } from 'lucide-react'
import { useSemesters } from '@/features/semesters/SemesterContext'
import { cn } from '@/lib/utils'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

interface SemesterSwitcherProps {
  /** Compact variant used in the mobile top bar. */
  compact?: boolean
  /** True only in pre-Supabase layout preview mode. */
  isPreview?: boolean
}

export function SemesterSwitcher({ compact = false, isPreview = false }: SemesterSwitcherProps) {
  const { semesters, activeSemester, isLoading, setActiveSemester, openManager } = useSemesters()

  if (isPreview) {
    return (
      <div
        className={cn(
          'flex items-center justify-between gap-2 rounded-md border border-dashed border-border bg-background text-xs text-muted-foreground',
          compact ? 'h-8 px-2.5 max-w-[140px]' : 'w-full px-3 py-2',
        )}
      >
        <span className="truncate">Preview Sem</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
      </div>
    )
  }

  if (isLoading) {
    return (
      <div
        className={cn(
          'rounded-md border border-border bg-background text-xs text-muted-foreground',
          compact ? 'h-8 px-2.5 flex items-center' : 'w-full px-3 py-2',
        )}
      >
        Loading...
      </div>
    )
  }

  if (semesters.length === 0) {
    return (
      <button
        type="button"
        onClick={openManager}
        className={cn(
          'flex items-center justify-center gap-1.5 rounded-md border border-dashed border-border bg-background text-xs font-medium text-foreground transition-colors hover:bg-accent cursor-pointer',
          compact ? 'h-8 px-2.5' : 'w-full px-3 py-2',
        )}
      >
        <Plus className="h-3.5 w-3.5 shrink-0 text-primary" />
        <span className="truncate">{compact ? 'Semester' : 'Create semester'}</span>
      </button>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className={cn(
            'flex items-center justify-between gap-2 rounded-md border border-border bg-background text-left transition-colors hover:bg-accent cursor-pointer',
            compact ? 'h-8 max-w-[150px] px-2.5' : 'w-full px-3 py-2',
          )}
        >
          <div className="min-w-0">
            <p className="truncate text-xs font-medium text-foreground">
              {activeSemester?.name ?? 'Select semester'}
            </p>
            {!compact && activeSemester && (
              <p className="text-[11px] text-muted-foreground tabular-nums">
                Target {activeSemester.min_attendance_pct}%
              </p>
            )}
          </div>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        </button>
      </DropdownMenuTrigger>

      <DropdownMenuContent align={compact ? 'end' : 'start'} className="w-60">
        <DropdownMenuLabel>Semesters</DropdownMenuLabel>
        {semesters.map((semester) => (
          <DropdownMenuItem
            key={semester.id}
            onClick={() => void setActiveSemester(semester.id)}
            className="justify-between"
          >
            <div className="min-w-0 flex-1 pr-2">
              <p className="truncate text-xs font-medium text-foreground">{semester.name}</p>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                Min {semester.min_attendance_pct}%
              </p>
            </div>
            {semester.id === activeSemester?.id && (
              <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
            )}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={openManager}>
          <FolderKanban className="h-3.5 w-3.5" />
          <span>Create / manage semesters</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
