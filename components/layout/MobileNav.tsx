'use client'

import { useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { signOutAction } from '@/features/auth/actions'
import type { ThemePreference } from '@/lib/theme'
import { NavLinks, type NavLinkItem } from './NavLinks'
import { ThemeToggle } from './ThemeToggle'

interface MobileNavProps {
  links: NavLinkItem[]
  signedIn: boolean
  isSeller: boolean
  initialTheme: ThemePreference
}

const rowClass =
  'block rounded-md px-3 py-3 text-base font-medium text-fg hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-primary-fg'

/** Hamburger + full-width sheet, visible below md only. */
export function MobileNav({ links, signedIn, isSeller, initialTheme }: MobileNavProps) {
  const [open, setOpen] = useState(false)
  const pathname = usePathname()
  const [lastPath, setLastPath] = useState(pathname)

  if (pathname !== lastPath) {
    setLastPath(pathname)
    setOpen(false)
  }

  const Icon = open ? X : Menu

  return (
    <div className="md:hidden">
      <button
        type="button"
        aria-label={open ? 'Close menu' : 'Open menu'}
        aria-expanded={open}
        aria-controls="mobile-nav-sheet"
        onClick={() => setOpen(o => !o)}
        className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-fg transition-colors duration-150 ease-out hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fg"
      >
        <Icon className="h-6 w-6" aria-hidden="true" />
      </button>

      {open && (
        <div
          id="mobile-nav-sheet"
          className="absolute inset-x-0 top-16 border-b border-default bg-surface p-4 shadow-lg"
        >
          <nav aria-label="Mobile">
            <NavLinks links={links} className="space-y-1" linkClassName="block rounded-md px-3 py-3 text-base" />
            {signedIn ? (
              <div className="mt-2 space-y-1 border-t border-default pt-2">
                <Link href="/dashboard/bookings" className={rowClass}>
                  My bookings
                </Link>
                {isSeller && (
                  <Link href="/dashboard/listings" className={rowClass}>
                    My listings
                  </Link>
                )}
                <form action={signOutAction}>
                  <button type="submit" className={`${rowClass} w-full text-left`}>
                    Sign out
                  </button>
                </form>
              </div>
            ) : (
              <div className="mt-2 space-y-1 border-t border-default pt-2">
                <Link href="/login" className={rowClass}>
                  Sign in
                </Link>
                <Link
                  href="/signup"
                  className="mt-2 block rounded-lg bg-primary px-3 py-3 text-center text-base font-semibold text-white hover:bg-primary-dark"
                >
                  Sign up
                </Link>
              </div>
            )}
            <div className="mt-2 flex items-center justify-between border-t border-default px-3 pt-2">
              <span className="text-sm text-fg-muted">Theme</span>
              <ThemeToggle initial={initialTheme} />
            </div>
          </nav>
        </div>
      )}
    </div>
  )
}
