import { after, NextRequest, NextResponse } from 'next/server'
import { apiError, logApiError, parseBody } from '@/lib/api/responses'
import { createClient } from '@/lib/supabase/server'
import type { Json } from '@/lib/supabase/database.types'
import { cancelStripePaymentIntent } from '@/lib/stripe/cancel-payment-intent'
import { capturePaymentIntent } from '@/lib/stripe/capture-payment-intent'
import { updateBookingSchema } from '@/features/bookings/validation'
import { notifyBookingCancelled } from '@/features/bookings/notifications'
import type {
  UpdateBookingAction,
  UpdateBookingErrorCode,
} from '@/features/bookings/types'

/**
 * PATCH /api/bookings/[id]
 *
 * Every action calls a database function that checks the caller and the
 * booking's state and saves the change in one transaction. Stripe is called
 * only after that.
 *
 * `accept` (the listing's seller, on a request with a card hold) charges the
 * card. The booking stays `pending` until the webhook service sees the payment
 * and confirms it. Accepting again while it is pending retries the charge,
 * until the slot starts.
 *
 * `decline` (same caller and state) cancels the booking and releases the hold.
 *
 * The `cancel` action lets the booking's buyer OR the listing's
 * seller cancel a `pending` or `confirmed` booking before the slot starts. It
 * delegates the guarded, atomic state change to the `cancel_booking()` DB
 * function (status -> 'cancelled' + slot released in one transaction), then
 * runs best-effort downstream work after the reply, which must never fail the request: cancels
 * the Stripe Payment Intent for `pending` bookings, defers refunds for
 * `confirmed` ones (beyond MVP), and notifies the webhook service to email
 * both parties. The optional `expected_status` is the status the caller saw:
 * a booking seen as `pending` that is now `confirmed` is not cancelled (409).
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return apiError('UNAUTHENTICATED', 'You must be signed in to update a booking.', 401)
    }

    const parsed = await parseBody(request, updateBookingSchema)
    if ('response' in parsed) return parsed.response

    const update = parsed.data

    const { id } = await params

    switch (update.action) {
      case 'accept':
        return await handleAcceptance(supabase, id)
      case 'decline':
        return await handleDecline(supabase, id)
      case 'cancel':
        return await handleCancellation(supabase, id, update.expected_status)
    }
  } catch (error) {
    logApiError('booking_update_unexpected', {
      error: error instanceof Error ? error.message : 'Unknown error',
    })

    return apiError(
      'INTERNAL_ERROR',
      'An error occurred while updating the booking. Please try again.',
      500,
    )
  }
}

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

interface SellerDecisionResult {
  stripe_payment_intent_id: string | null
}

interface CancelBookingResult {
  previous_status: 'pending' | 'confirmed'
  stripe_payment_intent_id: string | null
  cancelled_by: 'buyer' | 'seller'
}

type JsonObject = { [key: string]: Json | undefined }

function isJsonObject(value: Json): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * The booking functions return jsonb, which the generated types call Json.
 * These read the fields the route uses and return null for any other shape,
 * which the callers treat as a failed call.
 */
function parseSellerDecision(data: Json): SellerDecisionResult | null {
  if (!isJsonObject(data)) return null
  const paymentIntentId = data.stripe_payment_intent_id
  return {
    stripe_payment_intent_id: typeof paymentIntentId === 'string' ? paymentIntentId : null,
  }
}

function parseCancelResult(data: Json): CancelBookingResult | null {
  if (!isJsonObject(data)) return null
  const { previous_status, stripe_payment_intent_id, cancelled_by } = data
  if (previous_status !== 'pending' && previous_status !== 'confirmed') return null
  if (cancelled_by !== 'buyer' && cancelled_by !== 'seller') return null
  return {
    previous_status,
    stripe_payment_intent_id:
      typeof stripe_payment_intent_id === 'string' ? stripe_payment_intent_id : null,
    cancelled_by,
  }
}

const HOLD_EXPIRED_MESSAGE =
  "The card hold for this request has expired, so the booking can't be accepted."

