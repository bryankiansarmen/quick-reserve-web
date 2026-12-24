import type { SupabaseClient, PostgrestError } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import { narrowForDisplay, narrowOrThrow } from '@/lib/supabase/narrow'
import { BOOKING_MODES } from '@/lib/constants/listings'
import { LISTING_STATUSES, type BookingMode } from '@/features/listings/types'
import {
  BOOKING_STATUSES,
  CANCEL_REASONS,
  CAPTURE_METHODS,
  SELLER_EARNING_BOOKING_STATUSES,
  type CheckoutBooking,
  type BuyerBookingListItem,
  type BuyerBookingsList,
  type SellerBookingListItem,
  type SellerBookingsList,
  type SellerRequestState,
  type SellerEarnings,
  type SellerEarningsBooking,
} from './types'

export interface VerifiedSlot {
  id: string
  listing_id: string
  listing_price_cents: number
  listing_title: string
  seller_id: string
  start_time: string
  booking_mode: BookingMode
}

export async function verifySlotAvailability(
  supabase: SupabaseClient<Database>,
  listingId: string,
  slotId: string
): Promise<VerifiedSlot | null> {
  const { data, error } = await supabase
    .from('availability_slots')
    .select(`
      id,
      start_time,
      listing:listings!inner(
        id,
        title,
        price_cents,
        seller_id,
        status,
        booking_mode
      )
    `)
    .eq('id', slotId)
    .eq('listing_id', listingId)
    .eq('is_booked', false)
    .gt('start_time', new Date().toISOString())
    .single()

  if (error || !data) return null

  const listing = data.listing

  if (listing.status !== 'published') return null

  return {
    id: data.id,
    listing_id: listing.id,
    listing_price_cents: listing.price_cents,
    listing_title: listing.title,
    seller_id: listing.seller_id,
    start_time: data.start_time,
    // Stripe is called next, so an unknown mode must stop here and not
    // become an immediate charge.
    booking_mode: narrowOrThrow(BOOKING_MODES, listing.booking_mode, 'listings.booking_mode'),
  }
}

export async function createPendingBooking(
  supabase: SupabaseClient<Database>,
  booking: {
    listing_id: string
    buyer_id: string
    slot_id: string
    stripe_payment_intent_id: string
    amount_cents: number
    capture_method: 'automatic' | 'manual'
  }
): Promise<{ data: { id: string } | null; error: PostgrestError | null }> {
  const { data, error } = await supabase
    .from('bookings')
    .insert({
      listing_id: booking.listing_id,
      buyer_id: booking.buyer_id,
      slot_id: booking.slot_id,
      status: 'pending',
      stripe_payment_intent_id: booking.stripe_payment_intent_id,
      amount_cents: booking.amount_cents,
      capture_method: booking.capture_method,
    })
    .select('id')
    .single()

  return { data, error }
}

/**
 * Fetch the checkout details for a booking owned by the current user.
 *
 * RLS also lets a seller read bookings on their own listings, so the explicit
 * `buyer_id` filter is what keeps a seller (or anyone else) from loading a
 * buyer's checkout: such a booking resolves to null (clean 404 rather than a
 * leak of the payment details).
 *
 * The listing and slot resolve even when the listing is no longer published
 * (the "buyers read booked listings" and "buyers read booked slots" policies),
 * so the result carries the listing's status for the pages to act on.
 *
 * The result is denormalized into a flat CheckoutBooking shape for the
 * checkout page (order summary + payment intent binding).
 */
