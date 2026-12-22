export default function EarningsLoading() {
  return (
    <div className="space-y-8 animate-pulse motion-reduce:animate-none" aria-busy="true">
      <header>
        <div className="h-9 w-40 rounded bg-surface-muted" />
        <div className="mt-2 h-4 w-56 rounded bg-surface-muted" />
      </header>
      <section>
        <div className="rounded-2xl border border-default bg-surface p-6 shadow-sm">
          <div className="h-4 w-28 rounded bg-surface-muted" />
          <div className="mt-3 h-10 w-40 rounded bg-surface-muted" />
          <div className="mt-3 h-3 w-64 rounded bg-surface-muted" />
        </div>
      </section>
      <section>
        <div className="mb-4 h-6 w-40 rounded bg-surface-muted" />
        <ul className="space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <li key={i} className="rounded-2xl border border-default bg-surface p-5 shadow-sm">
              <div className="flex items-start gap-4">
                <div className="h-20 w-20 shrink-0 rounded-lg bg-surface-muted" />
                <div className="flex-1 space-y-3">
                  <div className="h-5 w-2/3 rounded bg-surface-muted" />
                  <div className="h-4 w-1/3 rounded bg-surface-muted" />
                  <div className="h-4 w-1/2 rounded bg-surface-muted" />
                </div>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
