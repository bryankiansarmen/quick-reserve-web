import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth/session'
import { fetchSlots } from '@/features/availability/actions'
import { AddSlotForm } from '@/features/availability/components/AddSlotForm'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { SlotList } from '@/features/availability/components/SlotList'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function ListingAvailabilityPage({ params }: PageProps) {
  const { id } = await params
  // Verify authentication
  const user = await requireUser()
  const supabase = await createClient()
  
  // Fetch listing and verify ownership
  const { data: listing, error: listingError } = await supabase
    .from('listings')
    .select('id, title, category, status, seller_id, time_zone')
    .eq('id', id)
    .single()
  
  if (listingError || !listing) {
    redirect('/dashboard/listings')
  }
  
  if (listing.seller_id !== user.id) {
    redirect('/dashboard/listings')
  }
  
  // Fetch slots for display (SSR)
  const slots = await fetchSlots(id)
  
  return (
    <div>
      {/* Breadcrumb navigation */}
      <Breadcrumb
        homeLabel="Dashboard"
        homeHref="/dashboard"
        items={[
          { label: 'Listings', href: '/dashboard/listings' },
        ]}
        currentPage="Availability"
      />
        
      {/* Listing info card */}
      <div className="bg-surface rounded-lg shadow-sm border border-default p-4 mb-8">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-semibold text-fg">
              {listing.title}
            </h1>
            <p className="text-sm text-fg-muted mt-1 capitalize">
              {listing.category.replace('-', ' ')} • Status: {listing.status}
            </p>
          </div>
          <a
            href={`/dashboard/listings/${listing.id}/edit`}
            className="rounded text-sm font-medium text-primary-fg hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-fg"
          >
            Edit Listing
          </a>
        </div>
      </div>
        
      {/* Main content - two column layout on desktop */}
      <div className="grid xl:grid-cols-2 gap-8">
        {/* Left: Add slot form */}
        <div>
          <div className="bg-surface rounded-lg shadow-sm border border-default p-6">
            <h2 className="text-lg font-semibold text-fg mb-4">
              Add Availability Slot
            </h2>
            <AddSlotForm listingId={id} timeZone={listing.time_zone} />
          </div>
        </div>
          
        {/* Right: Slot list */}
        <div>
          <div className="bg-surface rounded-lg shadow-sm border border-default p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-fg">
                Your Availability
              </h2>
              <span className="text-sm text-fg-muted">
                {slots.length} {slots.length === 1 ? 'slot' : 'slots'}
              </span>
            </div>
            <SlotList slots={slots} listingId={id} timeZone={listing.time_zone} />
          </div>
        </div>
      </div>
    </div>
  )
}
