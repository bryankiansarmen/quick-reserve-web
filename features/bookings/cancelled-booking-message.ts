import type { CheckoutBooking } from './types'

/**
 * Text shown to the buyer of a cancelled booking.
 *
 * `confirmed_at` is set only when a payment was recorded. Once it is set,
 * cancelling the booking refunds nothing, so the text must not promise a refund.
 *
 * `authorized_at` is set when a card hold was recorded. Such a card is charged
 * only after the host accepts, so without `accepted_at` it was never charged.
 *
 * In every other case the card may have been charged without the payment being
 * recorded, and is then refunded automatically. That includes every accepted
 * request, whatever ended it.
 */
export function cancelledBookingMessage(
  booking: Pick<
    CheckoutBooking['booking'],
    'confirmed_at' | 'authorized_at' | 'accepted_at' | 'cancel_reason'
  >,
): string {
  if (booking.confirmed_at) return 'This booking was cancelled.'

  if (!booking.authorized_at || booking.accepted_at) {
    return 'This booking was cancelled, or its hold expired. If your card was charged, the full amount is refunded automatically.'
  }

  let reason = 'This booking was cancelled.'
  if (booking.cancel_reason === 'expired') {
    reason = "The host didn't respond in time."
  } else if (booking.cancel_reason === 'declined') {
    reason = "The host couldn't accept this request."
  }
  return `${reason} Your card was not charged and the hold will be released.`
}
