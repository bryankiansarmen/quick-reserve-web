export const LISTING_CATEGORIES = [
  'photography-studio',
  'event-venue',
  'meeting-room',
  'activity-space',
] as const

export type ListingCategory = (typeof LISTING_CATEGORIES)[number]

export const BOOKING_MODES = ['instant', 'request'] as const

export const MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024 // 5MB
export const ALLOWED_IMAGE_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
] as const
