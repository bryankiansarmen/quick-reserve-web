import Image from 'next/image'
import { isAllowedImageSrc } from '@/lib/utils/image'

interface SellerInfoCardProps {
  seller: {
    id: string
    full_name: string
    avatar_url: string | null
    bio: string | null
    avg_rating: number
    review_count: number
  }
}

/**
 * SellerInfoCard: Host profile shown under the booking panel on the listing page.
 *
 * - Avatar image or initials fallback
 * - "Hosted by {name}" heading, rating (only when reviews exist), bio
 * - Messaging is not built yet, so it says so in plain copy (no disabled button)
 *
 * Server Component. Not sticky itself: BookingSection's right column wrapper is.
 */
export function SellerInfoCard({ seller }: SellerInfoCardProps) {
  // Generate initials from full name for avatar fallback
  const initials = seller.full_name
    .split(' ')
    .map(p => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)

  return (
    <aside className="rounded-2xl border border-default bg-surface p-6 shadow-sm space-y-4">
      <div className="flex items-center gap-4">
        <div className="relative w-16 h-16 flex-shrink-0 rounded-full overflow-hidden bg-gradient-to-br from-primary to-primary-dark flex items-center justify-center">
          {seller.avatar_url && isAllowedImageSrc(seller.avatar_url) ? (
            <Image
              src={seller.avatar_url}
              alt={seller.full_name}
              fill
              className="object-cover"
              sizes="64px"
            />
          ) : (
            <span className="text-white font-bold text-lg">{initials}</span>
          )}
        </div>

        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-fg truncate">Hosted by {seller.full_name}</h3>

          {/* Rating - only show if reviews exist */}
          {seller.review_count > 0 && (
            <div className="flex items-center gap-1 mt-1">
              <span className="text-warning text-sm" aria-hidden="true">
                ★
              </span>
              <span className="sr-only">
                Rated {seller.avg_rating.toFixed(1)} out of 5 from {seller.review_count} reviews
              </span>
              <span className="text-sm font-medium text-fg" aria-hidden="true">
                {seller.avg_rating.toFixed(1)}
              </span>
              <span className="text-xs text-fg-muted" aria-hidden="true">
                ({seller.review_count})
              </span>
            </div>
          )}
        </div>
      </div>

      {seller.bio && (
        <p className="border-t border-default pt-4 text-sm text-fg line-clamp-3">{seller.bio}</p>
      )}

      <p className="text-fg-muted text-sm">Messaging is coming soon.</p>
    </aside>
  )
}
