import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { PATCH } from '@/app/api/bookings/[id]/route'

const BOOKING_ID = '550e8400-e29b-41d4-a716-446655440000'

const m = vi.hoisted(() => ({
  mockFetchSingle: vi.fn(),
  mockUpdateSingle: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'buyer-1' } }, error: null }),
    },
    from: () => ({
      select: () => ({ eq: () => ({ single: m.mockFetchSingle }) }),
      update: () => ({
        eq: () => ({ select: () => ({ single: m.mockUpdateSingle }) }),
      }),
    }),
  }),
}))

function callPATCH(action: 'accept' | 'decline') {
  const request = new NextRequest(`http://localhost:3000/api/bookings/${BOOKING_ID}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  })
  return PATCH(request, { params: Promise.resolve({ id: BOOKING_ID }) })
}

beforeEach(() => {
  // The route logs every failed update; keep the test output clean.
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.mockFetchSingle.mockResolvedValue({
    data: { id: BOOKING_ID, status: 'pending', listing: { booking_mode: 'request' } },
    error: null,
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('PATCH /api/bookings/[id] — accept/decline blocked by RLS', () => {
  it.each([
    ['accept', 'PGRST116'],
    ['decline', 'PGRST116'],
    ['accept', '42501'],
  ] as const)('returns 403 FORBIDDEN when %s fails with %s', async (action, code) => {
    m.mockUpdateSingle.mockResolvedValue({ data: null, error: { code, message: 'blocked' } })

    const response = await callPATCH(action)
    const body = await response.json()

    expect(response.status).toBe(403)
    expect(body.error.code).toBe('FORBIDDEN')
  })

  it('still returns 500 for an unrelated database error', async () => {
    m.mockUpdateSingle.mockResolvedValue({ data: null, error: { code: '08006', message: 'lost' } })

    const response = await callPATCH('accept')

    expect(response.status).toBe(500)
  })
})
