import Stripe from 'stripe'
import { getStripe } from '@/lib/stripe/server'

export type CaptureResult = 'captured' | 'hold_expired' | 'failed'

/** Stripe error codes for a card hold that ran out before it was captured. */
const HOLD_EXPIRED_CODES = ['charge_expired_for_capture', 'capture_charge_authorization_expired']

/**
 * Charge a card hold. Never throws. A hold that was already captured counts as
 * captured, so it is safe to call again after a lost response. No idempotency
 * key is set, because Stripe would replay a stored failure on a later retry.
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
    return code === 'payment_intent_unexpected_state'
      ? resultFromCurrentStatus(stripe, paymentIntentId)
      : 'failed'
  }
}

/** Explains a refused capture: the intent may already be charged or cancelled. */
async function resultFromCurrentStatus(
  stripe: Stripe,
  paymentIntentId: string,
): Promise<CaptureResult> {
  try {
    const { status } = await stripe.paymentIntents.retrieve(paymentIntentId)
    if (status === 'succeeded') return 'captured'
    if (status === 'canceled') return 'hold_expired'

    console.error('[capturePaymentIntent] Payment Intent cannot be captured:', {
      paymentIntentId,
      status,
    })
  } catch (error) {
    console.error('[capturePaymentIntent] Failed to retrieve Payment Intent:', {
      paymentIntentId,
      code: stripeErrorCode(error),
    })
  }
  return 'failed'
}

function stripeErrorCode(error: unknown): string {
  return (error instanceof Stripe.errors.StripeError && error.code) || 'unknown'
}
