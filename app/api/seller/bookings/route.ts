import { NextResponse } from 'next/server'
import { apiError, logApiError } from '@/lib/api/responses'
import { createClient } from '@/lib/supabase/server'
import { getSellerBookings } from '@/features/bookings/queries'
import type { SellerBookingsList } from '@/features/bookings/types'

/**
 * GET /api/seller/bookings
 *
 * Returns the authenticated seller's incoming bookings across all their
 * listings, split into `pending` (actionable) and `other` (history).
 *
 * The `bookings` RLS policy "sellers read bookings on own listings" scopes
 * the query — a non-seller or a seller with no matching listings gets empty
 * lists, never another seller's data.
 */
export async function GET() {
  try {
    const supabase = await createClient()

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser()

    if (authError || !user) {
      return apiError('UNAUTHENTICATED', 'You must be signed in to view seller bookings.', 401)
    }

    const { data: profile } = await supabase
      .from('profiles')
      .select('roles')
      .eq('id', user.id)
      .single()

    if (!profile?.roles?.includes('seller')) {
      return apiError('FORBIDDEN', 'Your account is not a seller.', 403)
    }

    const bookings: SellerBookingsList = await getSellerBookings(supabase, user.id)

    return NextResponse.json({ data: bookings }, { status: 200 })
  } catch (error) {
    logApiError('seller_bookings_unexpected', {
      error: error instanceof Error ? error.message : 'Unknown error',
    })

    return apiError('INTERNAL_ERROR', 'An error occurred while fetching seller bookings.', 500)
  }
}
