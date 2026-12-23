'use client'

import { useState, useCallback, useRef, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { SearchFilters } from './SearchFilters'
import { Button } from '@/components/ui/Button'
import { ListingsGrid } from './ListingsGrid'
import { toSearchQuery } from '../filters'
import { SEARCH_DEFAULTS } from '@/lib/constants/listings'
import type { PaginatedListingsResponse, ListingSearchParams } from '@/features/listings/types'

interface SearchPageClientProps {
  results: PaginatedListingsResponse
  /** The filters the server used for `results`, parsed from the URL. */
  filters: ListingSearchParams
  /** The search itself failed, so `results` says nothing about what exists. */
  failed: boolean
}

/**
 * The URL is the only source of truth: every change is a navigation, and the
 * server renders the matching results.
 */
export function SearchPageClient({ results, filters, failed }: SearchPageClientProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const resultsRef = useRef<HTMLElement>(null)

  // SearchFilters owns what is being typed. A new key remounts it with `initial`.
  const [form, setForm] = useState<{ key: number; initial: ListingSearchParams }>({
    key: 0,
    initial: filters,
  })

  // The query this component last navigated to. Once nothing is pending, any
  // other query came from outside (Back, Forward, a link), so the inputs must
  // follow it. State rather than a ref, because it is read while rendering.
  const query = toSearchQuery(filters)
  const [lastQuery, setLastQuery] = useState(query)
  if (!isPending && query !== lastQuery) {
    setLastQuery(query)
    setForm({ key: form.key + 1, initial: filters })
  }

  const navigate = useCallback(
    (next: ListingSearchParams) => {
      const nextQuery = toSearchQuery(next)
      setLastQuery(nextQuery)
      startTransition(() =>
        router.push(nextQuery ? `/search?${nextQuery}` : '/search', { scroll: false })
      )
    },
    [router]
  )

  const handlePageChange = (page: number) => {
    // Pagination is hidden while pending, so `filters` is what is on screen.
    navigate({ ...filters, page })

    const reduceMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
  }

  const handleReset = () => {
    setForm({ key: form.key + 1, initial: SEARCH_DEFAULTS })
    resultsRef.current?.focus()
    navigate(SEARCH_DEFAULTS)
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
      <aside className="lg:col-span-1">
        <div className="sticky top-20">
          <SearchFilters
            key={form.key}
            initialFilters={form.initial}
            onFilterChange={navigate}
          />
        </div>
      </aside>

      <section
        ref={resultsRef}
        tabIndex={-1}
        aria-label="Search results"
        className="lg:col-span-3 outline-none"
      >
        {failed && !isPending ? (
          <div role="alert" className="mb-6 p-4 bg-danger/10 border border-danger rounded-lg">
            <p className="text-danger font-medium">Failed to load listings. Please try again.</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-2"
              onClick={() => startTransition(() => router.refresh())}
            >
              Try again
            </Button>
          </div>
        ) : (
          <ListingsGrid
            results={results}
            isLoading={isPending}
            onPageChange={handlePageChange}
            onReset={handleReset}
          />
        )}
      </section>
    </div>
  )
}
