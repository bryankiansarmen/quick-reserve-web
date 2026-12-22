'use client'

import { useEffect, useId, useRef, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ChevronDown } from 'lucide-react'
import { signOutAction } from '@/features/auth/actions'
import { isAllowedImageSrc } from '@/lib/utils/image'
import type { ThemePreference } from '@/lib/theme'
import { ThemeToggle } from './ThemeToggle'

interface AccountMenuProps {
  name: string
  email: string
  avatarUrl: string | null
  isSeller: boolean
  initialTheme: ThemePreference
}

export function getInitials(name: string, email: string): string {
  const source = name.trim() || email
  return (
    source
      .split(/\s+/)
      .map(p => p[0])
      .join('')
      .toUpperCase()
      .slice(0, 2) || '?'
  )
}

const itemClass =
  'block rounded-md px-3 py-2 text-sm text-fg hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-primary-fg'

export function AccountMenu({ name, email, avatarUrl, isSeller, initialTheme }: AccountMenuProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const pathname = usePathname()
  const [lastPath, setLastPath] = useState(pathname)

  // Close on route change (state adjusted during render, no effect needed)
  if (pathname !== lastPath) {
    setLastPath(pathname)
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
        buttonRef.current?.focus()
      }
    }
    function onPointer(e: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('mousedown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('mousedown', onPointer)
    }
  }, [open])

  const initials = getInitials(name, email)

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label="Account menu"
        onClick={() => setOpen(o => !o)}
        className="inline-flex items-center gap-1.5 rounded-full p-1 transition-colors duration-150 ease-out hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fg"
      >
        <span className="relative flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-primary text-xs font-bold text-white">
          {avatarUrl && isAllowedImageSrc(avatarUrl) ? (
            <Image src={avatarUrl} alt="" fill className="object-cover" sizes="32px" />
          ) : (
            initials
          )}
        </span>
        <ChevronDown className="h-4 w-4 text-fg-muted" aria-hidden="true" />
      </button>

      {open && (
        <div
          id={panelId}
          className="absolute right-0 mt-2 w-60 rounded-xl border border-default bg-surface p-1 shadow-lg"
        >
          <div className="border-b border-default px-3 py-2">
            <p className="truncate text-sm font-semibold text-fg">{name || email}</p>
            {name && <p className="truncate text-xs text-fg-muted">{email}</p>}
          </div>
          <ul className="py-1">
            <li>
              <Link href="/dashboard" className={itemClass}>
                Dashboard
              </Link>
            </li>
            <li>
              <Link href="/dashboard/bookings" className={itemClass}>
                My bookings
              </Link>
            </li>
            {isSeller && (
              <li>
                <Link href="/dashboard/listings" className={itemClass}>
                  My listings
                </Link>
              </li>
            )}
          </ul>
          <div className="flex items-center justify-between border-t border-default px-3 py-1">
            <span className="text-sm text-fg-muted">Theme</span>
            <ThemeToggle initial={initialTheme} />
          </div>
          <form action={signOutAction} className="border-t border-default pt-1">
            <button type="submit" className={`${itemClass} w-full text-left`}>
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  )
}
