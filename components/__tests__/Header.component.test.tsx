import { describe, it, expect, vi, beforeEach } from 'vitest'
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

  beforeEach(() => {
    delete document.documentElement.dataset.theme
    document.cookie = 'theme=; path=/; max-age=0'
  })

  it('uses the disclosure pattern, not an ARIA menu', () => {
    render(<AccountMenu {...props} />)
    const btn = screen.getByRole('button', { name: /account menu/i })
    expect(btn.getAttribute('aria-haspopup')).toBeNull()
    fireEvent.click(btn)
    expect(screen.queryByRole('menu')).toBeNull()
    expect(screen.queryAllByRole('menuitem')).toHaveLength(0)
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeTruthy()
  })

  it('keeps the chosen theme when the menu is closed and reopened', () => {
    render(<AccountMenu {...props} />)
    const btn = screen.getByRole('button', { name: /account menu/i })
    fireEvent.click(btn)
    fireEvent.click(screen.getByRole('button', { name: 'Theme: System' }))
    expect(screen.getByRole('button', { name: 'Theme: Light' })).toBeTruthy()
    fireEvent.click(btn) // close
    expect(screen.queryByRole('button', { name: /^Theme:/ })).toBeNull()
    fireEvent.click(btn) // reopen
    const toggle = screen.getByRole('button', { name: 'Theme: Light' })
    fireEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Theme: Dark' })).toBeTruthy()
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('toggles, shows sign out and closes on Escape', () => {
    render(<AccountMenu {...props} />)
    const btn = screen.getByRole('button', { name: /account menu/i })
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(btn)
    expect(btn.getAttribute('aria-expanded')).toBe('true')
    const panelId = btn.getAttribute('aria-controls')
    expect(panelId).toBeTruthy()
    expect(document.getElementById(panelId!)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'My listings' })).toBeTruthy()
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    expect(screen.queryByRole('button', { name: 'Sign out' })).toBeNull()
  })

  it('hides My listings for non-sellers and closes on outside click', () => {
    render(<AccountMenu {...props} isSeller={false} />)
    const btn = screen.getByRole('button', { name: /account menu/i })
    fireEvent.click(btn)
    expect(screen.queryByRole('link', { name: 'My listings' })).toBeNull()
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
