import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import Stripe from 'stripe'
import { capturePaymentIntent } from '@/lib/stripe/capture-payment-intent'

const PAYMENT_INTENT_ID = 'pi_test_123'

const m = vi.hoisted(() => ({
  mockGetStripe: vi.fn(),
  mockCapture: vi.fn(),
  mockRetrieve: vi.fn(),
}))

vi.mock('@/lib/stripe/server', () => ({ getStripe: m.mockGetStripe }))

function stripeError(code: string) {
  return new Stripe.errors.StripeInvalidRequestError({
    type: 'invalid_request_error',
    code,
    message: 'message from Stripe',
  })
}

beforeEach(() => {
  vi.spyOn(console, 'log').mockImplementation(() => {})
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  vi.spyOn(console, 'error').mockImplementation(() => {})
  m.mockCapture.mockReset()
  m.mockRetrieve.mockReset()
  m.mockGetStripe.mockReset().mockReturnValue({
    paymentIntents: { capture: m.mockCapture, retrieve: m.mockRetrieve },
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('capturePaymentIntent', () => {
  it('returns captured when the charge succeeds, without a fixed idempotency key', async () => {
    m.mockCapture.mockResolvedValue({ status: 'succeeded' })

    expect(await capturePaymentIntent(PAYMENT_INTENT_ID)).toBe('captured')
    expect(m.mockCapture.mock.calls).toEqual([[PAYMENT_INTENT_ID]])
    expect(m.mockRetrieve).not.toHaveBeenCalled()
  })

  it('returns failed when capture resolves with another status', async () => {
    m.mockCapture.mockResolvedValue({ status: 'processing' })

    expect(await capturePaymentIntent(PAYMENT_INTENT_ID)).toBe('failed')
  })

  describe.each([
    ['a refused capture', stripeError('payment_intent_unexpected_state')],
    ['another Stripe error', stripeError('api_key_expired')],
    ['a lost response', new Stripe.errors.StripeConnectionError({ message: 'socket hang up' })],
    ['a non-Stripe error', new Error('network down')],
  ])('after %s', (_name, error) => {
    beforeEach(() => {
      m.mockCapture.mockRejectedValue(error)
    })

    it.each([
      ['succeeded', 'captured'],
      ['canceled', 'hold_expired'],
      ['requires_capture', 'failed'],
      ['requires_payment_method', 'failed'],
    ])('looks the intent up: %s means %s', async (status, expected) => {
      m.mockRetrieve.mockResolvedValue({ status })

      expect(await capturePaymentIntent(PAYMENT_INTENT_ID)).toBe(expected)
      expect(m.mockRetrieve).toHaveBeenCalledWith(PAYMENT_INTENT_ID)
    })

    it('returns unknown when the intent cannot be retrieved', async () => {
      m.mockRetrieve.mockRejectedValue(new Error('network down'))

      expect(await capturePaymentIntent(PAYMENT_INTENT_ID)).toBe('unknown')
    })
  })

  it.each(['charge_expired_for_capture', 'capture_charge_authorization_expired'])(
    'returns hold_expired on %s, without retrieving the intent',
    async (code) => {
      m.mockCapture.mockRejectedValue(stripeError(code))

      expect(await capturePaymentIntent(PAYMENT_INTENT_ID)).toBe('hold_expired')
      expect(m.mockRetrieve).not.toHaveBeenCalled()
    },
  )

  it('returns failed when Stripe is not configured', async () => {
    m.mockGetStripe.mockReturnValue(null)

    expect(await capturePaymentIntent(PAYMENT_INTENT_ID)).toBe('failed')
  })

  it('logs the Stripe error code but not its message', async () => {
    m.mockCapture.mockRejectedValue(stripeError('api_key_expired'))
    m.mockRetrieve.mockRejectedValue(stripeError('lock_timeout'))

    await capturePaymentIntent(PAYMENT_INTENT_ID)

    const logged = JSON.stringify(vi.mocked(console.error).mock.calls)
    expect(logged).toContain('api_key_expired')
    expect(logged).toContain('lock_timeout')
    expect(logged).not.toContain('message from Stripe')
  })
})