/**
 * SQLSTATEs the caller can act on: the booking functions' own BKC codes, and
 * 22P02, which Postgres raises when the booking id is not a UUID.
 */
const DB_ERRORS: Record<string, { code: UpdateBookingErrorCode; status: number }> = {
  BKC01: { code: 'UNAUTHENTICATED', status: 401 },
  BKC02: { code: 'NOT_FOUND', status: 404 },
  '22P02': { code: 'NOT_FOUND', status: 404 },
  BKC03: { code: 'FORBIDDEN', status: 403 },
  BKC04: { code: 'INVALID_ACTION', status: 400 },
  BKC05: { code: 'INVALID_ACTION', status: 400 },
  BKC06: { code: 'HOLD_EXPIRED', status: 409 },
  BKC07: { code: 'STATUS_CHANGED', status: 409 },
}

/** What to tell the caller for each SQLSTATE; `default` covers any other error. */
const DB_ERROR_MESSAGES: Record<
  UpdateBookingAction,
  Record<string, string> & { default: string }
> = {
  accept: {
    BKC01: 'You must be signed in to accept a booking.',
    BKC02: 'Booking not found.',
    '22P02': 'Booking not found.',
    BKC03: 'Only the seller of this listing can accept or decline bookings.',
    BKC04: "This request can't be accepted. It may already be confirmed or cancelled.",
    BKC05: 'This slot has already started, so the request can no longer be accepted.',
    BKC06: HOLD_EXPIRED_MESSAGE,
    default: 'An error occurred while accepting the booking. Please try again.',
  },
  decline: {
    BKC01: 'You must be signed in to decline a booking.',
    BKC02: 'Booking not found.',
    '22P02': 'Booking not found.',
    BKC03: 'Only the seller of this listing can accept or decline bookings.',
    BKC04: "This request can't be declined. It may already be accepted or cancelled.",
    default: 'An error occurred while declining the booking. Please try again.',
  },
  cancel: {
    BKC01: 'You must be signed in to cancel a booking.',
    BKC02: 'Booking not found.',
    '22P02': 'Booking not found.',
    BKC03: 'Only the buyer or the listing owner can cancel this booking.',
    BKC04: 'This booking can no longer be cancelled.',
    BKC05: 'This booking can no longer be cancelled because the slot has already started.',
    BKC07:
      'This booking was just confirmed and the card was charged. If you still want to cancel, cancel it again. There is no automatic refund.',
    default: 'An error occurred while cancelling the booking. Please try again.',
  },
}

/**
 * Runs best-effort work after the reply is sent, all tasks together. A task
 * that throws or rejects is logged and never stops the others. The tasks use
 * no cookies and no Supabase client, only ids saved by the database function.
 */
function afterReply(
  event: string,
  bookingId: string,
  tasks: Record<string, () => Promise<unknown>>,
): void {
  after(async () => {
    const names = Object.keys(tasks)
    const results = await Promise.allSettled(names.map(async (name) => tasks[name]()))

    results.forEach((result, index) => {
      if (result.status === 'rejected') {
        logApiError(event, {
          bookingId,
          task: names[index],
          error: result.reason instanceof Error ? result.reason.message : 'Unknown error',
        })
      }
    })
  })
}

/** Logs a failed booking function call and maps its error to a response. */
function dbErrorResponse(
  action: UpdateBookingAction,
  bookingId: string,
  error: { code: string; message: string } | null,
): NextResponse {
  logApiError('booking_update_failed', {
    bookingId,
    action,
    code: error?.code,
    message: error?.message,
  })

  const messages = DB_ERROR_MESSAGES[action]
  const known = error ? DB_ERRORS[error.code] : undefined
  const message = error ? messages[error.code] : undefined

  if (!known || !message) {
    return apiError('INTERNAL_ERROR', messages.default, 500)
  }
  return apiError(known.code, message, known.status)
}

/**
 * Accept a request, then charge the held card. A failed charge leaves the
 * request accepted but unpaid, so the host can try again. That is also safe
 * when the result is unknown, because a hold can only be captured once.
 */
