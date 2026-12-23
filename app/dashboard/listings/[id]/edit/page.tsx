import { redirect, notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { ListingForm } from '@/features/listings/components/ListingForm'

import { ListingCategory, BOOKING_MODES } from '@/features/listings/validation'

export const metadata = {
  title: 'Edit Listing | Quick Reserve',
  description: 'Edit your space listing on Quick Reserve',
}

interface EditListingPageProps {
  params: Promise<{ id: string }>
}

export default async function EditListingPage({ params }: EditListingPageProps) {
  const { id } = await params
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    redirect('/login')
  }

  // Fetch listing. RLS also shows a buyer the unpublished listing of their own
  // booking, so the owner check below is what keeps everyone else out.
  const { data: listing, error } = await supabase
    .from('listings')
    .select('id, title, description, category, price_cents, location, booking_mode, status, seller_id, images')
    .eq('id', id)
    .single()

  if (error || !listing) {
    notFound()
  }

  // A published listing, or a buyer's booked one, is visible to non-owners:
  // only the owner may see the edit form.
  if (listing.seller_id !== user.id) {
    notFound()
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-fg">
          Edit listing
        </h1>
        <p className="mt-1 text-sm text-fg-muted">
          Changes are saved immediately. Status is managed separately.
        </p>
      </header>

      <section className="rounded-2xl border border-default bg-surface p-8 shadow-sm">
        <ListingForm
          listingId={listing.id}
          initialData={{
            title: listing.title,
            description: listing.description ?? undefined,
            category: listing.category as ListingCategory,
            price_cents: listing.price_cents,
            location: listing.location,
            booking_mode: listing.booking_mode as (typeof BOOKING_MODES)[number],
            images: listing.images ?? undefined,
          }}
        />
      </section>
    </div>
  )
}
