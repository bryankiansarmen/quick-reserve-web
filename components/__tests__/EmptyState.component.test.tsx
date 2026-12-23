import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { Inbox } from 'lucide-react'
import { EmptyState } from '@/components/ui/EmptyState'

describe('EmptyState', () => {
  it('renders title as h2, description and action', () => {
    render(
      <EmptyState
        icon={Inbox}
        title="Nothing here"
        description="Add something"
        action={<a href="/x">Go</a>}
      />
    )
    expect(screen.getByRole('heading', { level: 2, name: 'Nothing here' })).toBeTruthy()
    expect(screen.getByText('Add something')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Go' })).toBeTruthy()
  })

  it('omits optional parts', () => {
    render(<EmptyState icon={Inbox} title="Only title" />)
    expect(screen.getByRole('heading', { level: 2 })).toBeTruthy()
  })
})
