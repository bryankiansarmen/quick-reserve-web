import type { BOOKING_MODES, ListingSort } from '@/lib/constants/listings'

// Core domain types for listings and slots

export interface AvailabilitySlot {
  id: string
  listing_id: string
  start_time: string // ISO 8601 timestamptz (stored as UTC)
  end_time: string
  is_booked: boolean
  created_at: string
  updated_at: string
}

export type SlotActionState = {
  errors?: {
    start_time?: string[]
    end_time?: string[]
    overlap?: string[]
    general?: string[]
  }
  success?: boolean
  conflictingSlot?: {
    start_time: string
    end_time: string
  }
}

// Search-related types (for GET /api/listings)

export interface ListingSearchParams {
  category?: string
  location?: string
  minPrice?: number // cents
  maxPrice?: number // cents
  date?: string // ISO date (YYYY-MM-DD)
  page?: number
  pageSize?: number
  sort?: ListingSort
}

export interface ListingSearchResult {
  id: string
  title: string
  price_cents: number
  location: string
  images: string[]
  avg_rating: number // Placeholder 0 (bookings/reviews)
  review_count: number // Placeholder 0
  booking_mode?: BookingMode
}

export interface PaginatedListingsResponse {
  data: ListingSearchResult[]
  pagination: {
    page: number
    pageSize: number
    total: number
  }
}

export type BookingMode = (typeof BOOKING_MODES)[number]

export const LISTING_STATUSES = ['draft', 'published', 'archived'] as const
export type ListingStatus = (typeof LISTING_STATUSES)[number]

// Detail page types

export interface ListingDetail {
  id: string
  title: string
  description: string | null
  category: string
  price_cents: number
  location: string
  /** IANA time zone of the venue, which slot times are shown in. */
  time_zone: string
  lat: number | null
  lng: number | null
  images: string[]
  booking_mode: BookingMode
  status: ListingStatus
  created_at: string
  seller: {
    id: string
    full_name: string
    avatar_url: string | null
    bio: string | null
    avg_rating: number
    review_count: number
  }
  available_slots: AvailabilitySlot[]
  avg_rating: number
  review_count: number
}
