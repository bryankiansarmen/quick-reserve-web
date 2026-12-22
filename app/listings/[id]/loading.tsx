/**
 * Loading skeleton for the listing detail page.
 * Mirrors the page layout to minimise CLS: header (title, location, category,
 * rating; no price), then a 3-column grid with gallery / about / availability on
 * the left and the booking panel + host card on the right.
 */

// border-default is visible on both page and surface in light and dark themes.
const bar = 'rounded bg-border-default'

export default function ListingDetailLoading() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading listing"
      className="animate-pulse motion-reduce:animate-none pb-24 lg:pb-0"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Back link + breadcrumb */}
        <div className={`${bar} h-5 w-36 mb-4`} />
        <div className={`${bar} h-4 w-64 mb-6`} />

        {/* Header: title, location, category + rating (price lives in the panel) */}
        <div className="mb-8">
          <div className={`${bar} h-10 w-3/4`} />
          <div className={`${bar} mt-3 h-6 w-1/2`} />
          <div className="mt-4 flex gap-4">
            <div className="h-7 w-28 rounded-full bg-border-default" />
            <div className={`${bar} h-7 w-36`} />
          </div>
        </div>

        <div className="mb-12 grid grid-cols-1 gap-8 lg:grid-cols-3">
          {/* Left: gallery, about, availability */}
          <div className="space-y-8 lg:col-span-2">
            <div className="space-y-4">
              <div className="aspect-[16/9] rounded-lg bg-border-default" />
              <div className="flex gap-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <div key={i} className="h-20 w-20 rounded-lg bg-border-default" />
                ))}
              </div>
            </div>

            <div className="space-y-3 border-t border-default pt-8">
              <div className={`${bar} h-6 w-1/3 mb-4`} />
              <div className={`${bar} h-4 w-full`} />
              <div className={`${bar} h-4 w-5/6`} />
              <div className={`${bar} h-4 w-4/5`} />
            </div>

            <div className="space-y-4 border-t border-default pt-8">
              <div className={`${bar} h-6 w-1/3`} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <div key={i} className="h-14 rounded-lg bg-border-default" />
                ))}
              </div>
            </div>
          </div>

          {/* Right: booking panel + host card */}
          <div className="space-y-6 lg:col-span-1">
            <div className="space-y-5 rounded-2xl border border-default bg-surface p-6 shadow-sm">
              <div className="flex items-center justify-between gap-3">
                <div className={`${bar} h-9 w-32`} />
                <div className="h-6 w-24 rounded-full bg-border-default" />
              </div>
              <div className={`${bar} h-4 w-3/4`} />
              <div className="h-12 rounded-lg bg-border-default" />
              <div className="space-y-2 border-t border-default pt-4">
                <div className={`${bar} h-3 w-full`} />
                <div className={`${bar} h-3 w-2/3`} />
              </div>
            </div>

            <div className="space-y-4 rounded-2xl border border-default bg-surface p-6 shadow-sm">
              <div className="flex items-center gap-4">
                <div className="h-14 w-14 flex-shrink-0 rounded-full bg-border-default" />
                <div className="flex-1 space-y-2">
                  <div className={`${bar} h-4 w-3/4`} />
                  <div className={`${bar} h-4 w-1/2`} />
                </div>
              </div>
              <div className={`${bar} h-16`} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
