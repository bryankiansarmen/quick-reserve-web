import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getSellerBookings } from '@/features/bookings/queries'
import { SellerBookingCard } from '@/features/bookings/components/SellerBookingCard'
import { EmptyState } from '@/components/ui/EmptyState'
import { Button } from '@/components/ui/Button'
import { Inbox } from 'lucide-react'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Incoming Bookings | Quick Reserve',
  description: 'Accept and decline incoming booking requests on your listings.',
}

/**
 * Seller bookings dashboard.
 *
 * SSR page: requires a session with the `seller` role, then renders two
 * static sections — Requests (bookings waiting for the host's answer or being
 * charged after acceptance) and Other bookings (everything else). RLS on
 * `bookings` scopes the query to the authenticated seller's listings, so
 * this page can never surface another seller's bookings.
 */
export default async function SellerBookingsPage() {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  const { data: profile } = await supabase
    .from('profiles')
    .select('roles')
    .eq('id', user.id)
    .single()

  if (!profile?.roles?.includes('seller')) {
    redirect('/dashboard')
  }

  const { pending, other } = await getSellerBookings(supabase, user.id)

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-fg">
          Incoming Bookings
        </h1>
        <p className="mt-1 text-sm text-fg-muted">
          {pending.length + other.length === 0
            ? 'No bookings yet'
            : `${pending.length} ${pending.length === 1 ? 'request' : 'requests'} · ${other.length} other`}
        </p>
      </header>

      {/* Requests — the host's answer is needed or the charge is in progress */}
      <section aria-labelledby="pending-heading">
        <h2
          id="pending-heading"
          className="mb-4 text-xl font-semibold text-fg"
        >
          Requests
        </h2>
        {pending.length > 0 ? (
          <ul className="space-y-3">
            {pending.map((booking) => (
              <SellerBookingCard key={booking.id} booking={booking} />
            ))}
          </ul>
        ) : (
          <SellerSectionEmpty
            title="No requests need your attention"
            description="Requests appear here once the buyer's card is held."
          />
        )}
      </section>

      {/* Other bookings — every booking not in Requests */}
      <section aria-labelledby="history-heading">
        <h2
          id="history-heading"
          className="mb-4 text-xl font-semibold text-fg"
        >
          Other bookings
        </h2>
        {other.length > 0 ? (
          <ul className="space-y-3">
            {other.map((booking) => (
              <SellerBookingCard key={booking.id} booking={booking} />
            ))}
          </ul>
        ) : (
          // Only one "Manage listings" CTA: skip it here when Requests is empty too.
          <SellerSectionEmpty title="No other bookings yet" showAction={pending.length > 0} />
        )}
      </section>
    </div>
  )
}

function SellerSectionEmpty({
  title,
  description,
  showAction = true,
}: {
  title: string
  description?: string
  showAction?: boolean
}) {
  return (
    <EmptyState
      icon={Inbox}
      title={title}
      description={description}
      action={
        showAction ? (
          <Button asChild variant="secondary" href="/dashboard/listings">
            Manage listings
          </Button>
        ) : undefined
      }
    />
  )
}
