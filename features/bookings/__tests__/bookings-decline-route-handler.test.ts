import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { NextRequest } from 'next/server'
import { PATCH } from '@/app/api/bookings/[id]/route'

const BOOKING_ID = '550e8400-e29b-41d4-a716-446655440000'

const m = vi.hoisted(() => ({
  mockRpc: vi.fn(),
  mockGetStripe: vi.fn(),
  mockCancelPaymentIntent: vi.fn(),
  afterCallbacks: [] as Array<() => unknown>,
}))

// `after` throws outside a request, so collect its callbacks and run them on demand.
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (callback: () => unknown) => {
    m.afterCallbacks.push(callback)
  },
}))

// No `from`: the route must leave every check to decline_booking().
vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: {
      getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'seller-1' } }, error: null }),
    },
    rpc: m.mockRpc,
  }),
}))

vi.mock('@/lib/stripe/server', () => ({ getStripe: m.mockGetStripe }))

async function flushAfter() {
  await Promise.all(m.afterCallbacks.splice(0).map((callback) => callback()))
}

function decline() {
  const request = new NextRequest(`http://localhost:3000/api/bookings/${BOOKING_ID}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'decline' }),
  })
  return PATCH(request, { params: Promise.resolve({ id: BOOKING_ID }) })
}

beforeEach(() => {
  m.afterCallbacks.length = 0
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.mockRpc
    .mockReset()
    .mockResolvedValue({ data: { stripe_payment_intent_id: 'pi_test_123' }, error: null })
  m.mockCancelPaymentIntent.mockReset().mockResolvedValue({})
  m.mockGetStripe
    .mockReset()
    .mockReturnValue({ paymentIntents: { cancel: m.mockCancelPaymentIntent } })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('PATCH /api/bookings/[id] — decline releases the card hold', () => {
  it('cancels the Payment Intent after the decline is saved', async () => {
    const response = await decline()
    await flushAfter()

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ data: { id: BOOKING_ID, status: 'cancelled' } })
    expect(m.mockRpc).toHaveBeenCalledWith('decline_booking', { p_booking_id: BOOKING_ID })
    expect(m.mockCancelPaymentIntent).toHaveBeenCalledWith('pi_test_123')
    expect(m.mockRpc.mock.invocationCallOrder[0]).toBeLessThan(
      m.mockCancelPaymentIntent.mock.invocationCallOrder[0],
    )
  })

  it('replies before the hold is released', async () => {
    const response = await decline()

    expect(response.status).toBe(200)
    expect(m.mockCancelPaymentIntent).not.toHaveBeenCalled()
    expect(m.afterCallbacks).toHaveLength(1)
    await flushAfter()
    expect(m.mockCancelPaymentIntent).toHaveBeenCalledWith('pi_test_123')
  })

  it('logs a throwing Stripe release without failing the callback', async () => {
    m.mockGetStripe.mockImplementation(() => {
      throw new Error('stripe misconfigured')
    })

    const response = await decline()
    await expect(flushAfter()).resolves.toBeUndefined()

    expect(response.status).toBe(200)
    const entries = vi.mocked(console.error).mock.calls.map((call) => JSON.parse(call[0] as string))
    expect(entries).toContainEqual(
      expect.objectContaining({ event: 'booking_decline_release_failed' }),
    )
  })

  it('still returns 200 when Stripe rejects the cancellation', async () => {
    m.mockCancelPaymentIntent.mockRejectedValue(new Error('payment_intent_unexpected_state'))

    const response = await decline()
    await flushAfter()

    expect(response.status).toBe(200)
    expect((await response.json()).data.status).toBe('cancelled')
    expect(console.error).toHaveBeenCalled()
  })

  it('does not call Stripe when the booking has no Payment Intent', async () => {
    m.mockRpc.mockResolvedValue({ data: { stripe_payment_intent_id: null }, error: null })

    const response = await decline()
    await flushAfter()

    expect(response.status).toBe(200)
    expect(m.mockGetStripe).not.toHaveBeenCalled()
  })

  it.each([
    ['BKC01', 401, 'UNAUTHENTICATED'],
    ['BKC02', 404, 'NOT_FOUND'],
    ['22P02', 404, 'NOT_FOUND'],
    ['BKC03', 403, 'FORBIDDEN'],
    ['BKC04', 400, 'INVALID_ACTION'],
    ['08006', 500, 'INTERNAL_ERROR'],
  ])('maps the database error %s to %i %s and keeps the hold', async (dbCode, status, code) => {
    m.mockRpc.mockResolvedValue({ data: null, error: { code: dbCode, message: 'refused' } })

    const response = await decline()
    await flushAfter()

    expect(response.status).toBe(status)
    expect((await response.json()).error.code).toBe(code)
    expect(m.mockCancelPaymentIntent).not.toHaveBeenCalled()
    expect(m.afterCallbacks).toHaveLength(0)
  })
})
