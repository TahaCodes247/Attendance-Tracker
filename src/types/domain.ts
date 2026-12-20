import type {
  Database,
  SessionOriginTypeEnum,
  SessionStatusEnum,
  SubjectTypeEnum,
} from '@/lib/database.types'

export type SubjectType = SubjectTypeEnum
export type SessionOriginType = SessionOriginTypeEnum
export type SessionStatus = SessionStatusEnum

export type Profile = Database['public']['Tables']['profiles']['Row']
export type Semester = Database['public']['Tables']['semesters']['Row']
export type Subject = Database['public']['Tables']['subjects']['Row']
export type TimetableSlot = Database['public']['Tables']['timetable_slots']['Row']
export type DayCancellation = Database['public']['Tables']['day_cancellations']['Row']
export type ClassSession = Database['public']['Tables']['class_sessions']['Row']
export type AttendanceAuditLog = Database['public']['Tables']['attendance_audit_logs']['Row']

export type TimetableImport = Database['public']['Tables']['timetable_imports']['Row']

export interface ExtractedTimetableSlot {
  day_of_week: number
  start_time: string
  end_time: string
  subject_name: string
  short_code: string
  subject_type: SubjectType
  room: string | null
  weight: number
  /** Section identifier when specified in the timetable (e.g., "A", "B", or null for shared). */
  section_tag?: string | null
  /** True when extracted from a multi-option "Any One" elective cell. */
  is_elective?: boolean
}

export interface ReviewedTimetableSlot extends ExtractedTimetableSlot {
  localId: string
  /** Existing `subject.id` when mapped, or `'__new__'` to auto-create. */
  mappedSubjectId: string
}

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

export interface TimetableSlotInput {
  subject_id: string
  /** ISO weekday: 1 = Monday ... 7 = Sunday. */
  day_of_week: number
  /** HH:MM format. */
  start_time: string
  /** HH:MM format. */
  end_time: string
  room: string | null
  weight: number
  effective_from: string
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

export const DAY_OF_WEEK_OPTIONS: ReadonlyArray<{ value: number; label: string; short: string }> = [
  { value: 1, label: 'Monday', short: 'Mon' },
  { value: 2, label: 'Tuesday', short: 'Tue' },
  { value: 3, label: 'Wednesday', short: 'Wed' },
  { value: 4, label: 'Thursday', short: 'Thu' },
  { value: 5, label: 'Friday', short: 'Fri' },
  { value: 6, label: 'Saturday', short: 'Sat' },
  { value: 7, label: 'Sunday', short: 'Sun' },
]

export const MIN_ALLOWED_ATTENDANCE_PCT = 75
export const MAX_ALLOWED_ATTENDANCE_PCT = 100
export const DEFAULT_ATTENDANCE_PCT = 75
