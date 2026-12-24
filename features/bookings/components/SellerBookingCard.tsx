import Image from 'next/image'
import { formatPrice } from '@/lib/utils/currency'
import { formatAvailabilityDate, formatDateTime, formatTimeRange } from '@/lib/utils/time'
import { formatZoneLabel } from '@/lib/utils/timezone'
import { isAllowedImageSrc } from '@/lib/utils/image'
import { StatusBadge } from '@/components/ui/StatusBadge'
import type { SellerBookingListItem } from '../types'
import { AcceptDeclineActions } from './AcceptDeclineActions'
import { CancelBookingButton } from './CancelBookingButton'

interface SellerBookingCardProps {
  booking: SellerBookingListItem
}

/**
 * SellerBookingCard: single incoming booking row for the seller dashboard.
 *
 * Server component — mirrors the buyer BookingCard layout but shows the
 * buyer's name instead of the location subtitle. A pending request shows what
 * it is waiting for: the buyer's card, the host's answer (accept/decline), or
 * the charge after acceptance (try again).
 */
export function SellerBookingCard({ booking }: SellerBookingCardProps) {
  const { listing, slot, status } = booking

  const { request_state: requestState } = booking

  return (
    <li
      className="rounded-2xl border border-default bg-surface p-5 shadow-sm"
      data-testid="seller-booking-card"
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
            <div className="flex items-center gap-2">
              <dt className="sr-only">Buyer</dt>
              <dd className="text-fg-muted">
                Booked by{' '}
                <span className="font-medium text-fg">
                  {booking.buyer.full_name}
                </span>
              </dd>
            </div>
          </dl>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <span className="text-lg font-semibold text-fg">
              {formatPrice(booking.amount_cents)}
            </span>
            {booking.payment_incomplete && (
              <p className="text-sm text-fg-muted">
                You accepted this request, but the payment wasn&apos;t completed in time.
              </p>
            )}
            {requestState === 'awaiting_payment' && (
              <p className="text-sm text-fg-muted">Waiting for the buyer&apos;s card</p>
            )}
            {/* One slot for both answerable states, so a failed accept that moves the
                booking to confirming keeps the inline error. */}
            {(requestState === 'awaiting_host' || requestState === 'confirming') && (
              <div className="flex flex-col items-end gap-1.5">
                {requestState === 'confirming' ? (
                  <p role="status" className="text-sm text-fg-muted">Confirming payment</p>
                ) : (
                  booking.respond_by && (
                    <p className="text-sm text-fg-muted">
                      Answer by {formatDateTime(booking.respond_by, listing.time_zone)}
                    </p>
                  )
                )}
                <AcceptDeclineActions
                  bookingId={booking.id}
                  confirming={requestState === 'confirming'}
                  canRetry={booking.can_retry_payment}
                />
              </div>
            )}
            {booking.can_cancel && (
              <CancelBookingButton bookingId={booking.id} status={status} />
            )}
          </div>
        </div>
      </div>
    </li>
  )
}
