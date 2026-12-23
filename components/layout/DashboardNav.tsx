'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import {
  CalendarDays,
  Inbox,
  LayoutDashboard,
  Store,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import { isActivePath } from './NavLinks'

interface DashboardNavItem {
  href: string
  label: string
  /** Shorter label for the mobile tab bar, where space is tight. */
  shortLabel?: string
  icon: LucideIcon
  exact?: boolean
}

const BUYER_ITEMS: DashboardNavItem[] = [
  { href: '/dashboard', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/dashboard/bookings', label: 'My bookings', shortLabel: 'Bookings', icon: CalendarDays },
]

const SELLER_ITEMS: DashboardNavItem[] = [
  { href: '/dashboard/listings', label: 'Listings', icon: Store },
  { href: '/dashboard/seller-bookings', label: 'Requests', icon: Inbox },
  { href: '/dashboard/earnings', label: 'Earnings', icon: Wallet },
]

/** Sidebar at lg+, fixed bottom tab bar below lg. */
export function DashboardNav({ isSeller }: { isSeller: boolean }) {
  const pathname = usePathname()
  const items = isSeller ? [...BUYER_ITEMS, ...SELLER_ITEMS] : BUYER_ITEMS

  const isActive = (item: DashboardNavItem) =>
    item.exact ? pathname === item.href : isActivePath(pathname, item.href)

  return (
    <>
      <nav aria-label="Dashboard" className="hidden w-60 shrink-0 lg:flex">
        <ul className="flex w-full flex-col gap-1">
          {items.map(item => {
            const active = isActive(item)
            const Icon = item.icon
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fg ${
                    active
                      ? 'bg-primary/10 text-primary-dark dark:text-primary-fg'
                      : 'text-fg-muted hover:bg-surface-muted hover:text-fg'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {item.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>

      <nav
        aria-label="Dashboard mobile"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-default bg-surface pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="flex">
          {items.map(item => {
            const active = isActive(item)
            const Icon = item.icon
            return (
              <li key={item.href} className="flex-1">
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-xs font-medium transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary-fg whitespace-nowrap ${
                    active ? 'text-primary-fg' : 'text-fg-muted hover:text-fg'
                  }`}
                >
                  <Icon className="h-5 w-5" aria-hidden="true" />
                  {item.shortLabel ?? item.label}
                </Link>
              </li>
            )
          })}
        </ul>
      </nav>
    </>
  )
}
