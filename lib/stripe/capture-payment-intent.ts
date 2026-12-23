import Stripe from 'stripe'
import { getStripe } from '@/lib/stripe/server'

/** `unknown`: Stripe could not be asked whether the card was charged. */
export type CaptureResult = 'captured' | 'hold_expired' | 'failed' | 'unknown'

/** Stripe error codes for a card hold that ran out before it was captured. */
const HOLD_EXPIRED_CODES = ['charge_expired_for_capture', 'capture_charge_authorization_expired']

/**
 * Charge a card hold. Never throws. An error does not prove that the card was
 * not charged, because the response may have been lost, so the intent is looked
 * up after one. A hold that was already captured counts as captured, so it is
 * safe to call again. No idempotency key is set, because Stripe would replay a
 * stored failure on a later retry.
 */
export async function capturePaymentIntent(paymentIntentId: string): Promise<CaptureResult> {
  const stripe = getStripe()
  if (!stripe) {
    console.error('[capturePaymentIntent] Stripe not configured — cannot capture.', {
      paymentIntentId,
    })
    return 'failed'
  }

  try {
    const { status } = await stripe.paymentIntents.capture(paymentIntentId)
    if (status === 'succeeded') return 'captured'

    console.error('[capturePaymentIntent] Capture did not succeed:', { paymentIntentId, status })
    return 'failed'
  } catch (error) {
    const code = stripeErrorCode(error)
    console.error('[capturePaymentIntent] Failed to capture Payment Intent:', {
      paymentIntentId,
      code,
    })
    if (HOLD_EXPIRED_CODES.includes(code)) return 'hold_expired'
    return resultFromCurrentStatus(stripe, paymentIntentId)
  }
}

/** Settles a capture that raised an error by the intent's current status. */
async function resultFromCurrentStatus(
  stripe: Stripe,
  paymentIntentId: string,
): Promise<CaptureResult> {
  try {
    const { status } = await stripe.paymentIntents.retrieve(paymentIntentId)
    if (status === 'succeeded') return 'captured'
    if (status === 'canceled') return 'hold_expired'

    console.error('[capturePaymentIntent] Payment Intent was not captured:', {
      paymentIntentId,
      status,
    })
    return 'failed'
  } catch (error) {
    console.error('[capturePaymentIntent] Failed to retrieve Payment Intent:', {
      paymentIntentId,
      code: stripeErrorCode(error),
    })
    return 'unknown'
  }
}

function stripeErrorCode(error: unknown): string {
  return (error instanceof Stripe.errors.StripeError && error.code) || 'unknown'
}
