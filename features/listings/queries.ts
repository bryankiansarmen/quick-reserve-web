import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { Tables } from '@/lib/supabase/database.types'
import { narrowForDisplay } from '@/lib/supabase/narrow'
import { BOOKING_MODES, SEARCH_DEFAULTS } from '@/lib/constants/listings'
import { bookingWindowEnd } from '@/lib/utils/time'
import {
  LISTING_STATUSES,
  type ListingSearchParams,
  type ListingSearchResult,
  type PaginatedListingsResponse,
  type ListingDetail,
} from './types'

export const SEARCH_COLUMNS =
  'id, title, price_cents, location, images, created_at, avg_rating, review_count, booking_mode'

/** The columns SEARCH_COLUMNS selects, typed from the generated view row. */
type SearchRow = Pick<
  Tables<'published_listings_with_rating'>,
  | 'id'
  | 'title'
  | 'price_cents'
  | 'location'
  | 'images'
  | 'avg_rating'
  | 'review_count'
  | 'booking_mode'
>

/** Map a row of published_listings_with_rating to the shape the UI renders. */
export function toListingSearchResult(row: SearchRow): ListingSearchResult {
  return {
    id: row.id,
    title: row.title,
    price_cents: row.price_cents,
    location: row.location,
    images: row.images || [],
    avg_rating: Number(row.avg_rating ?? 0),
    review_count: Number(row.review_count ?? 0),
    // The column is NOT NULL; a row without it keeps the old fallback.
    booking_mode:
      row.booking_mode == null
        ? undefined
        : narrowForDisplay(BOOKING_MODES, row.booking_mode, 'listings.booking_mode'),
  }
}

/**
 * Search published listings with filters, sorting, and pagination.
 *
 * Features:
 * - Filters by category, location (ILIKE), price range, and availability date
 * - Supports multiple sort orders: price_asc, price_desc, rating_desc, newest
 * - Implements offset-based pagination
 * - Reads avg_rating/review_count from the published_listings_with_rating view
 *   (the view only includes published listings, so the status filter below is
 *   defensive rather than load-bearing)
 */
export async function searchListings(
  params: ListingSearchParams,
): Promise<PaginatedListingsResponse> {
  const supabase = await createClient()

  const {
    category,
    location,
    minPrice,
    maxPrice,
    date,
    page = SEARCH_DEFAULTS.page,
    pageSize = SEARCH_DEFAULTS.pageSize,
    sort = SEARCH_DEFAULTS.sort,
  } = params

  // Base query: published listings only, with exact count. With a date, an
  // inner embed keeps only listings with a free slot on that date at the venue
  // which the listing page shows too: not started yet, and inside the booking
  // window. PostgREST applies it as a join in SQL and returns each listing once,
  // so no slot rows travel to the app. (The foreign key is named because bookings
  // also links the two tables.)
  const columns = date
    ? `${SEARCH_COLUMNS}, availability_slots!availability_slots_listing_id_fkey!inner(id)`
    : SEARCH_COLUMNS
  let query = supabase
    .from('published_listings_with_rating')
    // The select string is built at runtime, so postgrest-js cannot infer the
    // row type: SearchRow is stated once here. The date embed adds a field the
    // mapper ignores.
    .select<string, SearchRow>(columns, { count: 'exact' })
    .eq('status', 'published')

  if (date) {
    const now = new Date()
    query = query
      .eq('availability_slots.is_booked', false)
      .eq('availability_slots.local_date', date)
      .gt('availability_slots.start_time', now.toISOString())
      .lte('availability_slots.start_time', bookingWindowEnd(now).toISOString())
  }

  // Apply category filter
  if (category) {
    query = query.eq('category', category)
  }

  // Apply location filter (case-insensitive partial match)
  if (location) {
    // Escape special LIKE wildcards to prevent pattern injection
    // Escape backslashes first, then escape % and _ wildcards
    const escapedLocation = location
      .replace(/\\/g, '\\\\')  // Escape backslashes first
      .replace(/[%_]/g, '\\$&') // Then escape wildcards
    query = query.ilike('location', `%${escapedLocation}%`)
  }

  // Apply price filters
  if (minPrice !== undefined) {
    query = query.gte('price_cents', minPrice)
  }

  if (maxPrice !== undefined) {
    query = query.lte('price_cents', maxPrice)
  }

  // Apply sorting
  switch (sort) {
    case 'price_asc':
      query = query.order('price_cents', { ascending: true }).order('id')
      break
    case 'price_desc':
      query = query.order('price_cents', { ascending: false }).order('id')
      break
    case 'rating_desc':
      query = query.order('avg_rating', { ascending: false }).order('id')
      break
    case 'newest':
    default:
      query = query.order('created_at', { ascending: false }).order('id')
      break
  }

  // Apply pagination
  const offset = (page - 1) * pageSize
  query = query.range(offset, offset + pageSize - 1)

  // Execute query
  const { data, error, count } = await query

  // A page past the last one is an empty page, not a failed search.
  if (error?.code === 'PGRST103') {
    return { data: [], pagination: { page, pageSize, total: count ?? 0 } }
  }

  if (error) {
    console.error('[searchListings] Supabase query error:', {
      code: error.code,
      message: error.message,
      // Only expose details in development to avoid leaking schema info
      ...(process.env.NODE_ENV === 'development' && { details: error.details }),
    })
    throw new Error('Failed to search listings')
  }

  return {
    data: (data ?? []).map(toListingSearchResult),
    pagination: {
      page,
      pageSize,
      total: count || 0,
    },
  }
}

