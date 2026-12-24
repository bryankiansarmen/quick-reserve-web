import { describe, it, expect, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

vi.mock('@/lib/auth/session', () => ({
  requireUser: vi.fn(async () => ({ id: 'u1', email: 'u1@example.com' })),
  getCurrentProfile: vi.fn(async () => ({ full_name: 'Uma', roles: ['buyer'] })),
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn(async () => ({})) }))
vi.mock('@/features/bookings/queries', () => ({
  getBuyerBookings: vi.fn(async () => ({
    upcoming: [
      {
        status: 'confirmed',
        listing: { title: 'Court', time_zone: 'Asia/Manila' },
        slot: { start_time: '2026-12-27T23:00:00Z', end_time: '2026-12-28T00:00:00Z' },
      },
    ],
    past: [],
  })),
}))
vi.mock('@/features/profiles/components/BecomeSellerButton', () => ({
  BecomeSellerButton: () => null,
}))

import DashboardPage from '@/app/dashboard/page'

describe('dashboard next booking', () => {
  it('shows the slot in venue time', async () => {
    render(await DashboardPage())

    expect(
      screen.getByText('Monday, December 28 · 7:00 AM - 8:00 AM GMT+8'),
    ).toBeInTheDocument()
  })
})
