import type { Metadata } from 'next'
import { redirect, notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getStripe } from '@/lib/stripe/server'
import { formatPrice } from '@/lib/utils/currency'
import { formatDateTime } from '@/lib/utils/time'
import { getCheckoutBooking } from '@/features/bookings/queries'
import { cancelledBookingMessage } from '@/features/bookings/cancelled-booking-message'
import { BookingStatusPoller } from '@/features/bookings/components/BookingStatusPoller'
import { Button } from '@/components/ui/Button'
import type { CheckoutBooking } from '@/features/bookings/types'

export const dynamic = 'force-dynamic'

interface SuccessPageProps {
  params: Promise<{ bookingId: string }>
}

export const metadata: Metadata = {
  title: 'Your Booking | Quick Reserve',
  description: 'The status of your booking.',
  robots: { index: false, follow: false },
}

/**
 * Success page: shown after Stripe redirects the browser following a
 * successful payment or card hold.
 *
 * Booking state at this point depends on webhook timing:
 * - `confirmed`/`completed`: the webhook already finalized the booking.
 * - `pending`, charged at checkout: the webhook hasn't fired yet — a client
 *   poller refreshes this page until the booking is confirmed.
 * - `pending`, request to book: the card is held until the host answers. A buyer
 *   without a card hold is sent back to checkout.
 * - `cancelled`: the booking was cancelled or its hold expired, possibly while
 *   paying. The text depends on whether a payment was recorded.
 */
