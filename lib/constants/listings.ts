export const LISTING_CATEGORIES = [
  'photography-studio',
  'event-venue',
  'meeting-room',
  'activity-space',
] as const

export type ListingCategory = (typeof LISTING_CATEGORIES)[number]

export const BOOKING_MODES = ['instant', 'request'] as const

export const LISTING_SORTS = ['price_asc', 'price_desc', 'rating_desc', 'newest'] as const

export type ListingSort = (typeof LISTING_SORTS)[number]

/** What a search uses for anything the URL or the caller leaves out. */
export const SEARCH_DEFAULTS = {
  sort: 'newest',
  page: 1,
  pageSize: 20,
} as const satisfies { sort: ListingSort; page: number; pageSize: number }

/** How far ahead buyers can see a listing's slots, and search for them by date. */
export const BOOKING_WINDOW_DAYS = 30

/** Cache tag for the homepage's listing data; expired after a listing is written. */
export const HOMEPAGE_LISTINGS_TAG = 'homepage-listings'

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024 // 5MB
export const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
] as const