async function handleAcceptance(
  supabase: SupabaseServerClient,
  id: string,
): Promise<NextResponse> {
  const { data, error } = await supabase.rpc('accept_booking', { p_booking_id: id })
  const decision = error || !data ? null : parseSellerDecision(data)

  if (!decision) {
    return dbErrorResponse('accept', id, error)
  }

  const paymentIntentId = decision.stripe_payment_intent_id

  if (!paymentIntentId) {
    logApiError('booking_accept_missing_payment_intent', { bookingId: id })
  }

  const payment = paymentIntentId ? await capturePaymentIntent(paymentIntentId) : 'failed'

  switch (payment) {
    case 'captured':
      return NextResponse.json({ data: { id, status: 'pending', payment } }, { status: 200 })
    case 'hold_expired':
      return apiError('HOLD_EXPIRED', HOLD_EXPIRED_MESSAGE, 409)
    case 'failed':
      return apiError(
        'PAYMENT_FAILED',
        "We couldn't charge the buyer's card. The booking isn't confirmed yet. Please try again.",
        502,
      )
    case 'unknown':
      return apiError(
        'PAYMENT_FAILED',
        "We couldn't confirm the charge yet. Please check again in a moment.",
        502,
      )
  }
}

/** Decline a request, then release the card hold (best-effort). */
async function handleDecline(
  supabase: SupabaseServerClient,
  id: string,
): Promise<NextResponse> {
  const { data, error } = await supabase.rpc('decline_booking', { p_booking_id: id })
  const decision = error || !data ? null : parseSellerDecision(data)

  if (!decision) {
    return dbErrorResponse('decline', id, error)
  }

  const paymentIntentId = decision.stripe_payment_intent_id
  afterReply('booking_decline_release_failed', id, {
    stripe_cancel: () => cancelStripePaymentIntent(id, paymentIntentId),
  })

  return NextResponse.json({ data: { id, status: 'cancelled' } }, { status: 200 })
}

/**
 * Cancel a booking by delegating the guarded, atomic transition to the
 * `cancel_booking()` SECURITY DEFINER function. The function enforces
 * authorization (buyer or listing seller) and the business rules (pending/
 * confirmed only, slot not started) inside a single transaction that also
 * releases the slot — RLS alone cannot express this atomically for a Buyer,
 * who has no UPDATE grant on availability_slots. It also compares the booking
 * with `expectedStatus`, so a payment that just landed is not cancelled unseen.
 */
async function handleCancellation(
  supabase: SupabaseServerClient,
  id: string,
  expectedStatus: 'pending' | 'confirmed' | undefined,
): Promise<NextResponse> {
  const { data, error } = await supabase.rpc('cancel_booking', {
    p_booking_id: id,
    // Left out when absent: the function's default is null.
    p_expected_status: expectedStatus,
  })
  const result = error || !data ? null : parseCancelResult(data)

  if (!result) {
    // The booking is already cancelled when the result is unreadable; log it
    // apart from a database error.
    if (!error && data) logApiError('booking_cancel_result_unreadable', { bookingId: id })
    return dbErrorResponse('cancel', id, error)
  }

  const tasks: Record<string, () => Promise<unknown>> = {
    // Best-effort: the webhook service emails both parties.
    notify: () => notifyBookingCancelled(id, result.cancelled_by),
  }

  if (result.previous_status === 'pending') {
    tasks.stripe_cancel = () => cancelStripePaymentIntent(id, result.stripe_payment_intent_id)
  } else {
    // No refunds at MVP: a captured payment for a
    // `confirmed` booking is left as-is and the slot is released.
    console.warn(
      '[PATCH /api/bookings/[id]] Confirmed booking cancelled — automatic refunds are deferred beyond the MVP.',
      { bookingId: id },
    )
  }

  // Runs after the reply: the booking is already cancelled, so neither a slow
  // Stripe call nor a slow email service may hold up the response.
  afterReply('booking_cancel_side_effect_failed', id, tasks)

  return NextResponse.json({ data: { id, status: 'cancelled' } }, { status: 200 })
}
