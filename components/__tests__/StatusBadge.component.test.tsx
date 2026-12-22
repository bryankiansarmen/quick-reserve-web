import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { StatusBadge, type BadgeStatus } from '@/components/ui/StatusBadge'

const cases: [BadgeStatus, string][] = [
  ['pending', 'Pending'],
  ['confirmed', 'Confirmed'],
  ['cancelled', 'Cancelled'],
  ['completed', 'Completed'],
  ['draft', 'Draft'],
  ['published', 'Published'],
  ['archived', 'Archived'],
]

describe('StatusBadge', () => {
  it.each(cases)('renders %s with label and aria-hidden icon', (status, label) => {
    const { container } = render(<StatusBadge status={status} />)
    const badge = screen.getByText(label)
    expect(badge).toBeTruthy()
    expect(container.querySelector('svg[aria-hidden="true"]')).toBeTruthy()
  })

  it('uses token colours, no raw palette classes', () => {
    const { container } = render(<StatusBadge status="pending" />)
    const cls = container.firstElementChild!.className
    expect(cls).toContain('bg-warning/10')
    expect(cls).not.toMatch(/amber-|green-/)
  })
})
