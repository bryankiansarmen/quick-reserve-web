import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('next/navigation', () => ({
  redirect: vi.fn(() => {
    throw new Error('redirect')
  }),
}))

let listingsResult: { data: unknown[] | null; error: unknown } = { data: [], error: null }

function chain(result: unknown) {
  const builder: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order']) builder[m] = () => builder
  builder.single = () => Promise.resolve({ data: { roles: ['buyer', 'seller'] } })
  builder.then = (resolve: (v: unknown) => void) => resolve(result)
  return builder
}

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (table: string) => chain(table === 'listings' ? listingsResult : { data: null }),
  })),
}))

const sellerBookings = vi.fn()
vi.mock('@/features/bookings/queries', () => ({
  getSellerBookings: (...args: unknown[]) => sellerBookings(...args),
}))
vi.mock('@/features/bookings/components/SellerBookingCard', () => ({
  SellerBookingCard: ({ booking }: { booking: { id: string } }) => <li>booking {booking.id}</li>,
}))
vi.mock('@/features/listings/components/ListingStatusToggle', () => ({
  default: () => null,
}))

import SellerBookingsPage from '@/app/dashboard/seller-bookings/page'
import SellerListingsPage from '@/app/dashboard/listings/page'

describe('dashboard empty states show a single primary action', () => {
  beforeEach(() => {
    sellerBookings.mockReset()
    listingsResult = { data: [], error: null }
  })

  it('seller bookings: one "Manage listings" CTA when both sections are empty', async () => {
    sellerBookings.mockResolvedValue({ pending: [], other: [] })
    render(await SellerBookingsPage())
    expect(screen.getAllByRole('link', { name: 'Manage listings' })).toHaveLength(1)
  })

  it('seller bookings: Other bookings keeps its CTA when Requests has bookings', async () => {
    sellerBookings.mockResolvedValue({ pending: [{ id: 'b1' }], other: [] })
    render(await SellerBookingsPage())
    expect(screen.getAllByRole('link', { name: 'Manage listings' })).toHaveLength(1)
  })

  it('listings: hides the header "New listing" button when there are no listings', async () => {
    render(await SellerListingsPage())
    expect(screen.queryByRole('link', { name: /new listing/i })).toBeNull()
    expect(screen.getByRole('link', { name: 'Create your first listing' })).toBeTruthy()
  })

  it('listings: shows the header "New listing" button when listings exist', async () => {
    listingsResult = {
      data: [
        {
          id: 'l1',
          title: 'Studio',
          category: 'photography-studio',
          price_cents: 5000,
          status: 'published',
          location: 'Manila',
          created_at: '2026-01-01',
          images: [],
          slot_count: [{ count: 2 }],
        },
      ],
      error: null,
    }
    render(await SellerListingsPage())
    expect(screen.getByRole('link', { name: /new listing/i })).toBeTruthy()
    expect(screen.queryByRole('link', { name: 'Create your first listing' })).toBeNull()
  })
})
