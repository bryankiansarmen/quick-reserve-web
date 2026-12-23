import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

const mockPathname = vi.fn(() => '/dashboard')
vi.mock('next/navigation', () => ({ usePathname: () => mockPathname() }))

import { DashboardNav } from '../layout/DashboardNav'

function links() {
  // sidebar + tab bar both render; check the sidebar nav
  return screen.getAllByRole('navigation', { name: /dashboard/i })
}

describe('DashboardNav', () => {
  beforeEach(() => mockPathname.mockReturnValue('/dashboard'))

  it('pads the mobile tab bar for the safe-area inset', () => {
    render(<DashboardNav isSeller={false} />)
    const tabBar = links().find((n) => n.className.includes('lg:hidden'))
    expect(tabBar?.className).toContain('pb-[env(safe-area-inset-bottom)]')
  })

  it('uses the short "Bookings" label in the mobile tab bar and the full label in the sidebar', () => {
    render(<DashboardNav isSeller={false} />)
    const navs = links()
    const tabBar = navs.find((n) => n.className.includes('lg:hidden'))!
    const sidebar = navs.find((n) => n !== tabBar)!
    expect(tabBar.textContent).toContain('Bookings')
    expect(tabBar.textContent).not.toContain('My bookings')
    expect(tabBar.querySelector('a')!.className).toContain('whitespace-nowrap')
    expect(sidebar.textContent).toContain('My bookings')
  })

  it('shows 2 items for a buyer in each nav', () => {
    render(<DashboardNav isSeller={false} />)
    for (const nav of links()) {
      expect(nav.querySelectorAll('a')).toHaveLength(2)
    }
  })

  it('shows 5 items for a seller in each nav', () => {
    render(<DashboardNav isSeller />)
    for (const nav of links()) {
      expect(nav.querySelectorAll('a')).toHaveLength(5)
    }
  })

  it('marks Earnings current on /dashboard/earnings and not Overview', () => {
    mockPathname.mockReturnValue('/dashboard/earnings')
    render(<DashboardNav isSeller />)
    for (const nav of links()) {
      const current = nav.querySelectorAll('[aria-current="page"]')
      expect(current).toHaveLength(1)
      expect(current[0].textContent).toMatch(/earnings/i)
    }
  })

  it('marks only Overview current on /dashboard', () => {
    render(<DashboardNav isSeller />)
    for (const nav of links()) {
      const current = nav.querySelectorAll('[aria-current="page"]')
      expect(current).toHaveLength(1)
      expect(current[0].textContent).toMatch(/overview/i)
    }
  })

  it('keeps parent item current on nested paths', () => {
    mockPathname.mockReturnValue('/dashboard/listings/abc/slots')
    render(<DashboardNav isSeller />)
    const current = links()[0].querySelectorAll('[aria-current="page"]')
    expect(current).toHaveLength(1)
    expect(current[0].textContent).toMatch(/listings/i)
  })
})
