export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type SubjectTypeEnum = 'theory' | 'practical'
export type SessionOriginTypeEnum = 'regular' | 'extra' | 'rescheduled'
export type SessionStatusEnum =
  | 'pending'
  | 'present'
  | 'absent'
  | 'cancelled'
  | 'rescheduled'
export type ImportStatusEnum = 'processing' | 'needs_review' | 'applied' | 'failed'

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          display_name: string | null
          timezone: string
          default_min_attendance: number
          reminder_enabled: boolean
          reminder_delay_minutes: number
          week_starts_on: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id: string
          display_name?: string | null
          timezone?: string
          default_min_attendance?: number
          reminder_enabled?: boolean
          reminder_delay_minutes?: number
          week_starts_on?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          display_name?: string | null
          timezone?: string
          default_min_attendance?: number
          reminder_enabled?: boolean
          reminder_delay_minutes?: number
          week_starts_on?: number
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      semesters: {
        Row: {
          id: string
          user_id: string
          name: string
          start_date: string
          end_date: string
          min_attendance_pct: number
          is_active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          name: string
          start_date: string
          end_date: string
          min_attendance_pct?: number
          is_active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          name?: string
          start_date?: string
          end_date?: string
          min_attendance_pct?: number
          is_active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      subjects: {
        Row: {
          id: string
          user_id: string
          semester_id: string
          name: string
          short_code: string
          subject_type: SubjectTypeEnum
          paired_subject_id: string | null
          color_hex: string
          min_attendance_pct: number | null
          default_weight: number
          default_room: string | null
          teacher_name: string | null
          is_archived: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          semester_id: string
          name: string
          short_code: string
          subject_type?: SubjectTypeEnum
          paired_subject_id?: string | null
          color_hex?: string
          min_attendance_pct?: number | null
          default_weight?: number
          default_room?: string | null
          teacher_name?: string | null
          is_archived?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          semester_id?: string
          name?: string
          short_code?: string
          subject_type?: SubjectTypeEnum
          paired_subject_id?: string | null
          color_hex?: string
          min_attendance_pct?: number | null
          default_weight?: number
          default_room?: string | null
          teacher_name?: string | null
          is_archived?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'subjects_semester_id_fkey'
            columns: ['semester_id']
            isOneToOne: false
            referencedRelation: 'semesters'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'subjects_paired_subject_id_fkey'
            columns: ['paired_subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      generate_class_sessions: {
        Args: {
          p_semester_id: string
          p_start_date: string
          p_end_date: string
        }
        Returns: number
      }
    }
    Enums: {
      subject_type: SubjectTypeEnum
      session_origin_type: SessionOriginTypeEnum
      session_status: SessionStatusEnum
      import_status: ImportStatusEnum
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
