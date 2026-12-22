export default function SellerListingsLoading() {
  return (
    <div className="space-y-6 animate-pulse motion-reduce:animate-none" aria-busy="true">
      <header className="flex items-center justify-between">
        <div>
          <div className="h-9 w-48 rounded bg-surface-muted" />
          <div className="mt-2 h-4 w-28 rounded bg-surface-muted" />
        </div>
        <div className="h-10 w-32 rounded-lg bg-surface-muted" />
      </header>
      <ul className="space-y-3">
        {Array.from({ length: 3 }).map((_, i) => (
          <li key={i} className="rounded-2xl border border-default bg-surface p-5 shadow-sm">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-center gap-2"><div className="h-5 w-1/2 rounded bg-surface-muted" /><div className="h-5 w-16 rounded-full bg-surface-muted" /></div>
                <div className="h-4 w-2/3 rounded bg-surface-muted" />
              </div>
              <div className="flex gap-3">
                <div className="h-8 w-20 rounded-lg bg-surface-muted" />
                <div className="h-8 w-16 rounded-lg bg-surface-muted" />
                <div className="h-8 w-28 rounded-lg bg-surface-muted" />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
