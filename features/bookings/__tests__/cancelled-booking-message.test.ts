import { describe, it, expect } from 'vitest'
import { cancelledBookingMessage } from '../cancelled-booking-message'

const AT = '2026-12-23T10:00:00Z'
const UNPAID = { confirmed_at: null, authorized_at: null, accepted_at: null, cancel_reason: null }
const HELD = { ...UNPAID, authorized_at: AT }

const CONDITIONAL_REFUND =
  'This booking was cancelled, or its hold expired. If your card was charged, the full amount is refunded automatically.'

describe('cancelledBookingMessage', () => {
  it.each([null, 'expired', 'buyer_cancelled'] as const)(
    'promises a refund when no hold or payment was recorded (reason %s)',
    (cancel_reason) => {
      expect(cancelledBookingMessage({ ...UNPAID, cancel_reason })).toBe(CONDITIONAL_REFUND)
    },
  )

  it('promises no refund when a paid booking was cancelled', () => {
    expect(cancelledBookingMessage({ ...UNPAID, confirmed_at: AT })).toBe(
      'This booking was cancelled.',
    )
  })

  it('promises no refund when a request was cancelled after its charge', () => {
    expect(
      cancelledBookingMessage({
        confirmed_at: AT,
        authorized_at: AT,
        accepted_at: AT,
        cancel_reason: 'seller_cancelled',
      }),
    ).toBe('This booking was cancelled.')
  })

  it.each([
    ['declined', "The host couldn't accept this request."],
    ['expired', "The host didn't respond in time."],
    ['buyer_cancelled', 'This booking was cancelled.'],
    ['seller_cancelled', 'This booking was cancelled.'],
    [null, 'This booking was cancelled.'],
  ] as const)('says a held card was not charged (reason %s)', (cancel_reason, reason) => {
    expect(cancelledBookingMessage({ ...HELD, cancel_reason })).toBe(
      `${reason} Your card was not charged and the hold will be released.`,
    )
  })

  it('does not blame the host when an accepted request expired unpaid', () => {
    expect(
      cancelledBookingMessage({ ...HELD, accepted_at: AT, cancel_reason: 'expired' }),
    ).toBe(
      "We couldn't complete the payment before the card hold expired. Your card was not charged and the hold will be released.",
    )
  })

  // The charge may have gone through while the booking was being cancelled.
  it.each(['buyer_cancelled', 'seller_cancelled'] as const)(
    'does not rule out a charge when an accepted request was cancelled (reason %s)',
    (cancel_reason) => {
      expect(cancelledBookingMessage({ ...HELD, accepted_at: AT, cancel_reason })).toBe(
        CONDITIONAL_REFUND,
      )
    },
  )
})
