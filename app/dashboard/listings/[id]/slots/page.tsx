import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { fetchSlots } from '@/features/availability/actions'
import { AddSlotForm } from '@/features/availability/components/AddSlotForm'
import { Breadcrumb } from '@/components/ui/Breadcrumb'
import { SlotList } from '@/features/availability/components/SlotList'

interface PageProps {
  params: Promise<{ id: string }>
}

export default async function ListingAvailabilityPage({ params }: PageProps) {
  const { id } = await params
  const supabase = await createClient()
  
  // Verify authentication
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError || !user) {
    redirect('/login')
  }
  
  // Fetch listing and verify ownership
  const { data: listing, error: listingError } = await supabase
    .from('listings')
    .select('id, title, category, status, seller_id')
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
            { label: listing.title, href: `/dashboard/listings/${listing.id}/edit` },
          ]}
          currentPage="Availability"
        />
        
        {/* Listing info card */}
        <div className="bg-white dark:bg-slate-800 rounded-lg shadow-sm border border-slate-200 dark:border-slate-700 p-4 mb-8">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
                {listing.title}
              </h1>
              <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 capitalize">
                {listing.category.replace('-', ' ')} • Status: {listing.status}
              </p>
            </div>
            <a
              href={`/dashboard/listings/${listing.id}/edit`}
              className="text-sm text-primary hover:text-primary-dark dark:text-primary"
            >
              Edit Listing
            </a>
          </div>
        </div>
        
        {/* Main content - two column layout on desktop */}
        <div className="grid xl:grid-cols-2 gap-8">
          {/* Left: Add slot form */}
          <div>
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow-sm border border-slate-200 dark:border-slate-700 p-6">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-white mb-4">
                Add Availability Slot
              </h2>
              <AddSlotForm listingId={id} />
            </div>
          </div>
          
          {/* Right: Slot list */}
          <div>
            <div className="bg-white dark:bg-slate-800 rounded-lg shadow-sm border border-slate-200 dark:border-slate-700 p-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Your Availability
                </h2>
                <span className="text-sm text-slate-600 dark:text-slate-400">
                  {slots.length} {slots.length === 1 ? 'slot' : 'slots'}
                </span>
              </div>
              <SlotList slots={slots} listingId={id} />
            </div>
          </div>
        </div>
    </div>
  )
}
