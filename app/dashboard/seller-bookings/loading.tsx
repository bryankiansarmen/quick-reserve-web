export default function SellerBookingsLoading() {
  return (
    <div className="space-y-8 animate-pulse motion-reduce:animate-none" aria-busy="true">
      {/* Header skeleton */}
      <header>
        <div className="h-9 w-56 bg-surface-muted rounded" />
        <div className="mt-2 h-4 w-40 bg-surface-muted rounded" />
      </header>

      {/* Requests section skeleton */}
      <section>
        <div className="mb-4 h-6 w-24 bg-surface-muted rounded" />
        <div className="space-y-3">
          {Array.from({ length: 2 }).map((_, i) => (
            <div
              key={`pending-${i}`}
              className="rounded-2xl border border-default bg-surface p-5 shadow-sm"
            >
              <div className="flex items-start gap-4">
                <div className="h-24 w-24 shrink-0 rounded-lg bg-surface-muted sm:h-28 sm:w-28" />
                <div className="flex-1 space-y-3">
                  <div className="h-5 w-2/3 bg-surface-muted rounded" />
                  <div className="h-4 w-1/3 bg-surface-muted rounded" />
                  <div className="h-4 w-1/2 bg-surface-muted rounded" />
                  <div className="flex justify-end gap-2">
                    <div className="h-9 w-24 bg-surface-muted rounded" />
                    <div className="h-9 w-24 bg-surface-muted rounded" />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Other bookings section skeleton */}
      <section>
        <div className="mb-4 h-6 w-24 bg-surface-muted rounded" />
        <div className="space-y-3">
          {Array.from({ length: 1 }).map((_, i) => (
            <div
              key={`history-${i}`}
              className="rounded-2xl border border-default bg-surface p-5 shadow-sm"
            >
              <div className="flex items-start gap-4">
                <div className="h-24 w-24 shrink-0 rounded-lg bg-surface-muted sm:h-28 sm:w-28" />
                <div className="flex-1 space-y-3">
                  <div className="h-5 w-2/3 bg-surface-muted rounded" />
                  <div className="h-4 w-1/3 bg-surface-muted rounded" />
                  <div className="h-4 w-1/2 bg-surface-muted rounded" />
                  <div className="h-6 w-24 bg-surface-muted rounded" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}
