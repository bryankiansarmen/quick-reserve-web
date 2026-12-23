import { NextRequest, NextResponse } from 'next/server'
import { apiError, logApiError, parseBody } from '@/lib/api/responses'
import { createClient } from '@/lib/supabase/server'
import { createReviewSchema } from '@/features/reviews/validation'
import type { CreateReviewResponse } from '@/features/reviews/types'

/**
 * POST /api/reviews
 *
 * Create a review for a completed booking.
 * A review can only be created for a booking with `status='completed'`, at most
 * one review per booking.
 *
 * Authorization is defense-in-depth: the booking is fetched with the
 * session-scoped client, so RLS ("buyers read own bookings") means a booking
 * belonging to another user resolves to 404 (no existence leak). The RLS
 * INSERT policy ("buyers review own completed bookings") independently
 * enforces reviewer=buyer-of-completed-booking on the write, and the unique
 * constraint on `reviews.booking_id` guarantees exactly-once.
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return apiError('UNAUTHENTICATED', 'You must be signed in to leave a review.', 401)
    }

    const parsed = await parseBody(request, createReviewSchema)
    if ('response' in parsed) return parsed.response

    const { booking_id, rating, comment } = parsed.data

    const { data: booking, error: bookingError } = await supabase
      .from('bookings')
      .select('id, status, buyer_id')
      .eq('id', booking_id)
      .single()

    if (bookingError || !booking) {
      return apiError('NOT_FOUND', 'Booking not found.', 404)
    }

    if (booking.status !== 'completed') {
      return apiError('BOOKING_NOT_COMPLETED', 'You can only review a booking after it has been completed.', 403)
    }

    const { data: review, error: insertError } = await supabase
      .from('reviews')
      .insert({
        booking_id,
        reviewer_id: user.id,
        rating,
        comment: comment?.trim() || null,
      })
      .select()
      .single()

    if (insertError || !review) {
      // Unique constraint on reviews.booking_id → a review already exists.
      if (insertError?.code === '23505') {
        return apiError('REVIEW_ALREADY_EXISTS', 'You have already reviewed this booking.', 409)
      }

      // RLS "buyers review own completed bookings" denied the write. The
      // pre-fetch gate normally catches this, but surface it as 403 rather
      // than a misleading 500 for any race (e.g. booking status changed).
      if (insertError?.code === '42501') {
        return apiError('FORBIDDEN', 'You are not allowed to review this booking.', 403)
      }

      logApiError('review_insert_failed', {
        bookingId: booking_id,
        error: insertError?.message,
        code: insertError?.code,
      })

      return apiError('INTERNAL_ERROR', 'An error occurred while submitting your review. Please try again.', 500)
    }

    const response: CreateReviewResponse = { data: review }
    return NextResponse.json(response, { status: 201 })
  } catch (error) {
    logApiError('review_create_unexpected', {
      error: error instanceof Error ? error.message : 'Unknown error',
    })

    return apiError('INTERNAL_ERROR', 'An error occurred while submitting your review. Please try again.', 500)
  }
}
