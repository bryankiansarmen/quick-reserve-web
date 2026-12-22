import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { StatusBadge, type BadgeStatus } from '@/components/ui/StatusBadge'

const cases: [BadgeStatus, string, string][] = [
  ['pending', 'Pending', 'text-warning'],
  ['confirmed', 'Confirmed', 'text-success'],
  ['cancelled', 'Cancelled', 'text-danger'],
  ['completed', 'Completed', 'text-fg-muted'],
  ['draft', 'Draft', 'text-fg-muted'],
  ['published', 'Published', 'text-success'],
  ['archived', 'Archived', 'text-fg-muted'],
]

describe('StatusBadge', () => {
  it.each(cases)('renders %s with label, token icon and text-fg label', (status, label, iconClass) => {
    const { container } = render(<StatusBadge status={status} />)
    const badge = screen.getByText(label)
    const icon = container.querySelector('svg[aria-hidden="true"]')!
    expect(icon).toBeTruthy()
    const tokens = badge.className.split(/\s+/)
    expect(tokens).toContain('text-fg')
    for (const bad of ['text-success', 'text-warning', 'text-danger', 'text-fg-muted']) {
      expect(tokens).not.toContain(bad)
    }
    expect(icon.getAttribute('class')!.split(/\s+/)).toContain(iconClass)
  })

  it('uses token tint, no raw palette classes', () => {
    const { container } = render(<StatusBadge status="pending" />)
    const cls = container.firstElementChild!.className
    expect(cls).toContain('bg-warning/10')
    expect(cls).not.toMatch(/amber-|green-/)
  })

  it('falls back to neutral with capitalised raw label for unknown status', () => {
    render(<StatusBadge status="weird" />)
    const badge = screen.getByText('Weird')
    expect(badge.className).toContain('bg-surface-muted')
  })
})
