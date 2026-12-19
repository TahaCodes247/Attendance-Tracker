import type { LucideIcon } from 'lucide-react'
import {
  BarChart3,
  BookOpen,
  CalendarDays,
  Clock,
  Settings,
  Table2,
} from 'lucide-react'

export interface NavItem {
  to: string
  label: string
  shortLabel: string
  icon: LucideIcon
  showOnMobile: boolean
  phase: string
  description: string
}

export const NAV_ITEMS: NavItem[] = [
  {
    to: '/',
    label: 'Calendar',
    shortLabel: 'Calendar',
    icon: CalendarDays,
    showOnMobile: true,
    phase: 'Phase 3',
    description: 'Weekly desktop grid and compact mobile daily agenda with one-tap attendance.',
  },
  {
    to: '/pending',
    label: 'Pending',
    shortLabel: 'Pending',
    icon: Clock,
    showOnMobile: true,
    phase: 'Phase 4',
    description: 'Unrecorded classes waiting for your action. Never auto-marked absent.',
  },
  {
    to: '/analytics',
    label: 'Analytics',
    shortLabel: 'Analytics',
    icon: BarChart3,
    showOnMobile: true,
    phase: 'Phase 5',
    description: 'Subject percentages, weight-aware safe bunk limits, recovery counts, and history.',
  },
  {
    to: '/subjects',
    label: 'Subjects',
    shortLabel: 'Subjects',
    icon: BookOpen,
    showOnMobile: true,
    phase: 'Phase 1',
    description: 'Semester-scoped Theory and Practical subjects with custom targets and colors.',
  },
  {
    to: '/timetable',
    label: 'Timetable',
    shortLabel: 'Timetable',
    icon: Table2,
    showOnMobile: false,
    phase: 'Phase 2 / 6',
    description: 'Weekly class blueprint with manual editing and PDF/image import review.',
  },
  {
    to: '/settings',
    label: 'Settings',
    shortLabel: 'Settings',
    icon: Settings,
    showOnMobile: true,
    phase: 'Phase 1 / 7',
    description: 'Account preferences, default minimum attendance (75%), and notification options.',
  },
]
