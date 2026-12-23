import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import type { Database } from './database.types'

/**
 * Anonymous Supabase client for data that is the same for every visitor.
 *
 * Uses the anon key only: no cookies, no session, no token refresh. Use it
 * inside shared caches (e.g. `unstable_cache`), where a cookie-bound client
 * would leak one visitor's session into another's response and Next.js
 * forbids reading request data. Row-level security applies as for a
 * signed-out visitor.
 */
export function createPublicClient(): SupabaseClient<Database> {
  return createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    }
  )
}
