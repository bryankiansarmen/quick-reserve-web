import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

let mockPathname = '/search'
vi.mock('next/navigation', () => ({ usePathname: () => mockPathname }))
vi.mock('@/features/auth/actions', () => ({ signOutAction: vi.fn() }))

import { NavLinks } from '@/components/layout/NavLinks'
import { AccountMenu } from '@/components/layout/AccountMenu'
import { MobileNav } from '@/components/layout/MobileNav'

describe('NavLinks', () => {
  it('marks the active link with aria-current', () => {
    mockPathname = '/search'
    render(
      <NavLinks
        links={[
          { href: '/search', label: 'Browse spaces' },
          { href: '/dashboard', label: 'Dashboard' },
        ]}
      />
    )
    expect(screen.getByRole('link', { name: 'Browse spaces' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current')).toBeNull()
  })

  it('treats nested paths as active', () => {
    mockPathname = '/dashboard/bookings'
    render(<NavLinks links={[{ href: '/dashboard', label: 'Dashboard' }]} />)
    expect(screen.getByRole('link', { name: 'Dashboard' }).getAttribute('aria-current')).toBe('page')
  })
})

describe('AccountMenu', () => {
  const props = { name: 'Ada Lovelace', email: 'ada@example.com', avatarUrl: null, isSeller: true, initialTheme: 'system' as const }

  it('toggles, shows sign out and closes on Escape', () => {
    render(<AccountMenu {...props} />)
    const btn = screen.getByRole('button', { name: /account menu/i })
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(btn)
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy()
    expect(screen.getByRole('menuitem', { name: 'My listings' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
  })

  it('hides My listings for non-sellers and closes on outside click', () => {
    render(<AccountMenu {...props} isSeller={false} />)
    const btn = screen.getByRole('button', { name: /account menu/i })
    fireEvent.click(btn)
    expect(screen.queryByRole('menuitem', { name: 'My listings' })).toBeNull()
    fireEvent.mouseDown(document.body)
    expect(btn.getAttribute('aria-expanded')).toBe('false')
  })
})

describe('MobileNav', () => {
  it('opens a sheet with links and flips its label', () => {
    render(
      <MobileNav
        links={[{ href: '/search', label: 'Browse spaces' }]}
        signedIn={false}
        isSeller={false}
        initialTheme="system"
      />
    )
    fireEvent.click(screen.getByRole('button', { name: 'Open menu' }))
    expect(screen.getByRole('button', { name: 'Close menu' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Browse spaces' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Sign in' })).toBeTruthy()
  })
})
