'use client'

import { SearchX } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { EmptyState } from '@/components/ui/EmptyState'
import { ListingCard } from '@/features/listings/components/ListingCard'
import type { PaginatedListingsResponse } from '@/features/listings/types'

interface ListingsGridProps {
  results: PaginatedListingsResponse
  isLoading?: boolean
  onPageChange: (page: number) => void
  onReset: () => void
}

export function ListingsGrid({
  results,
  isLoading,
  onPageChange,
  onReset,
}: ListingsGridProps) {
  const { data, pagination } = results
  const { page, pageSize, total } = pagination
  const totalPages = Math.ceil(total / pageSize)

  const isEmpty = !isLoading && data.length === 0

  // One persistent live region so both result counts and "no results" are announced.
  const status = (
    <p className="text-sm text-fg-muted" aria-live="polite">
      {isLoading ? (
        'Loading...'
      ) : isEmpty ? (
        <span className="sr-only">No listings match your filters.</span>
      ) : (
        <>
          Showing {((page - 1) * pageSize) + 1}–
          {Math.min(page * pageSize, total)} of {total} listings
        </>
      )}
    </p>
  )

  return (
    <div className="space-y-8">
      <div className="flex items-center justify-between">{status}</div>

      {isEmpty ? (
        <EmptyState
          icon={SearchX}
          title="No listings match your filters"
          description="Try a different date, widen your price range, or clear filters."
          action={
            <Button variant="secondary" onClick={onReset}>
              Reset filters
            </Button>
          }
        />
      ) : (
        <>
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-6">
        {isLoading ? (
          Array.from({ length: pageSize }).map((_, i) => (
            <SkeletonCard key={i} data-testid="skeleton-card" />
          ))
        ) : (
          data.map((listing) => <ListingCard key={listing.id} listing={listing} />)
        )}
      </div>

      {!isLoading && totalPages > 1 && (
        <nav
          className="flex justify-center items-center gap-2 pt-4"
          aria-label="Pagination navigation"
        >
          <Button
            variant="secondary"
            size="sm"
            onClick={() => onPageChange(page - 1)}
            disabled={page === 1}
            aria-label="Previous page"
          >
            Previous
          </Button>

          <div className="flex gap-1">
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => {
              const isVisible =
                pageNum === 1 ||
                pageNum === totalPages ||
                Math.abs(pageNum - page) <= 1

              if (!isVisible && pageNum === 2 && page > 4) {
                return (
                  <span
                    key={`ellipsis-start-${pageNum}`}
                    className="px-2 text-slate-500"
                    aria-hidden="true"
                  >
                    …
                  </span>
                )
              }
              if (!isVisible && pageNum === totalPages - 1 && page < totalPages - 3) {
                return (
                  <span
                    key={`ellipsis-end-${pageNum}`}
                    className="px-2 text-slate-500"
                    aria-hidden="true"
                  >
                    …
                  </span>
                )
              }
              if (!isVisible) return null

              return (
                <Button
                  key={pageNum}
                  variant={pageNum === page ? 'primary' : 'secondary'}
                  size="sm"
                  // Current page stays focusable (not disabled) at full opacity;
                  // aria-current conveys state and clicking it is a no-op.
                  onClick={() => {
                    if (pageNum !== page) onPageChange(pageNum)
                  }}
                  aria-label={`Page ${pageNum}`}
                  aria-current={pageNum === page ? 'page' : undefined}
                >
                  {pageNum}
                </Button>
              )
            })}
          </div>

          <Button
            variant="secondary"
            size="sm"
            onClick={() => onPageChange(page + 1)}
            disabled={page === totalPages}
            aria-label="Next page"
          >
            Next
          </Button>
        </nav>
      )}
        </>
      )}
    </div>
  )
}

function SkeletonCard({ ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className="rounded-lg overflow-hidden border border-slate-200 dark:border-slate-700 animate-pulse"
      {...props}
    >
      <div className="aspect-[4/3] bg-slate-200 dark:bg-slate-700" />

      <div className="p-4 space-y-3">
        <div className="h-6 bg-slate-200 dark:bg-slate-700 rounded w-3/4" />

        <div className="h-4 bg-slate-200 dark:bg-slate-700 rounded w-1/2" />

        <div className="h-6 bg-slate-200 dark:bg-slate-700 rounded w-1/4" />
      </div>
    </div>
  )
}
