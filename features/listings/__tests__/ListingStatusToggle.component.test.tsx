import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('../actions', () => ({ updateListingStatusAction: vi.fn() }))

import ListingStatusToggle from '../components/ListingStatusToggle'
import { ToastProvider } from '@/components/ui/Toast'

describe('ListingStatusToggle', () => {
  it('Re-publish uses the primary token styling (no off-palette emerald)', () => {
    render(
      <ToastProvider>
        <ListingStatusToggle listingId="l1" currentStatus="archived" hasImages />
      </ToastProvider>,
    )
    const btn = screen.getByRole('button', { name: 'Re-publish' })
    expect(btn.className).toContain('bg-primary')
    expect(btn.className).toContain('focus:ring-primary-fg')
    expect(btn.className).not.toMatch(/emerald/)
  })
})