export async function getCheckoutBooking(
  supabase: SupabaseClient<Database>,
  bookingId: string,
  userId: string,
): Promise<CheckoutBooking | null> {
  const { data, error } = await supabase
    .from('bookings')
    .select(
      `
      id,
      status,
      stripe_payment_intent_id,
      amount_cents,
      created_at,
      confirmed_at,
      capture_method,
      authorized_at,
      respond_by,
      accepted_at,
      cancel_reason,
      slot:availability_slots(
        id,
        start_time,
        end_time
      ),
      listing:listings(
        id,
        title,
        images,
        booking_mode,
        status,
        time_zone,
        seller:profiles(
          full_name
        )
      )
    `,
    )
    .eq('id', bookingId)
    .eq('buyer_id', userId)
    .single()

  if (error || !data) return null

  const slot = data.slot
  const listing = data.listing
  const seller = listing?.seller

  if (!slot || !listing || !seller) return null

  return {
    booking: {
      id: data.id,
      status: narrowForDisplay(BOOKING_STATUSES, data.status, 'bookings.status'),
      stripe_payment_intent_id: data.stripe_payment_intent_id,
      amount_cents: data.amount_cents,
      created_at: data.created_at,
      confirmed_at: data.confirmed_at,
      capture_method: narrowForDisplay(CAPTURE_METHODS, data.capture_method, 'bookings.capture_method'),
      authorized_at: data.authorized_at,
      respond_by: data.respond_by,
      accepted_at: data.accepted_at,
      cancel_reason:
        data.cancel_reason === null
          ? null
          : narrowForDisplay(CANCEL_REASONS, data.cancel_reason, 'bookings.cancel_reason'),
    },
    listing: {
      id: listing.id,
      title: listing.title,
      time_zone: listing.time_zone,
      image: Array.isArray(listing.images) && listing.images.length > 0
        ? listing.images[0]
        : null,
      booking_mode: narrowForDisplay(BOOKING_MODES, listing.booking_mode, 'listings.booking_mode'),
      status: narrowForDisplay(LISTING_STATUSES, listing.status, 'listings.status'),
    },
    slot: {
      id: slot.id,
      start_time: slot.start_time,
      end_time: slot.end_time,
    },
    seller: {
      full_name: seller.full_name,
    },
  }
}

/**
 * Fetch every booking belonging to the authenticated buyer.
 *
 * RLS also lets a seller read bookings on their own listings, so a user who
 * is both buyer and seller would see both sides here. The explicit
 * `buyer_id` filter keeps this list to bookings the user made.
 *
 * Items are split into `upcoming` (slot start in the future and status not
 * `cancelled`/`completed`) and `past` (everything else) after a single
 * round-trip, avoiding two queries to the same table.
 *
 * A query failure resolves to empty lists (with a logged error) so the page
 * renders its empty state rather than crashing on a transient DB hiccup.
 */
export async function getBuyerBookings(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<BuyerBookingsList> {
  const { data, error } = await supabase
    .from('bookings')
    .select(
      `
      id,
      status,
      amount_cents,
      created_at,
      capture_method,
      authorized_at,
      respond_by,
      accepted_at,
      slot:availability_slots(
        start_time,
        end_time
      ),
      listing:listings(
        id,
        title,
        location,
        images,
        time_zone
      ),
      reviews(id)
    `,
    )
    .eq('buyer_id', userId)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[getBuyerBookings] Error fetching buyer bookings:', {
      code: error.code,
      message: error.message,
      ...(process.env.NODE_ENV === 'development' && { details: error.details }),
    })
    return { upcoming: [], past: [] }
  }

  const now = new Date()
  const upcoming: BuyerBookingListItem[] = []
  const past: BuyerBookingListItem[] = []

  for (const row of data || []) {
    const slot = row.slot
    const listing = row.listing
    if (!slot || !listing) continue

    const slotInFuture = new Date(slot.start_time) >= now
    const isActive = row.status !== 'cancelled' && row.status !== 'completed'

    const item: BuyerBookingListItem = {
      id: row.id,
      status: narrowForDisplay(BOOKING_STATUSES, row.status, 'bookings.status'),
      amount_cents: row.amount_cents,
      created_at: row.created_at,
      capture_method: narrowForDisplay(CAPTURE_METHODS, row.capture_method, 'bookings.capture_method'),
      authorized_at: row.authorized_at,
      respond_by: row.respond_by,
      accepted_at: row.accepted_at,
      // reviews.booking_id is UNIQUE, so the embed is a single object or null.
      has_review: row.reviews !== null,
      // Mirrors the cancellation business rule (pending/confirmed, slot not
      // started) so the card can decide to show the cancel control without
      // reading the clock during render.
      can_cancel: slotInFuture && isActive,
      listing: {
        id: listing.id,
        title: listing.title,
        location: listing.location,
        time_zone: listing.time_zone,
        image:
          Array.isArray(listing.images) && listing.images.length > 0
            ? listing.images[0]
            : null,
      },
      slot: {
        start_time: slot.start_time,
        end_time: slot.end_time,
      },
    }

    if (slotInFuture && isActive) {
      upcoming.push(item)
    } else {
      past.push(item)
    }
  }

  // Upcoming: soonest first; Past: most recently ended first.
  upcoming.sort(
    (a, b) => new Date(a.slot.start_time).getTime() - new Date(b.slot.start_time).getTime(),
  )
  past.sort(
    (a, b) => new Date(b.slot.start_time).getTime() - new Date(a.slot.start_time).getTime(),
  )

  return { upcoming, past }
}

