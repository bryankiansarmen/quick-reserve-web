import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { ListingForm } from '@/features/listings/components/ListingForm'

export const metadata = {
  title: 'Create Listing | Quick Reserve',
  description: 'Create a new space listing on Quick Reserve',
}

export default async function NewListingPage() {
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
        <ListingForm />
      </section>
    </div>
  )
}
