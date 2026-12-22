import Link from 'next/link'
import { cookies } from 'next/headers'
import { CalendarCheck } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { THEME_COOKIE, parseTheme } from '@/lib/theme'
import { Button } from '@/components/ui/Button'
import { NavLinks, type NavLinkItem } from './NavLinks'
import { AccountMenu } from './AccountMenu'
import { MobileNav } from './MobileNav'
import { ThemeToggle } from './ThemeToggle'

/**
 * Header: Global navigation header (server component).
 *
 * Sticky, responsive: inline nav + account menu from md up, hamburger sheet
 * below md. Fetches the user and their profile for the account menu.
 * A persistent search bar (DESIGN_SYSTEM §9) is deferred until Task 8's filter model.
 */
export async function Header() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const initialTheme = parseTheme((await cookies()).get(THEME_COOKIE)?.value)

  let profile: { full_name: string | null; avatar_url: string | null; roles: string[] | null } | null = null
  if (user) {
    const { data } = await supabase
      .from('profiles')
      .select('full_name, avatar_url, roles')
      .eq('id', user.id)
      .single()
    profile = data
  }

  const isSeller = profile?.roles?.includes('seller') ?? false
  const links: NavLinkItem[] = [{ href: '/search', label: 'Browse spaces' }]
  if (user) links.push({ href: '/dashboard', label: 'Dashboard' })

  return (
    <header className="sticky top-0 z-40 border-b border-default bg-surface/90 backdrop-blur">
      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between">
          <Link
            href="/"
            className="flex items-center gap-2 text-xl font-bold text-fg transition-colors duration-150 ease-out hover:text-primary-fg"
          >
            <CalendarCheck className="h-6 w-6 text-primary-fg" aria-hidden="true" />
            Quick Reserve
          </Link>

          <nav aria-label="Main" className="hidden items-center gap-6 md:flex">
            <NavLinks links={links} className="flex items-center gap-6" />
            {user ? (
              <AccountMenu
                name={profile?.full_name ?? ''}
                email={user.email ?? ''}
                avatarUrl={profile?.avatar_url ?? null}
                isSeller={isSeller}
                initialTheme={initialTheme}
              />
            ) : (
              <div className="flex items-center gap-2">
                <ThemeToggle initial={initialTheme} />
                <Button asChild href="/login" variant="ghost" size="sm">
                  Sign in
                </Button>
                <Button asChild href="/signup" size="sm">
                  Sign up
                </Button>
              </div>
            )}
          </nav>

          <MobileNav links={links} signedIn={!!user} isSeller={isSeller} initialTheme={initialTheme} />
        </div>
      </div>
    </header>
  )
}
