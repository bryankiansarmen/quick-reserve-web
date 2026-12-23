export type BookingStatus = 'pending' | 'confirmed' | 'cancelled' | 'completed'

/** How a booking is charged: at checkout, or on acceptance after a card hold. */
export type CaptureMethod = 'automatic' | 'manual'

export type CancelReason = 'buyer_cancelled' | 'seller_cancelled' | 'declined' | 'expired'

export interface Booking {
  id: string
  listing_id: string
  buyer_id: string
  slot_id: string
  status: BookingStatus
  stripe_payment_intent_id: string | null
  amount_cents: number
  created_at: string
  updated_at: string
}

export interface CreateBookingResponse {
  booking_id: string
  client_secret: string
}

export type BookingErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'SLOT_UNAVAILABLE'
  | 'INTERNAL_ERROR'

export interface BookingErrorResponse {
  code: BookingErrorCode
  message: string
}

export interface CheckoutBooking {
  booking: {
    id: string
    status: BookingStatus
    stripe_payment_intent_id: string | null
    amount_cents: number
    created_at: string
    confirmed_at: string | null
    capture_method: CaptureMethod
    authorized_at: string | null
    respond_by: string | null
    accepted_at: string | null
    cancel_reason: CancelReason | null
  }
  listing: {
    id: string
    title: string
    image: string | null
    booking_mode: 'instant' | 'request'
    /** A buyer can read the listing of their booking even once it is unpublished. */
    status: 'draft' | 'published' | 'archived'
  }
  slot: {
    id: string
    start_time: string
    end_time: string
  }
  seller: {
    full_name: string
  }
}

export interface BuyerBookingListItem {
  id: string
  status: BookingStatus
  amount_cents: number
  created_at: string
  capture_method: CaptureMethod
  authorized_at: string | null
  respond_by: string | null
  accepted_at: string | null
  has_review: boolean
  can_cancel: boolean
  listing: {
    id: string
    title: string
    location: string
    image: string | null
  }
  slot: {
    start_time: string
    end_time: string
  }
}

export interface BuyerBookingsList {
  upcoming: BuyerBookingListItem[]
  past: BuyerBookingListItem[]
}

/**
 * Where a request-to-book booking stands. Null means the booking is not a
 * pending request (instant booking, or already confirmed or cancelled).
 */
export type SellerRequestState = 'awaiting_payment' | 'awaiting_host' | 'confirming'

export interface SellerBookingListItem {
  id: string
  status: BookingStatus
  amount_cents: number
  created_at: string
  request_state: SellerRequestState | null
  /** The host accepted this request, but its payment was not completed. */
  payment_incomplete: boolean
  respond_by: string | null
  can_cancel: boolean
  /** The slot has not started, so retrying the charge after acceptance can still succeed. */
  can_retry_payment: boolean
  listing: {
    id: string
    title: string
    location: string
    image: string | null
  }
  slot: {
    start_time: string
    end_time: string
  }
  buyer: {
    full_name: string
  }
}

export interface SellerBookingsList {
  pending: SellerBookingListItem[]
  other: SellerBookingListItem[]
}

export type SellerEarningBookingStatus = 'confirmed' | 'completed'

export interface SellerEarningsBooking {
  id: string
  status: SellerEarningBookingStatus
  amount_cents: number
  created_at: string
  listing: {
    id: string
    title: string
    location: string
    image: string | null
  }
  slot: {
    start_time: string
    end_time: string
  }
  buyer: {
    full_name: string
  }
}

export interface SellerEarnings {
  total_cents: number
  bookings: SellerEarningsBooking[]
}

export type UpdateBookingAction = 'accept' | 'decline' | 'cancel'

export type UpdateBookingErrorCode =
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'VALIDATION_ERROR'
  | 'INVALID_ACTION'
  | 'HOLD_EXPIRED'
  | 'STATUS_CHANGED'
  | 'PAYMENT_FAILED'
  | 'INTERNAL_ERROR'

export interface UpdateBookingErrorResponse {
  code: UpdateBookingErrorCode
  message: string
}
