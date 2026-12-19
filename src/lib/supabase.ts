import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

const hasPlaceholderValues =
  !supabaseUrl ||
  !supabaseAnonKey ||
  supabaseUrl.includes('your-project-id') ||
  supabaseAnonKey.includes('your-supabase-anon-key')

/** True once real Supabase project credentials are provided in `.env.local`. */
export const isSupabaseConfigured = !hasPlaceholderValues

/**
 * Shared Supabase client for browser-side auth and database queries.
 * Returns `null` before `.env.local` is configured so the UI can show
 * a helpful setup message instead of crashing with a blank screen.
 */
export const supabase: SupabaseClient | null =
  supabaseUrl &&
  supabaseAnonKey &&
  !supabaseUrl.includes('your-project-id') &&
  !supabaseAnonKey.includes('your-supabase-anon-key')
    ? createClient(supabaseUrl, supabaseAnonKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null
