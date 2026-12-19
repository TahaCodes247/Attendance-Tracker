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
      timetable_slots: {
        Row: {
          id: string
          user_id: string
          semester_id: string
          subject_id: string
          day_of_week: number
          start_time: string
          end_time: string
          room: string | null
          weight: number
          effective_from: string
          effective_until: string | null
          is_active: boolean
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          semester_id: string
          subject_id: string
          day_of_week: number
          start_time: string
          end_time: string
          room?: string | null
          weight?: number
          effective_from: string
          effective_until?: string | null
          is_active?: boolean
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          semester_id?: string
          subject_id?: string
          day_of_week?: number
          start_time?: string
          end_time?: string
          room?: string | null
          weight?: number
          effective_from?: string
          effective_until?: string | null
          is_active?: boolean
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'timetable_slots_semester_id_fkey'
            columns: ['semester_id']
            isOneToOne: false
            referencedRelation: 'semesters'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'timetable_slots_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
        ]
      }
      day_cancellations: {
        Row: {
          id: string
          user_id: string
          semester_id: string
          cancel_date: string
          reason: string
          created_at: string
        }
        Insert: {
          id?: string
          user_id: string
          semester_id: string
          cancel_date: string
          reason?: string
          created_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          semester_id?: string
          cancel_date?: string
          reason?: string
          created_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'day_cancellations_semester_id_fkey'
            columns: ['semester_id']
            isOneToOne: false
            referencedRelation: 'semesters'
            referencedColumns: ['id']
          },
        ]
      }
      class_sessions: {
        Row: {
          id: string
          user_id: string
          semester_id: string
          subject_id: string
          timetable_slot_id: string | null
          origin_type: SessionOriginTypeEnum
          original_date: string | null
          session_date: string
          start_time: string
          end_time: string
          room: string | null
          weight: number
          status: SessionStatusEnum
          cancelled_reason: string | null
          day_cancellation_id: string | null
          rescheduled_from_id: string | null
          notes: string | null
          marked_at: string | null
          reminder_sent_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          semester_id: string
          subject_id: string
          timetable_slot_id?: string | null
          origin_type?: SessionOriginTypeEnum
          original_date?: string | null
          session_date: string
          start_time: string
          end_time: string
          room?: string | null
          weight?: number
          status?: SessionStatusEnum
          cancelled_reason?: string | null
          day_cancellation_id?: string | null
          rescheduled_from_id?: string | null
          notes?: string | null
          marked_at?: string | null
          reminder_sent_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          semester_id?: string
          subject_id?: string
          timetable_slot_id?: string | null
          origin_type?: SessionOriginTypeEnum
          original_date?: string | null
          session_date?: string
          start_time?: string
          end_time?: string
          room?: string | null
          weight?: number
          status?: SessionStatusEnum
          cancelled_reason?: string | null
          day_cancellation_id?: string | null
          rescheduled_from_id?: string | null
          notes?: string | null
          marked_at?: string | null
          reminder_sent_at?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'class_sessions_semester_id_fkey'
            columns: ['semester_id']
            isOneToOne: false
            referencedRelation: 'semesters'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'class_sessions_subject_id_fkey'
            columns: ['subject_id']
            isOneToOne: false
            referencedRelation: 'subjects'
            referencedColumns: ['id']
          },
          {
            foreignKeyName: 'class_sessions_timetable_slot_id_fkey'
            columns: ['timetable_slot_id']
            isOneToOne: false
            referencedRelation: 'timetable_slots'
            referencedColumns: ['id']
          },
        ]
      }
      attendance_audit_logs: {
        Row: {
          id: string
          user_id: string
          session_id: string
          previous_status: SessionStatusEnum
          new_status: SessionStatusEnum
          changed_at: string
        }
        Insert: {
          id?: string
          user_id: string
          session_id: string
          previous_status: SessionStatusEnum
          new_status: SessionStatusEnum
          changed_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          session_id?: string
          previous_status?: SessionStatusEnum
          new_status?: SessionStatusEnum
          changed_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'attendance_audit_logs_session_id_fkey'
            columns: ['session_id']
            isOneToOne: false
            referencedRelation: 'class_sessions'
            referencedColumns: ['id']
          },
        ]
      }
      timetable_imports: {
        Row: {
          id: string
          user_id: string
          semester_id: string
          file_path: string
          file_type: string
          status: ImportStatusEnum
          raw_ai_json: Json | null
          error_message: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          user_id: string
          semester_id: string
          file_path: string
          file_type: string
          status?: ImportStatusEnum
          raw_ai_json?: Json | null
          error_message?: string | null
          created_at?: string
          updated_at?: string
        }
        Update: {
          id?: string
          user_id?: string
          semester_id?: string
          file_path?: string
          file_type?: string
          status?: ImportStatusEnum
          raw_ai_json?: Json | null
          error_message?: string | null
          created_at?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'timetable_imports_semester_id_fkey'
            columns: ['semester_id']
            isOneToOne: false
            referencedRelation: 'semesters'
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
