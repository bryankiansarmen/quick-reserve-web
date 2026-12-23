import { describe, it, expect } from 'vitest'
import { cancelledBookingMessage } from '../cancelled-booking-message'

describe('cancelledBookingMessage', () => {
  it('promises a refund when no payment was recorded', () => {
    expect(cancelledBookingMessage(null)).toBe(
      'This booking was cancelled, or its hold expired. If your card was charged, the full amount is refunded automatically.',
    )
  })

  it('promises no refund when a paid booking was cancelled', () => {
    expect(cancelledBookingMessage('2026-12-23T10:00:00Z')).toBe('This booking was cancelled.')
  })
})
