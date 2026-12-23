import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { POST } from '@/app/api/bookings/route'

const LISTING_ID = '550e8400-e29b-41d4-a716-446655440000'
const SLOT_ID = '660e8400-e29b-41d4-a716-446655440000'

const m = vi.hoisted(() => ({
  mockGetStripe: vi.fn(),
  mockCreatePaymentIntent: vi.fn(),
  mockCancelPaymentIntent: vi.fn(),
  mockVerifySlot: vi.fn(),
  mockCreatePending: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'buyer-1' } }, error: null }),
    },
  }),
}))

vi.mock('@/lib/stripe/server', () => ({ getStripe: m.mockGetStripe }))

vi.mock('@/features/bookings/queries', () => ({
  verifySlotAvailability: m.mockVerifySlot,
  createPendingBooking: m.mockCreatePending,
}))

function callPOST() {
  return POST(
    new NextRequest('http://localhost:3000/api/bookings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listing_id: LISTING_ID, slot_id: SLOT_ID }),
    }),
  )
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.mockCancelPaymentIntent.mockReset().mockResolvedValue({})
  m.mockCreatePending.mockReset()
  m.mockCreatePaymentIntent
    .mockReset()
    .mockResolvedValue({ id: 'pi_new', client_secret: 'secret' })
  m.mockGetStripe.mockReturnValue({
    paymentIntents: { create: m.mockCreatePaymentIntent, cancel: m.mockCancelPaymentIntent },
  })
  m.mockVerifySlot.mockResolvedValue({
    booking_mode: 'instant',
    listing_price_cents: 5000,
    seller_id: 'seller-1',
    listing_title: 'Court',
    start_time: '2099-01-01T10:00:00Z',
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('POST /api/bookings — Payment Intent', () => {
  it('accepts cards only, so a payment settles within the 30-minute hold', async () => {
    m.mockCreatePending.mockResolvedValue({ data: { id: 'booking-1' }, error: null })

    const response = await callPOST()

    expect(response.status).toBe(201)
    const params = m.mockCreatePaymentIntent.mock.calls[0][0]
    expect(params.payment_method_types).toEqual(['card'])
    expect(params).not.toHaveProperty('automatic_payment_methods')
  })
})

describe('POST /api/bookings — unknown booking mode', () => {
  it('fails before any Stripe call when the slot lookup refuses the mode', async () => {
    m.mockVerifySlot.mockRejectedValue(new Error('Unexpected value in listings.booking_mode'))

    const response = await callPOST()

    expect(response.status).toBe(500)
    expect(m.mockCreatePaymentIntent).not.toHaveBeenCalled()
    expect(m.mockCreatePending).not.toHaveBeenCalled()
  })
})

describe('POST /api/bookings — capture method', () => {
  it.each([
    ['request', 'manual'],
    ['instant', 'automatic'],
  ])('a %s listing uses %s capture for the intent and the insert', async (mode, capture) => {
    m.mockVerifySlot.mockResolvedValue({
      booking_mode: mode,
      listing_price_cents: 5000,
      seller_id: 'seller-1',
      listing_title: 'Court',
      start_time: '2099-01-01T10:00:00Z',
    })
    m.mockCreatePending.mockResolvedValue({ data: { id: 'booking-1' }, error: null })

    const response = await callPOST()

    expect(response.status).toBe(201)
    const params = m.mockCreatePaymentIntent.mock.calls[0][0]
    expect(params.capture_method).toBe(capture)
    expect(params.payment_method_types).toEqual(['card'])
    expect(m.mockCreatePending.mock.calls[0][1].capture_method).toBe(capture)
  })

  it('returns 409 and cancels the intent when the mode changed since lookup', async () => {
    m.mockVerifySlot.mockResolvedValue({
      booking_mode: 'instant',
      listing_price_cents: 5000,
      seller_id: 'seller-1',
      listing_title: 'Court',
      start_time: '2099-01-01T10:00:00Z',
    })
    m.mockCreatePending.mockResolvedValue({
      data: null,
      error: { code: '42501', message: 'new row violates row-level security policy' },
    })

    const response = await callPOST()
    const body = await response.json()

    expect(response.status).toBe(409)
    expect(body.error.code).toBe('SLOT_UNAVAILABLE')
    expect(m.mockCancelPaymentIntent).toHaveBeenCalledWith('pi_new')
  })
})

describe('POST /api/bookings — insert failures', () => {
  it.each(['23505', '42501'])(
    'maps insert error %s to 409 SLOT_UNAVAILABLE and cancels the Payment Intent',
    async (code) => {
      m.mockCreatePending.mockResolvedValue({ data: null, error: { code, message: 'rejected' } })

      const response = await callPOST()
      const body = await response.json()

      expect(response.status).toBe(409)
      expect(body.error.code).toBe('SLOT_UNAVAILABLE')
      expect(body.error.message).toBe(
        'This slot is no longer available. If you already started booking it, finish paying from My Bookings.',
      )
      expect(m.mockCancelPaymentIntent).toHaveBeenCalledWith('pi_new')
    },
  )

  it('still returns 500 for an unrelated insert error', async () => {
    m.mockCreatePending.mockResolvedValue({
      data: null,
      error: { code: '08006', message: 'lost' },
    })

    const response = await callPOST()

    expect(response.status).toBe(500)
    expect(m.mockCancelPaymentIntent).toHaveBeenCalledWith('pi_new')
  })
})
