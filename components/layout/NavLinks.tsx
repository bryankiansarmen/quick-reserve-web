'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

export interface NavLinkItem {
  href: string
  label: string
}

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(href + '/')
}

/** Primary nav links; the current page gets aria-current="page" and text-primary-fg. */
export function NavLinks({
  links,
  className = '',
  linkClassName = '',
}: {
  links: NavLinkItem[]
  className?: string
  linkClassName?: string
}) {
  const pathname = usePathname()
  return (
    <ul className={className}>
      {links.map(link => {
        const active = isActivePath(pathname, link.href)
        return (
          <li key={link.href}>
            <Link
              href={link.href}
              aria-current={active ? 'page' : undefined}
              className={`text-sm font-medium transition-colors duration-150 ease-out hover:text-primary-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fg ${
                active ? 'text-primary-fg' : 'text-fg-muted'
              } ${linkClassName}`}
            >
              {link.label}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
