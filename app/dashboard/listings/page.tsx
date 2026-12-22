import { redirect } from 'next/navigation'
import Link from 'next/link'
import { createClient } from '@/lib/supabase/server'
import ListingStatusToggle from '@/features/listings/components/ListingStatusToggle'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { EmptyState } from '@/components/ui/EmptyState'
import { Button } from '@/components/ui/Button'
import { Building2 } from 'lucide-react'

export const metadata = {
  title: 'My Listings | Quick Reserve',
  description: 'Manage your space listings on Quick Reserve',
}

const categoryLabels: Record<string, string> = {
  'photography-studio': 'Photography Studio',
  'event-venue': 'Event Venue',
  'meeting-room': 'Meeting Room',
  'activity-space': 'Activity Space',
}

export default async function SellerListingsPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Verify seller role
  const { data: profile } = await supabase
    .from('profiles')
    .select('roles')
    .eq('id', user.id)
    .single()

  if (!profile?.roles?.includes('seller')) {
    redirect('/dashboard')
  }

  const { data: listings, error } = await supabase
    .from('listings')
    .select(
      `
      id,
      title,
      category,
      price_cents,
      status,
      location,
      created_at,
      images,
      slot_count:availability_slots(count)
      `
    )
    .eq('seller_id', user.id)
    .order('created_at', { ascending: false })

  const isEmpty = !error && (!listings || listings.length === 0)

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-fg">
            My Listings
          </h1>
          <p className="mt-1 text-sm text-fg-muted">
            {listings?.length
              ? `${listings.length} listing${listings.length === 1 ? '' : 's'}`
              : 'No listings yet'}
          </p>
        </div>
        {/* When empty, the EmptyState "Create your first listing" is the single CTA. */}
        {!isEmpty && (
          <Link
            id="create-listing-btn"
            href="/dashboard/listings/new"
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-primary-dark focus:outline-none focus:ring-2 focus:ring-primary-fg focus:ring-offset-2 transition-colors"
          >
            <svg
              className="h-4 w-4"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            New listing
          </Link>
        )}
      </header>

      {error && (
        <div
          className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300"
          role="alert"
        >
          Could not load listings. Please refresh and try again.
        </div>
      )}

      {isEmpty ? (
        <EmptyState
          icon={Building2}
          title="No listings yet"
          description="Create your first listing to start accepting bookings."
          action={
            <Button asChild href="/dashboard/listings/new">
              Create your first listing
            </Button>
          }
        />
      ) : (
        <ul className="space-y-3">
          {listings?.map((listing) => (
            <li
              key={listing.id}
              className="rounded-2xl border border-default bg-surface p-5 shadow-sm hover:border-primary/30 dark:hover:border-primary/40 transition-colors"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-semibold text-fg">
                      {listing.title}
                    </h2>
                    <StatusBadge status={listing.status} />
                  </div>
                  <p className="mt-0.5 text-sm text-fg-muted">
                    {categoryLabels[listing.category] ?? listing.category} ·{' '}
                    {listing.location} ·{' '}
                    <span className="font-medium text-fg">
                      ${(listing.price_cents / 100).toFixed(2)} / slot
                    </span>
                  </p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <ListingStatusToggle
                    listingId={listing.id}
                    currentStatus={listing.status as 'draft' | 'published' | 'archived'}
                    hasImages={listing.images && listing.images.length > 0}
                  />
                  <Link
                    href={`/dashboard/listings/${listing.id}/edit`}
                    className="shrink-0 rounded-lg border border-default bg-surface px-3 py-1.5 text-sm font-medium text-fg shadow-sm hover:bg-surface-muted focus:outline-none focus:ring-2 focus:ring-primary-fg transition-colors"
                  >
                    Edit
                  </Link>
                  <Link
                    href={`/dashboard/listings/${listing.id}/slots`}
                    className="shrink-0 flex items-center gap-1.5 rounded-lg border border-default bg-surface px-3 py-1.5 text-sm font-medium text-fg shadow-sm hover:bg-surface-muted focus:outline-none focus:ring-2 focus:ring-primary-fg transition-colors"
                  >
                    Availability
                    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                      ((listing.slot_count as unknown as { count: number }[])?.[0]?.count ?? 0) === 0
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400'
                        : 'bg-surface-muted text-fg-muted'
                    }`}>
                      {((listing.slot_count as unknown as { count: number }[])?.[0]?.count ?? 0)}
                    </span>
                  </Link>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
