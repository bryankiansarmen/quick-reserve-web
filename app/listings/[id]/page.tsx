import { Suspense } from 'react'
import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { getListingDetail, getSimilarListings } from '@/features/listings/queries'
import { createClient } from '@/lib/supabase/server'
import { ImageGallery } from '@/features/listings/components/ImageGallery'
import { BookingSection } from '@/features/listings/components/BookingSection'
import { SellerInfoCard } from '@/features/listings/components/SellerInfoCard'
import { ListingCard } from '@/features/listings/components/ListingCard'
import { CATEGORY_LABELS } from '@/lib/constants/categories'
import { BackButton } from '@/components/ui/BackButton'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { MapPin, Star } from 'lucide-react'

export const dynamic = 'force-dynamic'
// Cache published listings for 5 minutes to improve performance
// Draft listings will always be fresh (dynamic above takes precedence)
export const revalidate = 300

interface ListingDetailPageProps {
  params: Promise<{ id: string }>
}

/**
 * Generate metadata for SEO (title, description, Open Graph, Twitter Card)
 */
export async function generateMetadata({ params }: ListingDetailPageProps): Promise<Metadata> {
  const resolvedParams = await params
  const listing = await getListingDetail(resolvedParams.id)

  if (!listing) {
    return {
      title: 'Listing Not Found | Quick Reserve',
      description: 'This listing does not exist or is no longer available.',
    }
  }

  const pricePerHour = (listing.price_cents / 100).toFixed(2)
  const description =
    listing.description?.slice(0, 160) ||
    `Book ${listing.title} in ${listing.location} for $${pricePerHour}/hour`

  return {
    title: `${listing.title} | Quick Reserve`,
    description,
    keywords: `${listing.category}, ${listing.location}, venue rental`,
    openGraph: {
      title: listing.title,
      description,
      type: 'website',
      url: `https://quickreserve.com/listings/${listing.id}`,
      ...(listing.images[0] && {
        images: [
          {
            url: listing.images[0],
            width: 1200,
            height: 630,
            alt: listing.title,
          },
        ],
      }),
    },
    twitter: {
      card: 'summary_large_image',
      title: listing.title,
      description,
      ...(listing.images[0] && {
        images: [listing.images[0]],
      }),
    },
  }
}

/**
 * Listing Detail Page - Server Component
 *
 * Responsibilities:
 * - Fetch listing detail with access control
 * - Fetch similar listings for "You may also like" section
 * - Render SSR-friendly layout with proper SEO
 * - Delegate interactive elements to client components
 *
 * Access Control:
 * - Published listings: accessible to anyone
 * - Draft/archived listings: accessible only to owner
 * - Nonexistent: 404
 * - Unauthorized access: 404
 */
export default async function ListingDetailPage({ params }: ListingDetailPageProps) {
  const resolvedParams = await params

  // Get current user for access control
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  // Fetch listing detail
  const listing = await getListingDetail(resolvedParams.id, user?.id)

  if (!listing) {
    notFound()
  }

  // Fetch similar listings (same category, excluding current listing)
  const similarListings = await getSimilarListings(listing.category, listing.id, 4)

  const categoryLabel =
    CATEGORY_LABELS[listing.category as keyof typeof CATEGORY_LABELS] ||
    listing.category

  return (
    <div className="pb-24 lg:pb-0">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Navigation */}
        <BackButton label="Back to Listings" fallbackHref="/search" />
        <Breadcrumb
          items={[
            { label: 'Browse Spaces', href: '/search' },
            { label: categoryLabel, href: `/search?category=${listing.category}` },
          ]}
          currentPage={listing.title}
        />

        {/* Header: title, location, category, rating (price lives in the booking panel) */}
        <header className="mb-8">
          <h1 className="text-3xl sm:text-4xl font-bold text-fg">{listing.title}</h1>
          <p className="mt-2 flex items-center gap-1.5 text-lg text-fg-muted">
            <MapPin className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
            {listing.location}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-4 text-sm">
            <span className="inline-block px-3 py-1 rounded-full bg-surface-muted text-fg font-medium">
              {categoryLabel}
            </span>
            {listing.review_count > 0 && (
              <span className="flex items-center gap-1 text-fg">
                <Star className="h-4 w-4 fill-warning text-warning" aria-hidden="true" />
                <span className="sr-only">Rated</span>
                <span className="font-medium">
                  {listing.avg_rating.toFixed(1)}
                  <span className="sr-only"> out of 5</span> ({listing.review_count} reviews)
                </span>
              </span>
            )}
          </div>
        </header>

        {/* Body grid: BookingSection owns lg:grid-cols-3 because picker + panel share selection */}
        <div className="mb-12">
          <BookingSection
            listingId={listing.id}
            bookingMode={listing.booking_mode}
            slots={listing.available_slots}
            isAuthenticated={Boolean(user)}
            priceCents={listing.price_cents}
            main={
              <>
                <Suspense fallback={<ImageGallerySkeleton />}>
                  <ImageGallery images={listing.images} title={listing.title} />
                </Suspense>
                {listing.description && (
                  <section className="border-t border-default pt-8">
                    <h2 className="text-xl font-semibold text-fg mb-4">About this space</h2>
                    <p className="text-fg whitespace-pre-wrap leading-relaxed">
                      {listing.description}
                    </p>
                  </section>
                )}
              </>
            }
            aside={<SellerInfoCard seller={listing.seller} />}
          />
        </div>

        {/* You May Also Like Section */}
        {similarListings.length > 0 && (
          <section className="border-t border-default pt-8">
            <h2 className="text-2xl font-bold text-fg mb-6">You may also like</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {similarListings.map(listing => (
                <ListingCard key={listing.id} listing={listing} />
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Structured Data for SEO */}
      <StructuredData listing={listing} />
    </div>
  )
}

/**
 * JSON-LD Structured Data for search engines
 */
function StructuredData({
  listing,
}: {
  listing: Awaited<ReturnType<typeof getListingDetail>>
}) {
  if (!listing) return null

  const pricePerHour = (listing.price_cents / 100).toFixed(2)

  const structuredData = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: listing.title,
    description: listing.description || listing.title,
    image: listing.images,
    offers: {
      '@type': 'Offer',
      price: pricePerHour,
      priceCurrency: 'USD',
      availability: listing.available_slots.length > 0
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock',
    },
    ...(listing.review_count > 0 && {
      aggregateRating: {
        '@type': 'AggregateRating',
        ratingValue: listing.avg_rating.toFixed(1),
        reviewCount: listing.review_count,
      },
    }),
  }

  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
      suppressHydrationWarning
    />
  )
}

/**
 * Skeleton loaders for Suspense boundaries
 */
function ImageGallerySkeleton() {
  return (
    <div className="space-y-4 animate-pulse">
      <div className="aspect-[16/9] sm:aspect-[4/3] md:aspect-[16/9] bg-slate-200 dark:bg-slate-700 rounded-lg" />
      <div className="flex gap-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="w-20 h-20 bg-slate-200 dark:bg-slate-700 rounded-lg" />
        ))}
      </div>
    </div>
  )
}
