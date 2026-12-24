import { z } from 'zod'
import {
  LISTING_CATEGORIES,
  BOOKING_MODES,
  LISTING_SORTS,
  SEARCH_DEFAULTS,
} from '@/lib/constants/listings'
import { isRealCalendarDate, isPastDayEverywhere } from '@/lib/utils/time'
import { isSupportedTimeZone } from '@/lib/utils/timezone'

export const INVALID_TIME_ZONE_MESSAGE = 'Please select a valid time zone'

/**
 * Zod schema for the create/edit listing form.
 * price_cents is derived from a dollars-and-cents string input on the client
 * (e.g. "85.00" → 8500). The server action converts it before inserting.
 */
export const listingSchema = z.object({
  title: z
    .string()
    .min(1, 'Title is required')
    .max(100, 'Title must be 100 characters or fewer'),

  description: z
    .string()
    .max(2000, 'Description must be 2 000 characters or fewer')
    .optional(),

  category: z.enum(LISTING_CATEGORIES, {
    message: 'Please select a valid category',
  }),

  /**
   * price_cents: the raw integer stored in the DB.
   * Client sends a string like "85.00"; the action converts it.
   * We validate the final integer here.
   */
  price_cents: z
    .number({ message: 'Price must be a number' })
    .int('Price must be a whole number of cents')
    .positive('Price must be greater than 0'),

  location: z.string().min(1, 'Location is required'),

  time_zone: z
    .string({ message: INVALID_TIME_ZONE_MESSAGE })
    .refine(isSupportedTimeZone, { message: INVALID_TIME_ZONE_MESSAGE }),

  booking_mode: z.enum(BOOKING_MODES, {
    message: 'Please select a booking mode',
  }),

  images: z
    .array(z.string().url('Invalid image URL'))
    .max(10, 'You can upload up to 10 images')
    .default([]),
})

export type ListingFormValues = z.infer<typeof listingSchema>

export const PUBLISH_REQUIREMENTS = {
  MIN_IMAGES: 1,
  MIN_SLOTS: 1,
} as const

/**
 * Validates whether a listing can be published based on completeness rules.
 * Checks that the listing has at least 1 image and 1 availability slot.
 */
export function getPublishValidationErrors(imagesCount: number, slotsCount: number): string[] {
  const errors: string[] = []
  if (imagesCount < PUBLISH_REQUIREMENTS.MIN_IMAGES) {
    errors.push('Add at least 1 image before publishing')
  }
  if (slotsCount < PUBLISH_REQUIREMENTS.MIN_SLOTS) {
    errors.push('Add at least 1 availability slot before publishing')
  }
  return errors
}

export const MIN_SLOT_DURATION_MINUTES = 15
export const MAX_SLOT_DURATION_HOURS = 24

/**
 * Zod schema for slot validation.
 * Ensures:
 * - Valid ISO 8601 datetime strings
 * - End time is after start time
 * - Start time is in the future
 * - Duration is between 15 minutes and 24 hours
 */
export const slotSchema = z.object({
  start_time: z.string()
    .datetime('Invalid start time format'),
  end_time: z.string()
    .datetime('Invalid end time format'),
})
.refine(
  (data) => new Date(data.end_time) > new Date(data.start_time),
  { message: 'End time must be after start time', path: ['end_time'] }
)
.refine(
  (data) => new Date(data.start_time) > new Date(),
  { message: 'Start time must be in the future', path: ['start_time'] }
)
.refine(
  (data) => {
    const duration = new Date(data.end_time).getTime() - new Date(data.start_time).getTime()
    const minutes = duration / (1000 * 60)
    return minutes >= MIN_SLOT_DURATION_MINUTES
  },
  { message: `Slot must be at least ${MIN_SLOT_DURATION_MINUTES} minutes`, path: ['end_time'] }
)
.refine(
  (data) => {
    const duration = new Date(data.end_time).getTime() - new Date(data.start_time).getTime()
    const hours = duration / (1000 * 60 * 60)
    return hours <= MAX_SLOT_DURATION_HOURS
  },
  { message: `Slot cannot exceed ${MAX_SLOT_DURATION_HOURS} hours`, path: ['end_time'] }
)

/**
 * Zod schema for GET /api/listings search query parameters.
 * Validates filters, sorting, and pagination.
 * All parameters are optional with sensible defaults.
 */
export const searchQuerySchema = z.object({
  category: z.enum(LISTING_CATEGORIES).optional(),
  location: z.string().min(1, 'Location must not be empty').optional(),
  minPrice: z.coerce.number().int('Price must be an integer').nonnegative('Price cannot be negative').optional(),
  maxPrice: z.coerce.number().int('Price must be an integer').nonnegative('Price cannot be negative').optional(),
  date: z.string()
    .refine(isRealCalendarDate, { message: 'Date must be in YYYY-MM-DD format' })
    .refine((dateStr) => !isPastDayEverywhere(dateStr), { message: 'Date cannot be in the past' })
    .optional(),
  page: z.coerce.number().int('Page must be an integer').positive('Page must be at least 1').default(SEARCH_DEFAULTS.page),
  pageSize: z.coerce.number().int('Page size must be an integer').positive('Page size must be at least 1').max(50, 'Page size cannot exceed 50').default(SEARCH_DEFAULTS.pageSize),
  sort: z.enum(LISTING_SORTS).default(SEARCH_DEFAULTS.sort),
})
.refine(
  (data) => {
    // If both minPrice and maxPrice are provided, minPrice must be <= maxPrice
    if (data.minPrice !== undefined && data.maxPrice !== undefined) {
      return data.minPrice <= data.maxPrice
    }
    return true
  },
  {
    message: 'minPrice must be less than or equal to maxPrice',
    path: ['maxPrice'],
  }
)