/**
 * The state of a request-to-book booking, read from the booking alone (never
 * from the listing's current mode, which can change after booking).
 */
function sellerRequestState(row: {
  status: string
  capture_method: string
  authorized_at: string | null
  accepted_at: string | null
}): SellerRequestState | null {
  if (row.status !== 'pending' || row.capture_method !== 'manual') return null
  if (row.accepted_at) return 'confirming'
  if (row.authorized_at) return 'awaiting_host'
  return 'awaiting_payment'
}

/**
 * True when the host accepted a request that then expired without ever being
 * confirmed: its payment was not completed. Derived here so the cancel reason
 * itself never reaches the client.
 */
function isPaymentIncomplete(row: {
  status: string
  accepted_at: string | null
  confirmed_at: string | null
  cancel_reason: string | null
}): boolean {
  return (
    row.status === 'cancelled' &&
    row.cancel_reason === 'expired' &&
    row.accepted_at !== null &&
    row.confirmed_at === null
  )
}

/**
 * Fetch every booking across the authenticated seller's listings.
 *
 * RLS also lets a buyer read their own bookings, so a user who is both
 * buyer and seller would see both sides here. The inner-joined listing and
 * the explicit `listing.seller_id` filter keep this to bookings on the
 * user's own listings.
 *
 * Items are split into `pending` (requests awaiting the host's answer, or
 * being charged after acceptance) and `other` (every other booking, including
 * pending ones still waiting for the buyer's card) after a single round-trip,
 * mirroring the buyer list's single-query contract.
 *
 * A query failure resolves to empty lists (with a logged error) so the page
 * renders its empty state rather than crashing on a transient DB hiccup.
 */
