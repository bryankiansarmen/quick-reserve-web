import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { PATCH } from '@/app/api/bookings/[id]/route'

const BOOKING_ID = '550e8400-e29b-41d4-a716-446655440000'

const m = vi.hoisted(() => ({
  mockFetchSingle: vi.fn(),
  mockUpdateSingle: vi.fn(),
  mockGetStripe: vi.fn(),
  mockCancelPaymentIntent: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'seller-1' } }, error: null }),
    },
    from: () => ({
      select: () => ({ eq: () => ({ single: m.mockFetchSingle }) }),
      update: () => ({
        eq: () => ({ select: () => ({ single: m.mockUpdateSingle }) }),
      }),
    }),
  }),
}))

vi.mock('@/lib/stripe/server', () => ({ getStripe: m.mockGetStripe }))

function callPATCH(action: 'accept' | 'decline') {
  const request = new NextRequest(`http://localhost:3000/api/bookings/${BOOKING_ID}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action }),
  })
  return PATCH(request, { params: Promise.resolve({ id: BOOKING_ID }) })
}

function pendingBooking(paymentIntentId: string | null) {
  return {
    data: {
      id: BOOKING_ID,
      status: 'pending',
      stripe_payment_intent_id: paymentIntentId,
      listing: { booking_mode: 'request' },
    },
    error: null,
  }
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.mockFetchSingle.mockResolvedValue(pendingBooking('pi_test_123'))
  m.mockCancelPaymentIntent.mockReset().mockResolvedValue({})
  m.mockGetStripe.mockReset().mockReturnValue({ paymentIntents: { cancel: m.mockCancelPaymentIntent } })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('PATCH /api/bookings/[id] — decline releases the Payment Intent', () => {
  it('cancels the Payment Intent after the decline is saved', async () => {
    m.mockUpdateSingle.mockResolvedValue({
      data: { id: BOOKING_ID, status: 'cancelled' },
      error: null,
    })

    const response = await callPATCH('decline')

    expect(response.status).toBe(200)
    expect(m.mockCancelPaymentIntent).toHaveBeenCalledWith('pi_test_123')
  })

  it('does not cancel the Payment Intent on accept', async () => {
    m.mockUpdateSingle.mockResolvedValue({
      data: { id: BOOKING_ID, status: 'confirmed' },
      error: null,
    })

    const response = await callPATCH('accept')

    expect(response.status).toBe(200)
    expect(m.mockCancelPaymentIntent).not.toHaveBeenCalled()
  })

  it('does not cancel the Payment Intent when the decline was not saved', async () => {
    m.mockUpdateSingle.mockResolvedValue({
      data: null,
      error: { code: 'PGRST116', message: 'blocked' },
    })

    const response = await callPATCH('decline')

    expect(response.status).toBe(403)
    expect(m.mockCancelPaymentIntent).not.toHaveBeenCalled()
  })

  it('still returns 200 when Stripe rejects the cancellation', async () => {
    m.mockUpdateSingle.mockResolvedValue({
      data: { id: BOOKING_ID, status: 'cancelled' },
      error: null,
    })
    m.mockCancelPaymentIntent.mockRejectedValue(new Error('payment_intent_unexpected_state'))

    const response = await callPATCH('decline')
    const body = await response.json()

    expect(response.status).toBe(200)
    expect(body.data.status).toBe('cancelled')
    expect(console.error).toHaveBeenCalled()
  })

  it('does not call Stripe when the booking has no Payment Intent', async () => {
    m.mockFetchSingle.mockResolvedValue(pendingBooking(null))
    m.mockUpdateSingle.mockResolvedValue({
      data: { id: BOOKING_ID, status: 'cancelled' },
      error: null,
    })

    const response = await callPATCH('decline')

    expect(response.status).toBe(200)
    expect(m.mockGetStripe).not.toHaveBeenCalled()
    expect(m.mockCancelPaymentIntent).not.toHaveBeenCalled()
  })
})