export default async function SuccessPage({ params }: SuccessPageProps) {
  const { bookingId } = await params

  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect(`/login?redirectTo=${encodeURIComponent(`/checkout/${bookingId}/success`)}`)
  }

  const checkout = await getCheckoutBooking(supabase, bookingId, user.id)

  if (!checkout) {
    notFound()
  }

  if (checkout.booking.status === 'cancelled') {
    return (
      <StatusCard
        title="Booking cancelled"
        body={cancelledBookingMessage(checkout.booking)}
      />
    )
  }

  const { booking } = checkout

  if (booking.status === 'pending' && booking.capture_method === 'manual') {
    const hold = booking.authorized_at
      ? 'recorded'
      : await findUnrecordedHold(booking.stripe_payment_intent_id)

    // Checkout sends the buyer back here only for a recorded hold or for the
    // intent statuses findUnrecordedHold() accepts, so this cannot loop.
    if (hold === 'missing') {
      redirect(`/checkout/${bookingId}`)
    }
    return (
      <PendingRequest booking={booking} timeZone={checkout.listing.time_zone} hold={hold} />
    )
  }

  if (booking.status === 'pending') {
    return (
      <PendingCard
        title="Payment received"
        body="We're finalizing your booking. This usually takes just a moment…"
        bookingId={booking.id}
      >
        <BookingStatusPoller bookingId={booking.id} />
      </PendingCard>
    )
  }

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-900 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md text-center">
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-success/20 flex items-center justify-center">
            <svg
              className="w-8 h-8 text-success"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M5 13l4 4L19 7"
              />
            </svg>
          </div>

          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50 mb-2">
            Booking confirmed!
          </h1>
          <p className="text-slate-600 dark:text-slate-400 mb-6">
            You&apos;ll receive a confirmation email shortly.
          </p>

          <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-4 mb-6">
            <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Booking reference
            </p>
            <p className="font-mono font-semibold text-slate-900 dark:text-slate-50 mt-1">
              {booking.id.slice(0, 8)}
            </p>
          </div>

          <div className="space-y-3">
            <Button asChild size="lg" fullWidth href="/dashboard/bookings">
              View My Bookings
            </Button>
            <Button asChild variant="secondary" size="lg" fullWidth href="/search">
              Browse More Spaces
            </Button>
            {checkout.listing.status === 'published' && (
              <Button asChild variant="ghost" size="lg" fullWidth href={`/listings/${checkout.listing.id}`}>
                Back to Listing
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Looks for a card hold the webhook has not recorded yet. 'unknown' means Stripe
 * could not tell, so the page must not claim anything about the buyer's card.
 */
async function findUnrecordedHold(
  paymentIntentId: string | null,
): Promise<'unrecorded' | 'missing' | 'unknown'> {
  if (!paymentIntentId) return 'missing'

  const stripe = getStripe()
  if (!stripe) {
    console.error('[SuccessPage] Stripe not configured — cannot check the card hold.', {
      paymentIntentId,
    })
    return 'unknown'
  }

  try {
    const { status } = await stripe.paymentIntents.retrieve(paymentIntentId)
    return status === 'requires_capture' || status === 'succeeded' ? 'unrecorded' : 'missing'
  } catch (error) {
    console.error('[SuccessPage] Failed to retrieve Payment Intent:', {
      paymentIntentId,
      error: error instanceof Error ? error.message : 'Unknown error',
    })
    return 'unknown'
  }
}

/** A pending request-to-book booking: the card is charged only once the host accepts. */
function PendingRequest({
  booking,
  timeZone,
  hold,
}: {
  booking: CheckoutBooking['booking']
  timeZone: string
  hold: 'recorded' | 'unrecorded' | 'unknown'
}) {
  const poller = <BookingStatusPoller bookingId={booking.id} />

  if (booking.accepted_at) {
    return (
      <PendingCard title="Host accepted. Confirming your payment…" bookingId={booking.id}>
        {poller}
      </PendingCard>
    )
  }

  if (hold === 'unknown') {
    return (
      <PendingCard
        title="Checking your request"
        body="We can't confirm your card hold right now. Please check again in a moment."
        bookingId={booking.id}
      >
        {poller}
      </PendingCard>
    )
  }

  if (!booking.respond_by) {
    return (
      <PendingCard
        title="Request sent"
        body="We're updating your booking. This usually takes just a moment…"
        bookingId={booking.id}
      >
        {poller}
      </PendingCard>
    )
  }

  return (
    <PendingCard
      title="Request sent"
      body={`Your card has a hold for ${formatPrice(booking.amount_cents)}. You'll be charged only if the host accepts by ${formatDateTime(booking.respond_by, timeZone)}.`}
      bookingId={booking.id}
    >
      <div className="space-y-3">
        <Button asChild size="lg" fullWidth href="/dashboard/bookings">
          View My Bookings
        </Button>
        <Button asChild variant="secondary" size="lg" fullWidth href="/search">
          Browse More Spaces
        </Button>
      </div>
    </PendingCard>
  )
}

function PendingCard({
  title,
  body,
  bookingId,
  children,
}: {
  title: string
  body?: string
  bookingId: string
  children: React.ReactNode
}) {
  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-900 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md text-center">
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-8">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-warning/20 flex items-center justify-center">
            <svg
              className="w-8 h-8 text-warning animate-pulse"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>

          <h1
            className={`text-2xl font-bold text-slate-900 dark:text-slate-50 ${body ? 'mb-2' : 'mb-6'}`}
          >
            {title}
          </h1>
          {body && <p className="text-slate-600 dark:text-slate-400 mb-6">{body}</p>}

          <div className="bg-slate-50 dark:bg-slate-900 rounded-lg p-4 mb-6">
            <p className="text-xs uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Booking reference
            </p>
            <p className="font-mono font-semibold text-slate-900 dark:text-slate-50 mt-1">
              {bookingId.slice(0, 8)}
            </p>
          </div>

          {children}
        </div>
      </div>
    </div>
  )
}

function StatusCard({ title, body }: { title: string; body: string }) {
  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-900 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md text-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 p-8">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50 mb-4">
          {title}
        </h1>
        <p className="text-slate-600 dark:text-slate-400 mb-6">{body}</p>
        <Button asChild size="lg" fullWidth href="/search">
          Browse listings
        </Button>
      </div>
    </div>
  )
}
