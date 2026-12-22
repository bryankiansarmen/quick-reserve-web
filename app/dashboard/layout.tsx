import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { DashboardNav } from '@/components/layout/DashboardNav'

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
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

  const isSeller = profile?.roles?.includes('seller') ?? false

  return (
    <div className="mx-auto flex max-w-7xl gap-8 px-4 py-8 pb-24 lg:pb-8">
      <DashboardNav isSeller={isSeller} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  )
}