export async function getSellerBookings(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<SellerBookingsList> {
  const { data, error } = await supabase
    .from('bookings')
    .select(
      `
      id,
      status,
      amount_cents,
      created_at,
      capture_method,
      authorized_at,
      respond_by,
      accepted_at,
      confirmed_at,
      cancel_reason,
      slot:availability_slots(
        start_time,
        end_time
      ),
      listing:listings!inner(
        id,
        title,
        location,
        images,
        time_zone
      ),
      buyer:profiles(
        full_name
      )
    `,
    )
    .eq('listing.seller_id', userId)
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[getSellerBookings] Error fetching seller bookings:', {
      code: error.code,
      message: error.message,
      ...(process.env.NODE_ENV === 'development' && { details: error.details }),
    })
    return { pending: [], other: [] }
  }

  const now = new Date()
  const pending: SellerBookingListItem[] = []
  const other: SellerBookingListItem[] = []

  for (const row of data || []) {
    const slot = row.slot
    const listing = row.listing
    const buyer = row.buyer
    if (!slot || !listing || !buyer) continue

    const item: SellerBookingListItem = {
      id: row.id,
      status: narrowForDisplay(BOOKING_STATUSES, row.status, 'bookings.status'),
      amount_cents: row.amount_cents,
      created_at: row.created_at,
      request_state: sellerRequestState(row),
      payment_incomplete: isPaymentIncomplete(row),
      respond_by: row.respond_by,
      can_retry_payment: new Date(slot.start_time) >= now,
      can_cancel: new Date(slot.start_time) >= now && row.status !== 'cancelled' && row.status !== 'completed',
      listing: {
        id: listing.id,
        title: listing.title,
        location: listing.location,
        time_zone: listing.time_zone,
        image:
          Array.isArray(listing.images) && listing.images.length > 0
            ? listing.images[0]
            : null,
      },
      slot: {
        start_time: slot.start_time,
        end_time: slot.end_time,
      },
      buyer: {
        full_name: buyer.full_name,
      },
    }

    // Only requests that need, or have had, the host's answer are "pending" here;
    // unpaid requests and unpaid instant bookings stay in `other`.
    if (item.request_state === 'awaiting_host' || item.request_state === 'confirming') {
      pending.push(item)
    } else {
      other.push(item)
    }
  }

  // Pending: oldest first (longest-waiting request needs attention first);
  // Other: most recently created first.
  pending.sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  )
  other.sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  )

  return { pending, other }
}

/**
 * Fetch the earnings summary and history for the authenticated seller.
 *
 * Only `confirmed` and `completed` bookings count toward earnings (a
 * `pending` booking hasn't been paid, and a `cancelled` one never will be).
 * RLS also lets a buyer read their own bookings, so a user who is both
 * buyer and seller would otherwise have purchases counted as earnings. The
 * inner-joined listing and the explicit `listing.seller_id` filter keep this
 * to bookings on the user's own listings.
 *
 * The `total_cents` sum is computed over exactly the same rows shown in the
 * returned list, so the headline number and the history always agree.
 *
 * A query failure resolves to zero earnings (with a logged error) so the
 * page renders its empty state rather than crashing on a transient DB hiccup.
 */
export async function getSellerEarnings(
  supabase: SupabaseClient<Database>,
  userId: string,
): Promise<SellerEarnings> {
  const { data, error } = await supabase
    .from('bookings')
    .select(
      `
      id,
      status,
      amount_cents,
      created_at,
      slot:availability_slots(
        start_time,
        end_time
      ),
      listing:listings!inner(
        id,
        title,
        location,
        images,
        time_zone
      ),
      buyer:profiles(
        full_name
      )
    `,
    )
    .eq('listing.seller_id', userId)
    .in('status', ['confirmed', 'completed'])
    .order('created_at', { ascending: false })

  if (error) {
    console.error('[getSellerEarnings] Error fetching seller earnings:', {
      code: error.code,
      message: error.message,
      ...(process.env.NODE_ENV === 'development' && { details: error.details }),
    })
    return { total_cents: 0, bookings: [] }
  }

  const bookings: SellerEarningsBooking[] = []
  let total_cents = 0

  for (const row of data || []) {
    const slot = row.slot
    const listing = row.listing
    const buyer = row.buyer
    if (!slot || !listing || !buyer) continue

    total_cents += row.amount_cents

    bookings.push({
      id: row.id,
      status: narrowForDisplay(SELLER_EARNING_BOOKING_STATUSES, row.status, 'bookings.status'),
      amount_cents: row.amount_cents,
      created_at: row.created_at,
      listing: {
        id: listing.id,
        title: listing.title,
        location: listing.location,
        time_zone: listing.time_zone,
        image:
          Array.isArray(listing.images) && listing.images.length > 0
            ? listing.images[0]
            : null,
      },
      slot: {
        start_time: slot.start_time,
        end_time: slot.end_time,
      },
      buyer: {
        full_name: buyer.full_name,
      },
    })
  }

  return { total_cents, bookings }
}
