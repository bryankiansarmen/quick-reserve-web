import Image from 'next/image'
import { formatPrice } from '@/lib/utils/currency'
import { formatAvailabilityDate, formatTimeRange } from '@/lib/utils/time'
import { formatZoneLabel } from '@/lib/utils/timezone'
import { isAllowedImageSrc } from '@/lib/utils/image'
import { StatusBadge } from '@/components/ui/StatusBadge'
import type { SellerEarningsBooking } from '../types'

interface SellerEarningsCardProps {
  booking: SellerEarningsBooking
}

/**
 * SellerEarningsCard: single paid booking row on the seller earnings page.
 *
 * Server component — mirrors the SellerBookingCard layout but is scoped to
 * `confirmed`/`completed` bookings only and emphasizes the amount earned with
 * a green "+" value instead of accept/decline controls.
 */
export function SellerEarningsCard({ booking }: SellerEarningsCardProps) {
  const { listing, slot, status } = booking

  return (
    <li
      className="rounded-2xl border border-default bg-surface p-5 shadow-sm"
      data-testid="seller-earnings-card"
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

          <div className="mt-3 flex items-center justify-between">
            <span className="text-lg font-semibold text-green-600 dark:text-green-400">
              + {formatPrice(booking.amount_cents)}
            </span>
          </div>
        </div>
      </div>
    </li>
  )
}
