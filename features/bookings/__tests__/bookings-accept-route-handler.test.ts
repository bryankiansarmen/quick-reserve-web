import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import Stripe from 'stripe'
import { PATCH } from '@/app/api/bookings/[id]/route'

const BOOKING_ID = '550e8400-e29b-41d4-a716-446655440000'

const m = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockGetStripe: vi.fn(),
  mockCapture: vi.fn(),
  mockRetrieve: vi.fn(),
  mockCancelPaymentIntent: vi.fn(),
}))

// No `from`: the route must leave every check to accept_booking().
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'seller-1' } }, error: null }),
    },
    rpc: m.mockRpc,
  }),
}))

vi.mock('@/lib/stripe/server', () => ({ getStripe: m.mockGetStripe }))

function accept() {
  const request = new NextRequest(`http://localhost:3000/api/bookings/${BOOKING_ID}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'accept' }),
  })
  return PATCH(request, { params: Promise.resolve({ id: BOOKING_ID }) })
}

function stripeError(code: string) {
  return new Stripe.errors.StripeInvalidRequestError({
    type: 'invalid_request_error',
    code,
    message: 'message from Stripe',
  })
}

const HOLD_EXPIRED = {
  code: 'HOLD_EXPIRED',
  message: "The card hold for this request has expired, so the booking can't be accepted.",
}
const PAYMENT_FAILED = {
  code: 'PAYMENT_FAILED',
  message:
    "We couldn't charge the buyer's card. The booking isn't confirmed yet. Please try again.",
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.mockRpc
    .mockReset()
    .mockResolvedValue({ data: { stripe_payment_intent_id: 'pi_test_123' }, error: null })
  m.mockCapture.mockReset().mockResolvedValue({ status: 'succeeded' })
  m.mockRetrieve.mockReset()
  m.mockCancelPaymentIntent.mockReset()
  m.mockGetStripe.mockReset().mockReturnValue({
    paymentIntents: {
      capture: m.mockCapture,
      retrieve: m.mockRetrieve,
      cancel: m.mockCancelPaymentIntent,
    },
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('PATCH /api/bookings/[id] — accept charges the buyer', () => {
  it('accepts first, then captures, and leaves confirming to the webhook', async () => {
    const response = await accept()

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      data: { id: BOOKING_ID, status: 'pending', payment: 'captured' },
    })
    expect(m.mockRpc).toHaveBeenCalledWith('accept_booking', { p_booking_id: BOOKING_ID })
    expect(m.mockCapture).toHaveBeenCalledWith('pi_test_123')
    expect(m.mockRpc.mock.invocationCallOrder[0]).toBeLessThan(
      m.mockCapture.mock.invocationCallOrder[0],
    )
    expect(m.mockCancelPaymentIntent).not.toHaveBeenCalled()
  })

  it('returns 200 when an earlier attempt already charged the card', async () => {
    m.mockCapture.mockRejectedValue(stripeError('payment_intent_unexpected_state'))
    m.mockRetrieve.mockResolvedValue({ status: 'succeeded' })

    const response = await accept()

    expect(response.status).toBe(200)
    expect((await response.json()).data.payment).toBe('captured')
  })

  it('returns 409 HOLD_EXPIRED when Stripe has cancelled the intent', async () => {
    m.mockCapture.mockRejectedValue(stripeError('payment_intent_unexpected_state'))
    m.mockRetrieve.mockResolvedValue({ status: 'canceled' })

    const response = await accept()

    expect(response.status).toBe(409)
    expect((await response.json()).error).toEqual(HOLD_EXPIRED)
  })

  it('returns 502 PAYMENT_FAILED when the capture fails', async () => {
    m.mockCapture.mockRejectedValue(stripeError('processing_error'))
    m.mockRetrieve.mockResolvedValue({ status: 'requires_capture' })

    const response = await accept()

    expect(response.status).toBe(502)
    expect((await response.json()).error).toEqual(PAYMENT_FAILED)
  })

  it('returns 200 when the capture response was lost but the card was charged', async () => {
    m.mockCapture.mockRejectedValue(new Error('network down'))
    m.mockRetrieve.mockResolvedValue({ status: 'succeeded' })

    const response = await accept()

    expect(response.status).toBe(200)
    expect((await response.json()).data.payment).toBe('captured')
  })

  it('returns 502 without claiming a failed charge when the result is unknown', async () => {
    m.mockCapture.mockRejectedValue(new Error('network down'))
    m.mockRetrieve.mockRejectedValue(new Error('network down'))

    const response = await accept()

    expect(response.status).toBe(502)
    expect((await response.json()).error).toEqual({
      code: 'PAYMENT_FAILED',
      message: "We couldn't confirm the charge yet. Please check again in a moment.",
    })
  })

  it('returns 502 PAYMENT_FAILED when Stripe is not configured', async () => {
    m.mockGetStripe.mockReturnValue(null)

    const response = await accept()

    expect(response.status).toBe(502)
    expect((await response.json()).error).toEqual(PAYMENT_FAILED)
  })

  it('returns 502 PAYMENT_FAILED when the booking has no Payment Intent', async () => {
    m.mockRpc.mockResolvedValue({ data: { stripe_payment_intent_id: null }, error: null })

    const response = await accept()

    expect(response.status).toBe(502)
    expect((await response.json()).error).toEqual(PAYMENT_FAILED)
    expect(m.mockCapture).not.toHaveBeenCalled()
  })

  it.each([
    ['BKC01', 401, 'UNAUTHENTICATED'],
    ['BKC02', 404, 'NOT_FOUND'],
    ['22P02', 404, 'NOT_FOUND'],
    ['BKC03', 403, 'FORBIDDEN'],
    ['BKC04', 400, 'INVALID_ACTION'],
    ['BKC05', 400, 'INVALID_ACTION'],
    ['BKC06', 409, 'HOLD_EXPIRED'],
    ['08006', 500, 'INTERNAL_ERROR'],
  ])('maps the database error %s to %i %s and never charges', async (dbCode, status, code) => {
    m.mockRpc.mockResolvedValue({ data: null, error: { code: dbCode, message: 'refused' } })

    const response = await accept()

    expect(response.status).toBe(status)
    expect((await response.json()).error.code).toBe(code)
    expect(m.mockCapture).not.toHaveBeenCalled()
  })

  it('gives the same HOLD_EXPIRED message when the answer came too late', async () => {
    m.mockRpc.mockResolvedValue({ data: null, error: { code: 'BKC06', message: 'closed' } })

    expect((await (await accept()).json()).error).toEqual(HOLD_EXPIRED)
  })

  it('explains that the slot has started, without saying anything about the charge', async () => {
    m.mockRpc.mockResolvedValue({ data: null, error: { code: 'BKC05', message: 'started' } })

    const response = await accept()

    expect((await response.json()).error.message).toBe(
      'This slot has already started, so the request can no longer be accepted.',
    )
    expect(m.mockCapture).not.toHaveBeenCalled()
    expect(m.mockRetrieve).not.toHaveBeenCalled()
  })

  it('tells a host who accepts twice that the booking may already be confirmed', async () => {
    m.mockRpc.mockResolvedValue({ data: null, error: { code: 'BKC04', message: 'status' } })

    expect((await (await accept()).json()).error.message).toBe(
      "This request can't be accepted. It may already be confirmed or cancelled.",
    )
  })
})
