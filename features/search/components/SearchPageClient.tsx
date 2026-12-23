'use client'

import { useState, useCallback, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { SearchFilters } from './SearchFilters'
import { Button } from '@/components/ui/Button'
import { ListingsGrid } from './ListingsGrid'
import type { PaginatedListingsResponse, ListingSearchParams } from '@/features/listings/types'

interface SearchPageClientProps {
  initialData: PaginatedListingsResponse
  initialFilters: ListingSearchParams
}

export function SearchPageClient({
  initialData,
  initialFilters,
}: SearchPageClientProps) {
  const router = useRouter()
  const [results, setResults] = useState(initialData)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [filtersKey, setFiltersKey] = useState(0)
  const currentFilters = useRef<ListingSearchParams>(initialFilters)
  const abortRef = useRef<AbortController | null>(null)
  const resultsRef = useRef<HTMLElement>(null)

  const fetchResults = useCallback(
    async (filters: ListingSearchParams) => {
      currentFilters.current = filters
      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      const isStale = () => abortRef.current !== controller
      setIsLoading(true)
      setError(null)

      try {
        const params = new URLSearchParams()
        Object.entries(filters).forEach(([key, value]) => {
          if (value !== undefined && value !== null && value !== '') {
            params.set(key, String(value))
          }
        })

        router.push(`/search?${params.toString()}`, { scroll: false })

        const response = await fetch(`/api/listings?${params.toString()}`, {
          signal: controller.signal,
        })

        if (isStale()) return

        if (!response.ok) {
          throw new Error('Failed to fetch listings')
        }

        const data: PaginatedListingsResponse = await response.json()
        if (isStale()) return
        setResults(data)
      } catch (err) {
        if (isStale() || (err instanceof DOMException && err.name === 'AbortError')) {
          return
        }
        console.error('Search error:', err)
        setError('Failed to load listings. Please try again.')
      } finally {
        if (!isStale()) setIsLoading(false)
      }
    },
    [router]
  )

  const handleFilterChange = useCallback(
    (filters: ListingSearchParams) => {
      fetchResults(filters)
    },
    [fetchResults]
  )

  const handlePageChange = useCallback(
    (newPage: number) => {
      fetchResults({ ...currentFilters.current, page: newPage })

      const reduceMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' })
    },
    [fetchResults]
  )

  const handleReset = useCallback(() => {
    setFiltersKey((k) => k + 1)
    resultsRef.current?.focus()
    fetchResults({ sort: 'newest', page: 1 })
  }, [fetchResults])

  return (
    <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
      <aside className="lg:col-span-1">
        <div className="sticky top-20">
          <SearchFilters
            key={filtersKey}
            initialFilters={filtersKey ? { sort: 'newest', page: 1 } : initialFilters}
            onFilterChange={handleFilterChange}
          />
        </div>
      </aside>

      <section
        ref={resultsRef}
        tabIndex={-1}
        aria-label="Search results"
        className="lg:col-span-3 outline-none"
      >
        {error && (
          <div className="mb-6 p-4 bg-danger/10 border border-danger rounded-lg">
            <p className="text-danger font-medium">{error}</p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-2"
              onClick={() => fetchResults({ ...currentFilters.current })}
            >
              Try again
            </Button>
          </div>
        )}

        <ListingsGrid
          results={results}
          isLoading={isLoading}
          onPageChange={handlePageChange}
          onReset={handleReset}
        />
      </section>
    </div>
  )
}
