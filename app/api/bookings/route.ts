import { NextRequest, NextResponse } from 'next/server'
import { apiError, logApiError, parseBody } from '@/lib/api/responses'
import { createClient } from '@/lib/supabase/server'
import { getStripe } from '@/lib/stripe/server'
import { cancelStripePaymentIntent } from '@/lib/stripe/cancel-payment-intent'
import { createBookingSchema } from '@/features/bookings/validation'
import {
  verifySlotAvailability,
  createPendingBooking,
} from '@/features/bookings/queries'
import type { CreateBookingResponse } from '@/features/bookings/types'

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return apiError('UNAUTHENTICATED', 'You must be signed in to create a booking.', 401)
    }

    const stripe = getStripe()
    if (!stripe) {
      return apiError('INTERNAL_ERROR', 'Payments are not configured. Please try again later.', 500)
    }

    const parsed = await parseBody(request, createBookingSchema)
    if ('response' in parsed) return parsed.response

    const { listing_id, slot_id } = parsed.data

    const slot = await verifySlotAvailability(supabase, listing_id, slot_id)

    if (!slot) {
      return apiError('SLOT_UNAVAILABLE', 'This slot is no longer available. It may have been booked or the listing is no longer published.', 409)
    }

    // One value for Stripe and the insert, from the verified slot, never the
    // request body. A request listing holds the card until the host accepts.
    const capture_method = slot.booking_mode === 'request' ? 'manual' : 'automatic'

    const paymentIntent = await stripe.paymentIntents.create({
      amount: slot.listing_price_cents,
      currency: 'usd',
      metadata: {
        listing_id,
        slot_id,
        buyer_id: user.id,
        seller_id: slot.seller_id,
        listing_title: slot.listing_title,
        slot_start_time: slot.start_time,
        amount_cents: String(slot.listing_price_cents),
      },
      // Cards (with Apple Pay and Google Pay) settle at once. Slower methods
      // would outlast the 30-minute hold on an unpaid booking.
      payment_method_types: ['card'],
      capture_method,
    })

    const { data: booking, error: bookingError } = await createPendingBooking(
      supabase,
      {
        listing_id,
        buyer_id: user.id,
        slot_id,
        stripe_payment_intent_id: paymentIntent.id,
        amount_cents: slot.listing_price_cents,
        capture_method,
      },
    )

    if (bookingError) {
      await cancelStripePaymentIntent(null, paymentIntent.id)

      // 23505: slot already booked, possibly by this buyer's own unfinished
      // checkout. 42501: the insert policy rejected a changed price, an
      // unpublished listing, or a slot taken or started since lookup.
      if (bookingError.code === '23505' || bookingError.code === '42501') {
        return apiError('SLOT_UNAVAILABLE', 'This slot is no longer available. If you already started booking it, finish paying from My Bookings.', 409)
      }

      logApiError('booking_insert_failed', {
        error: bookingError.message,
        code: bookingError.code,
      })

      return apiError('INTERNAL_ERROR', 'An error occurred while creating your booking. Please try again.', 500)
    }

    if (!booking) {
      logApiError('booking_insert_empty', {})
      return apiError('INTERNAL_ERROR', 'An error occurred while creating your booking. Please try again.', 500)
    }

    const response: CreateBookingResponse = {
      booking_id: booking.id,
      client_secret: paymentIntent.client_secret!,
    }

    return NextResponse.json(response, { status: 201 })
  } catch (error) {
    logApiError('booking_create_unexpected', {
      error: error instanceof Error ? error.message : 'Unknown error',
    })

    return apiError('INTERNAL_ERROR', 'An error occurred while creating your booking. Please try again.', 500)
  }
}
