import Image from 'next/image'
import Link from 'next/link'
import { formatPrice } from '@/lib/utils/currency'
import { formatAvailabilityDate, formatDateTime, formatTimeRange } from '@/lib/utils/time'
import { formatZoneLabel } from '@/lib/utils/timezone'
import { isAllowedImageSrc } from '@/lib/utils/image'
import { ReviewButton } from '@/features/reviews/components/ReviewButton'
import { CancelBookingButton } from './CancelBookingButton'
import { StatusBadge } from '@/components/ui/StatusBadge'
import type { BuyerBookingListItem } from '../types'

interface BookingCardProps {
  booking: BuyerBookingListItem
}

/**
 * BookingCard: single buyer booking row for the dashboard.
 *
 * Server component — renders the listing thumbnail (with initials fallback),
 * title, location, slot date + time, amount, a color-coded status badge that
 * always pairs color with a text label (per design system), and a status-
 * appropriate call-to-action.
 */
export function BookingCard({ booking }: BookingCardProps) {
  const { listing, slot, status } = booking

  const cta =
    status === 'pending' && booking.respond_by ? (
      // A deadline means the card is already held: there is nothing left to pay.
      <p className="text-sm text-fg-muted">
        {booking.accepted_at
          ? 'Host accepted. Confirming your payment…'
          : `Waiting for host · answer by ${formatDateTime(booking.respond_by, listing.time_zone)}`}
      </p>
    ) : status === 'pending' ? (
      <Link
        href={`/checkout/${booking.id}`}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary-fg focus:ring-offset-2 transition-colors"
      >
        Complete payment
      </Link>
    ) : status === 'confirmed' || status === 'completed' ? (
      <Link
        href={`/checkout/${booking.id}/success`}
            className="inline-flex items-center gap-2 rounded-lg border border-default bg-surface px-4 py-2 text-sm font-medium text-fg shadow-sm hover:bg-surface-muted focus:outline-none focus:ring-2 focus:ring-primary-fg transition-colors"
      >
        View confirmation
      </Link>
    ) : null

  return (
    <li
      className="rounded-2xl border border-default bg-surface p-5 shadow-sm"
      data-testid="booking-card"
    >
      <div className="flex items-start gap-4">
        {/* Thumbnail */}
        <div className="relative h-24 w-24 shrink-0 overflow-hidden rounded-lg bg-surface-muted sm:h-28 sm:w-28">
          {listing.image && isAllowedImageSrc(listing.image) ? (
            <Image
              src={listing.image}
              alt={`Photo of ${listing.title}`}
              fill
              className="object-cover"
              sizes="112px"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-surface-muted">
              <span className="text-3xl font-bold text-fg-muted">
                {listing.title.charAt(0).toUpperCase()}
              </span>
            </div>
          )}
        </div>

        {/* Content */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-base font-semibold text-fg">
                  {listing.title}
                </h2>
                <StatusBadge status={status} />
              </div>
              <p className="mt-0.5 truncate text-sm text-fg-muted">
                {listing.location}
              </p>
            </div>
          </div>

          <dl className="mt-2 space-y-1 text-sm">
            <div className="flex items-center gap-2">
              <dt className="sr-only">Date</dt>
              <dd className="font-medium text-fg">
                {formatAvailabilityDate(slot.start_time, listing.time_zone)}
              </dd>
            </div>
            <div className="flex items-center gap-2">
              <dt className="sr-only">Time</dt>
              <dd className="text-fg-muted">
                {formatTimeRange(slot.start_time, slot.end_time, listing.time_zone)}{' '}
                {formatZoneLabel(listing.time_zone, slot.start_time)}
              </dd>
            </div>
          </dl>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-lg font-semibold text-fg">
              {formatPrice(booking.amount_cents)}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {cta}
              {booking.can_cancel && (
                <CancelBookingButton bookingId={booking.id} status={status} />
              )}
              {status === 'completed' && !booking.has_review && (
                <ReviewButton bookingId={booking.id} listingTitle={listing.title} />
              )}
            </div>
          </div>
        </div>
      </div>
    </li>
  )
}
