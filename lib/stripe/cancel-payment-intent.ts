import { getStripe } from '@/lib/stripe/server'

/**
 * Best-effort Stripe Payment Intent cancellation. Failures are logged, never
 * thrown: callers have already committed their database change (or are
 * unwinding a failed one) and must not fail because Stripe said no. A payment
 * that already succeeded cannot be cancelled; the webhook service refunds
 * payments that land on a cancelled booking.
 */
export async function cancelStripePaymentIntent(
  bookingId: string | null,
  paymentIntentId: string | null,
): Promise<void> {
  if (!paymentIntentId) return

  const stripe = getStripe()
  if (!stripe) {
    console.warn(
      '[cancelStripePaymentIntent] Stripe not configured — skipping Payment Intent cancellation.',
      { bookingId },
    )
    return
  }

  try {
    await stripe.paymentIntents.cancel(paymentIntentId)
    console.log('[cancelStripePaymentIntent] Cancelled Stripe Payment Intent.', {
      bookingId,
      paymentIntentId,
    })
  } catch (error) {
    console.error('[cancelStripePaymentIntent] Failed to cancel Payment Intent (non-fatal):', {
      bookingId,
      paymentIntentId,
      error: error instanceof Error ? error.message : 'Unknown error',
    })
  }
}
