import Link from 'next/link'
import { CalendarDays, Inbox, Plus } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getCurrentProfile, requireUser } from '@/lib/auth/session'
import { getBuyerBookings, getSellerBookings } from '@/features/bookings/queries'
import { BecomeSellerButton } from '@/features/profiles/components/BecomeSellerButton'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { StatusBadge } from '@/components/ui/StatusBadge'
import { formatAvailabilityDate, formatTimeRange } from '@/lib/utils/time'
import { formatZoneLabel } from '@/lib/utils/timezone'

export const metadata = {
  title: 'Dashboard | Quick Reserve',
  description: 'User dashboard for Quick Reserve',
}

export default async function DashboardPage() {
  const user = await requireUser()
  const profile = await getCurrentProfile()
  const supabase = await createClient()

  const isSeller = profile?.roles.includes('seller') ?? false
  const displayName = profile?.full_name || user.email?.split('@')[0] || 'there'

  const [{ upcoming }, sellerBookings] = await Promise.all([
    getBuyerBookings(supabase, user.id),
    isSeller ? getSellerBookings(supabase, user.id) : Promise.resolve(null),
  ])
  const nextBooking = upcoming[0]
  const pendingCount = sellerBookings?.pending.length ?? 0

  return (
    <div className="space-y-6">
      <header className="border-b border-default pb-6">
        <h1 className="text-3xl font-bold tracking-tight text-fg">
          Welcome back, {displayName}
        </h1>
        <p className="mt-1 text-sm text-fg-muted">
          Here is what needs your attention.
        </p>
      </header>

      <section
        id="buyer-bookings-nav"
        aria-labelledby="next-booking-heading"
        className="space-y-3"
      >
        <h2 id="next-booking-heading" className="text-lg font-semibold text-fg">
          Next booking
        </h2>
        {nextBooking ? (
          <div className="rounded-2xl border border-default bg-surface p-6 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate text-base font-semibold text-fg">
                  {nextBooking.listing.title}
                </p>
                <p className="mt-1 text-sm text-fg-muted">
                  {formatAvailabilityDate(
                    nextBooking.slot.start_time,
                    nextBooking.listing.time_zone,
                  )}{' '}
                  ·{' '}
                  {formatTimeRange(
                    nextBooking.slot.start_time,
                    nextBooking.slot.end_time,
                    nextBooking.listing.time_zone,
                  )}{' '}
                  {formatZoneLabel(nextBooking.listing.time_zone, nextBooking.slot.start_time)}
                </p>
              </div>
              <StatusBadge status={nextBooking.status} />
            </div>
            <div className="mt-4">
              <Button asChild variant="secondary" href="/dashboard/bookings">
                View my bookings
              </Button>
            </div>
          </div>
        ) : (
          <EmptyState
            icon={CalendarDays}
            title="No upcoming bookings"
            description="Find a space and book your next slot."
            action={
              <Button asChild href="/search">
                Browse spaces
              </Button>
            }
          />
        )}
      </section>

      {isSeller ? (
        <section
          id="seller-dashboard-nav"
          aria-labelledby="seller-heading"
          className="space-y-3"
        >
          <h2 id="seller-heading" className="text-lg font-semibold text-fg">
            Your spaces
          </h2>
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-default bg-surface p-6 shadow-sm">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary-fg dark:bg-primary/20 dark:text-fg">
                <Inbox className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <p className="text-2xl font-bold text-fg">{pendingCount}</p>
                <Link
                  id="incoming-bookings-link"
                  href="/dashboard/seller-bookings"
                  className="text-sm font-medium text-primary-fg hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fg"
                >
                  Open {pendingCount === 1 ? 'request' : 'requests'}
                </Link>
              </div>
            </div>
            <Button asChild href="/dashboard/listings/new">
              <Plus className="h-4 w-4" aria-hidden="true" />
              New listing
            </Button>
          </div>
        </section>
      ) : (
        <section className="space-y-4 rounded-2xl border border-default bg-surface p-6 shadow-sm">
          <h2 className="text-xl font-semibold text-fg">List your space</h2>
          <p className="text-sm text-fg-muted">
            Have a studio, event venue, or meeting room to rent? Become a Space Owner to create listings and accept bookings.
          </p>
          <BecomeSellerButton />
        </section>
      )}
    </div>
  )
}
