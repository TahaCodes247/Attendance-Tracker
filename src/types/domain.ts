import type { Database, SubjectTypeEnum } from '@/lib/database.types'

export type SubjectType = SubjectTypeEnum

export type Profile = Database['public']['Tables']['profiles']['Row']
export type Semester = Database['public']['Tables']['semesters']['Row']
export type Subject = Database['public']['Tables']['subjects']['Row']

export interface SemesterInput {
  name: string
  start_date: string
  end_date: string
  min_attendance_pct: number
}

export interface SubjectInput {
  name: string
  short_code: string
  subject_type: SubjectType
  color_hex: string
  /** NULL inherits the active semester's `min_attendance_pct`. */
  min_attendance_pct: number | null
  default_weight: number
  default_room: string | null
  teacher_name: string | null
  paired_subject_id: string | null
}

export interface SubjectColorOption {
  label: string
  hex: string
}

/** Curated subtle, muted Google Calendar-inspired palette (no neon or gradients). */
export const SUBJECT_COLORS: SubjectColorOption[] = [
  { label: 'Blue', hex: '#4f7cac' },
  { label: 'Slate', hex: '#5f6f81' },
  { label: 'Teal', hex: '#3d8b85' },
  { label: 'Sage', hex: '#5b8a6b' },
  { label: 'Olive', hex: '#7c8b4f' },
  { label: 'Amber', hex: '#b8863b' },
  { label: 'Terracotta', hex: '#b36b55' },
  { label: 'Rose', hex: '#a86475' },
  { label: 'Plum', hex: '#7e6896' },
  { label: 'Indigo', hex: '#5c6fa6' },
]

export const MIN_ALLOWED_ATTENDANCE_PCT = 75
export const MAX_ALLOWED_ATTENDANCE_PCT = 100
export const DEFAULT_ATTENDANCE_PCT = 75
