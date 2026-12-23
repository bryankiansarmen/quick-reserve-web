import { cache } from 'react'
import { redirect } from 'next/navigation'
import type { User } from '@supabase/supabase-js'
import { createClient } from '@/lib/supabase/server'

export interface CurrentProfile {
  full_name: string
  avatar_url: string | null
  roles: string[]
}

/**
 * The signed-in user, verified with Supabase Auth, or null.
 *
 * Wrapped in React `cache()`, so a layout, a page and the header share one
 * lookup within a single server render. The cache is per request and never
 * shared between users. Outside a render (route handlers, actions, tests) it
 * simply runs every time.
 */
export const getCurrentUser = cache(async (): Promise<User | null> => {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user ?? null
})

/**
 * The signed-in user's profile, or null when signed out or when the read
 * fails (a failed read never grants a role). One query per render.
 */
export const getCurrentProfile = cache(
  async (): Promise<CurrentProfile | null> => {
    const user = await getCurrentUser()
    if (!user) return null

    const supabase = await createClient()
    const { data } = await supabase
      .from('profiles')
      .select('full_name, avatar_url, roles')
      .eq('id', user.id)
      .single()

    if (!data) return null
    return {
      full_name: data.full_name ?? '',
      avatar_url: data.avatar_url ?? null,
      roles: data.roles ?? [],
    }
  },
)

/** The signed-in user; redirects to /login otherwise. */
export async function requireUser(): Promise<User> {
  const user = await getCurrentUser()
  if (!user) redirect('/login')
  return user
}

/** The signed-in seller; redirects to /login or, for non-sellers, /dashboard. */
export async function requireSeller(): Promise<User> {
  const user = await requireUser()
  const profile = await getCurrentProfile()
  if (!profile?.roles.includes('seller')) redirect('/dashboard')
  return user
}
