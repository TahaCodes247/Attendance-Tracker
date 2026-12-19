import type { NavItem } from '@/components/layout/navigation'
import { Badge } from '@/components/ui/badge'

export function ShellPlaceholderPage({ item }: { item: NavItem }) {
  const Icon = item.icon

  return (
    <div className="flex min-h-[320px] flex-col items-center justify-center rounded-lg border border-dashed border-border bg-background px-6 py-12 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg border border-border bg-muted/40">
        <Icon className="h-5 w-5 text-muted-foreground" strokeWidth={1.75} />
      </div>
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-medium text-foreground">{item.label}</h2>
        <Badge variant="outline">{item.phase}</Badge>
      </div>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-muted-foreground">
        {item.description}
      </p>
    </div>
  )
}
