/**
 * Text shown to the buyer of a cancelled booking.
 *
 * `confirmed_at` is set only when a payment was recorded. While it is null, any
 * charge that lands is refunded automatically; once it is set, cancelling the
 * booking refunds nothing, so the text must not promise a refund.
 */
export function cancelledBookingMessage(confirmedAt: string | null): string {
  return confirmedAt === null
    ? 'This booking was cancelled, or its hold expired. If your card was charged, the full amount is refunded automatically.'
    : 'This booking was cancelled.'
}
