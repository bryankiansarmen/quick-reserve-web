'use client'

import Image from 'next/image'
import Link from 'next/link'
import { MapPin, Star, Zap } from 'lucide-react'
import { formatPriceShort } from '@/lib/utils/currency'
import { getFirstAllowedImage, PLACEHOLDER_IMAGE } from '@/lib/utils/image'
import { ImagePlaceholder } from '@/components/ui/ImagePlaceholder'
import type { ListingSearchResult } from '../types'

interface ListingCardProps {
  listing: ListingSearchResult
}

/**
 * ListingCard: Reusable card component for displaying a listing in search results.
 *
 * Features:
 * - 4:3 aspect ratio image (prevents layout shift)
 * - Price, title, location, and rating
 * - Entire card is clickable link to detail page
 * - Responsive image optimization via Next.js <Image>
 * - Accessible: proper link semantics, alt text for images
 *
 * Used in:
 * - Search results grid
 * - Listing detail page
 */
export function ListingCard({ listing }: ListingCardProps) {
  const displayImage = getFirstAllowedImage(listing.images)

  // The link's aria-label replaces its descendants' text for assistive tech, so
  // it must carry every fact a renter needs: price, booking mode and rating.
  const ratingLabel =
    listing.review_count > 0
      ? `rated ${listing.avg_rating.toFixed(1)} out of 5 from ${listing.review_count} review${listing.review_count === 1 ? '' : 's'}`
      : 'new listing'
  const accessibleName = [
    `View details for ${listing.title}`,
    `${formatPriceShort(listing.price_cents)} / slot`,
    ...(listing.booking_mode === 'instant' ? ['Instant Book'] : []),
    ratingLabel,
  ].join(', ')

  return (
    <Link
      href={`/listings/${listing.id}`}
      className="group block rounded-2xl overflow-hidden border border-default bg-surface shadow-sm hover:shadow-lg transition-shadow duration-150 ease-out"
      aria-label={accessibleName}
      data-testid="listing-card"
    >
      {/* Image: 4:3 aspect ratio with zoom on hover */}
      <div className="relative aspect-[4/3] bg-surface-muted overflow-hidden">
        {displayImage === PLACEHOLDER_IMAGE ? (
          <ImagePlaceholder compact />
        ) : (
          <Image
            src={displayImage}
            alt={listing.title}
            fill
            className="object-cover motion-safe:group-hover:scale-105 motion-safe:transition-transform motion-safe:duration-300"
            sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, (max-width: 1280px) 33vw, 25vw"
            priority={false}
          />
        )}
        {listing.booking_mode === 'instant' && (
          <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-surface/95 px-2.5 py-1 text-xs font-semibold text-fg shadow-sm">
            <Zap className="h-3.5 w-3.5 text-primary-fg" aria-hidden="true" />
            Instant Book
          </span>
        )}
      </div>

      {/* Content */}
      <div className="p-4 space-y-2">
        {/* Title */}
        <h3 className="font-semibold text-lg text-fg line-clamp-1">
          {listing.title}
        </h3>

        {/* Location */}
        <p className="flex items-center gap-1 text-sm text-fg-muted">
          <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="line-clamp-1">{listing.location}</span>
        </p>

        {/* Price and Rating Row */}
        <div className="flex items-center justify-between pt-2">
          {/* Price */}
          <div className="text-lg font-semibold text-fg">
            {formatPriceShort(listing.price_cents)}
            <span className="text-sm font-normal text-fg-muted ml-1">
              / slot
            </span>
          </div>

          {/* Rating, or "New" when there are no reviews yet */}
          {listing.review_count > 0 ? (
            <div className="flex items-center gap-1 text-sm">
              <Star className="h-4 w-4 fill-warning text-warning" aria-hidden="true" />
              <span className="font-medium text-fg">{listing.avg_rating.toFixed(1)}</span>
              <span className="text-fg-muted">({listing.review_count})</span>
            </div>
          ) : (
            <span className="text-sm text-fg-muted">New</span>
          )}
        </div>
      </div>
    </Link>
  )
}
