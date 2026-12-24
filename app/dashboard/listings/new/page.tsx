import { requireSeller } from '@/lib/auth/session'
import { ListingForm } from '@/features/listings/components/ListingForm'
import { listTimeZones } from '@/lib/utils/timezone'

export const metadata = {
  title: 'Create Listing | Quick Reserve',
  description: 'Create a new space listing on Quick Reserve',
}

export default async function NewListingPage() {
  await requireSeller()

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-3xl font-bold tracking-tight text-fg">
          Create listing
        </h1>
        <p className="mt-1 text-sm text-fg-muted">
          Listings are saved as drafts until you publish them.
        </p>
      </header>

      <section className="rounded-2xl border border-default bg-surface p-8 shadow-sm">
        <ListingForm timeZones={listTimeZones()} />
      </section>
    </div>
  )
}
