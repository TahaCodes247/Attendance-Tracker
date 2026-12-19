import { CalendarPlus } from 'lucide-react'
import { useSemesters } from '@/features/semesters/SemesterContext'
import { Button } from '@/components/ui/button'

interface SemesterEmptyStateProps {
  description?: string
}

export function SemesterEmptyState({
  description = 'Create your first semester with start/end dates and a minimum attendance target (default 75%) to start adding subjects and tracking attendance.',
}: SemesterEmptyStateProps) {
  const { openManager } = useSemesters()

  return (
    <div className="flex min-h-[280px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-12 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-muted/40">
        <CalendarPlus className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
      </div>
      <h2 className="text-sm font-medium text-foreground">No semesters yet</h2>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">{description}</p>
      <Button type="button" size="sm" className="mt-4" onClick={openManager}>
        Create your first semester
      </Button>
    </div>
  )
}
