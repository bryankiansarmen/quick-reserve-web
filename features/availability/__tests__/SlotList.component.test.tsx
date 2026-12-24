import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('../actions', () => ({ deleteSlotAction: vi.fn() }))

import { SlotList } from '../components/SlotList'

const slot = {
  id: 's1',
  listing_id: 'l1',
  start_time: '2026-12-27T23:00:00Z',
  end_time: '2026-12-28T00:00:00Z',
  is_booked: false,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
}

describe('SlotList', () => {
  it('shows each slot in venue time and says which zone that is', () => {
    render(<SlotList listingId="l1" timeZone="Asia/Manila" slots={[slot]} />)

    const text = 'Mon, Dec 28, 2026 • 7:00 AM – 8:00 AM'
    expect(screen.getByText(text)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: `Delete slot on ${text}` })).toBeInTheDocument()
    expect(screen.getByText('Times are in Asia/Manila (GMT+8)')).toBeInTheDocument()
  })

  it('labels the current offset when there are no slots', () => {
    render(<SlotList listingId="l1" timeZone="Asia/Manila" slots={[]} />)

    expect(screen.getByText('Times are in Asia/Manila (GMT+8)')).toBeInTheDocument()
  })
})