/**
 * Fetch listing detail with seller info and future availability slots.
 *
 * Access control:
 * - Published listings: visible to anyone
 * - Draft/archived listings: visible only to the owner (enforced here, not by
 *   RLS alone)
 *
 * Returns null if:
 * - Listing not found
 * - Non-owner tries to view unpublished listing
 *
 * Slots are future-only and inside the booking window (BOOKING_WINDOW_DAYS).
 *
 * Wrapped in React cache(), which keys on argument identity: callers in the
 * same request (metadata and page) must pass the same `userId` to share one
 * read. The cache lives for one server render and is never shared between
 * requests or users.
 */
export const getListingDetail = cache(async function getListingDetail(
  listingId: string,
  userId?: string,
): Promise<ListingDetail | null> {
  const supabase = await createClient()

  // Fetch listing with seller profile - use ! to flatten the joined table
  const { data: listing, error: listingError } = await supabase
    .from('listings')
    .select(
      `
      id, title, description, category, price_cents, location, lat, lng,
      images, booking_mode, status, created_at, time_zone,
      seller_id,
      profiles!seller_id(id, full_name, avatar_url, bio)
    `,
    )
    .eq('id', listingId)
    .single()

  if (listingError || !listing) {
    // Not found (PGRST116) is expected: the listing doesn't exist or isn't readable
    // by this user. Whether a visible listing may be shown is decided below.
    // Only log actual errors (unexpected codes)
    if (listingError && listingError.code !== 'PGRST116') {
      console.error('[getListingDetail] Unexpected error fetching listing:', {
        code: listingError.code,
        message: listingError.message,
      })
    } else if (process.env.NODE_ENV === 'development' && listingError?.code === 'PGRST116') {
      // Debug logging only in development for access denials
      console.debug('[getListingDetail] Listing not found or access denied:', listingId)
    }
    return null
  }

  // The seller profile: listings.seller_id is a to-one relationship.
  const sellerData = listing.profiles

  if (!sellerData || !sellerData.id) {
    console.error('[getListingDetail] Invalid seller data structure for listing:', listingId, { sellerData })
    return null
  }

  // Access control: non-owners cannot view unpublished listings. This check is
  // required: RLS also lets a buyer read the unpublished listing of their own
  // booking, which must not be shown as a public page.
  if (listing.status !== 'published' && sellerData.id !== userId) {
    return null
  }

  // Fetch future availability slots inside the booking window
  const now = new Date()

  // Slots and the rating aggregate are independent: fetch them together.
  // The rating comes from the published_listings_with_rating view, which only
  // holds published listings, so draft/archived owner previews keep 0 ratings
  // and skip that query.
  const slotsQuery = supabase
    .from('availability_slots')
    .select('id, listing_id, start_time, end_time, is_booked, created_at, updated_at')
    .eq('listing_id', listingId)
    .gte('start_time', now.toISOString()) // future only
    .lte('start_time', bookingWindowEnd(now).toISOString())
    .order('start_time', { ascending: true })
  const ratingQuery =
    listing.status === 'published'
      ? supabase
          .from('published_listings_with_rating')
          .select('avg_rating, review_count')
          .eq('id', listingId)
          .single()
      : Promise.resolve(null)

  const [{ data: slots, error: slotsError }, ratingResult] = await Promise.all([
    slotsQuery,
    ratingQuery,
  ])

  if (slotsError) {
    // Log only unexpected errors, not benign failures
    if (slotsError.code && !['PGRST116', 'PGRST119'].includes(slotsError.code)) {
      console.error('[getListingDetail] Error fetching slots:', {
        code: slotsError.code,
        message: slotsError.message,
      })
    } else if (process.env.NODE_ENV === 'development') {
      console.debug('[getListingDetail] Slots query returned:', { code: slotsError.code })
    }
    // Return listing without slots on error (graceful degradation)
  }

  let listingAvgRating = 0
  let listingReviewCount = 0
  if (ratingResult && !ratingResult.error && ratingResult.data) {
    listingAvgRating = Number(ratingResult.data.avg_rating ?? 0)
    listingReviewCount = Number(ratingResult.data.review_count ?? 0)
  }

  return {
    id: listing.id,
    title: listing.title,
    description: listing.description,
    category: listing.category,
    price_cents: listing.price_cents,
    location: listing.location,
    time_zone: listing.time_zone,
    lat: listing.lat,
    lng: listing.lng,
    images: listing.images || [],
    booking_mode: narrowForDisplay(BOOKING_MODES, listing.booking_mode, 'listings.booking_mode'),
    status: narrowForDisplay(LISTING_STATUSES, listing.status, 'listings.status'),
    created_at: listing.created_at,
    seller: {
      id: sellerData.id,
      full_name: sellerData.full_name,
      avatar_url: sellerData.avatar_url,
      bio: sellerData.bio,
      avg_rating: 0,
      review_count: 0,
    },
    available_slots: slots || [],
    avg_rating: listingAvgRating,
    review_count: listingReviewCount,
  }
})

/**
 * Fetch similar published listings by category (for "You may also like" section).
 *
 * Excludes the current listing ID, orders by newest, limits to specified count.
 */
export async function getSimilarListings(
  category: string,
  excludeId: string,
  limit = 4,
): Promise<ListingSearchResult[]> {
  const supabase = await createClient()

  const { data, error } = await supabase
    .from('published_listings_with_rating')
    .select(SEARCH_COLUMNS)
    .eq('status', 'published')
    .eq('category', category)
    .neq('id', excludeId)
    .order('created_at', { ascending: false })
    .limit(limit)

  if (error) {
    console.error('[getSimilarListings] Error fetching similar listings:', {
      code: error.code,
      message: error.message,
    })
    return []
  }

  return (data || []).map(toListingSearchResult)
}
