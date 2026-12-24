'use client'

import { useState, useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Field, Input, Select } from '@/components/ui/Field'
import { CATEGORY_OPTIONS } from '@/lib/constants/categories'
import { dollarsToCents } from '@/lib/utils/currency'
import {
  BOOKING_WINDOW_DAYS,
  LISTING_CATEGORIES,
  LISTING_SORTS,
  SEARCH_DEFAULTS,
  type ListingCategory,
  type ListingSort,
} from '@/lib/constants/listings'
import { bookingWindowEnd, isRealCalendarDate, isPastDayEverywhere } from '@/lib/utils/time'
import { toLocalDate } from '@/lib/utils/timezone'
import type { ListingSearchParams } from '@/features/listings/types'

interface SearchFiltersProps {
  initialFilters: ListingSearchParams
  onFilterChange: (filters: ListingSearchParams) => void
}

interface FilterValues {
  category: string
  location: string
  minPrice: string
  maxPrice: string
  date: string
  sort: string
}

const subscribeToNothing = () => () => {}

/** The day of an instant in the browser's zone. */
const browserDate = (at: Date) =>
  toLocalDate(at, Intl.DateTimeFormat().resolvedOptions().timeZone)

/** In menu order. */
const SORT_LABELS: Record<ListingSort, string> = {
  newest: 'Newest',
  price_asc: 'Price: Low to High',
  price_desc: 'Price: High to Low',
  rating_desc: 'Highest Rated',
}

function isCents(value: number | null | undefined): value is number {
  return value !== null && value !== undefined && Number.isSafeInteger(value) && value >= 0
}

/**
 * Builds search params from raw input values; null when the server's schema
 * would refuse them. Mirrors searchQuerySchema without shipping Zod to the
 * browser; the server still validates with the full schema.
 */
export function buildFilters(v: FilterValues): ListingSearchParams | null {
  const minPriceCents = v.minPrice ? dollarsToCents(v.minPrice) : undefined
  const maxPriceCents = v.maxPrice ? dollarsToCents(v.maxPrice) : undefined

  // A value dollarsToCents cannot parse is left out, as before; one it parses
  // to something the schema refuses (such as Infinity) blocks the emit.
  if (minPriceCents != null && !isCents(minPriceCents)) return null
  if (maxPriceCents != null && !isCents(maxPriceCents)) return null
  if (
    minPriceCents != null &&
    maxPriceCents != null &&
    minPriceCents > maxPriceCents
  ) {
    return null
  }
  if (v.category && !(LISTING_CATEGORIES as readonly string[]).includes(v.category)) return null
  if (!(LISTING_SORTS as readonly string[]).includes(v.sort)) return null
  if (v.date && (!isRealCalendarDate(v.date) || isPastDayEverywhere(v.date))) return null

  return {
    ...(v.category && { category: v.category as ListingCategory }),
    ...(v.location && { location: v.location }),
    ...(minPriceCents != null && { minPrice: minPriceCents }),
    ...(maxPriceCents != null && { maxPrice: maxPriceCents }),
    ...(v.date && { date: v.date }),
    ...SEARCH_DEFAULTS,
    sort: v.sort as ListingSort,
  }
}

export function SearchFilters({
  initialFilters,
  onFilterChange,
}: SearchFiltersProps) {
  const [category, setCategory] = useState(initialFilters.category || '')
  const [location, setLocation] = useState(initialFilters.location || '')
  const [minPrice, setMinPrice] = useState(
    initialFilters.minPrice !== undefined ? (initialFilters.minPrice / 100).toString() : ''
  )
  const [maxPrice, setMaxPrice] = useState(
    initialFilters.maxPrice !== undefined ? (initialFilters.maxPrice / 100).toString() : ''
  )
  const [date, setDate] = useState(initialFilters.date || '')
  const [sort, setSort] = useState<ListingSort>(initialFilters.sort || SEARCH_DEFAULTS.sort)
  const [open, setOpen] = useState(false)

  const activeCount = [category, location, minPrice, maxPrice, date].filter(Boolean).length

  // Last filter set sent to the parent (or already rendered server-side).
  // Emitting only on change makes mount, StrictMode re-runs and Reset no-ops.
  const lastEmitted = useRef<string | null>(null)
  if (lastEmitted.current === null) {
    lastEmitted.current = JSON.stringify(
      buildFilters({ category, location, minPrice, maxPrice, date, sort })
    )
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      const data = buildFilters({ category, location, minPrice, maxPrice, date, sort })
      if (!data) return
      const serialized = JSON.stringify(data)
      if (serialized === lastEmitted.current) return
      lastEmitted.current = serialized
      onFilterChange(data)
    }, 300)

    return () => clearTimeout(timer)
  }, [category, location, minPrice, maxPrice, date, sort, onFilterChange])

  const handleReset = useCallback(() => {
    setCategory('')
    setLocation('')
    setMinPrice('')
    setMaxPrice('')
    setDate('')
    setSort(SEARCH_DEFAULTS.sort)
    lastEmitted.current = JSON.stringify(
      buildFilters({
        category: '',
        location: '',
        minPrice: '',
        maxPrice: '',
        date: '',
        sort: SEARCH_DEFAULTS.sort,
      })
    )
    onFilterChange(SEARCH_DEFAULTS)
  }, [onFilterChange])

  // Days in the browser's zone, which the server does not know, so they are left
  // out of the server render
  const minDate = useSyncExternalStore(
    subscribeToNothing,
    () => browserDate(new Date()),
    () => undefined,
  )
  const maxDate = useSyncExternalStore(
    subscribeToNothing,
    () => browserDate(bookingWindowEnd(new Date())),
    () => undefined,
  )

  return (
    <div>
      <Button
        variant="secondary"
        className="w-full gap-2 lg:hidden"
        aria-expanded={open}
        aria-controls="search-filters"
        onClick={() => setOpen((o) => !o)}
      >
        <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
        Filters{activeCount ? ` (${activeCount})` : ''}
      </Button>
      <div
        id="search-filters"
        className={`${open ? 'mt-4 block' : 'hidden'} space-y-6 rounded-2xl border border-default bg-surface p-6 lg:mt-0 lg:block`}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-fg">Filters</h2>
          <button
            type="button"
            onClick={handleReset}
            disabled={activeCount === 0}
            className="text-sm text-fg hover:underline focus:outline-none focus-visible:ring-2 ring-primary-fg disabled:cursor-not-allowed disabled:opacity-50"
            aria-label="Reset all filters"
          >
            Reset
          </button>
        </div>

      <Field id="category" label="Category">
        <Select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">All Categories</option>
          {CATEGORY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </Select>
      </Field>

      <Field id="location" label="Location">
        <Input
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
          placeholder="Enter city or area"
        />
      </Field>

      <fieldset className="space-y-2">
        <legend className="block text-sm font-medium text-fg">Price Range ($ / slot)</legend>
        <div className="grid grid-cols-2 gap-2">
          <Field id="minPrice" label="Minimum price" srOnlyLabel>
            <Input
              type="number"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="Min"
              min="0"
              step="1"
            />
          </Field>
          <Field id="maxPrice" label="Maximum price" srOnlyLabel>
            <Input
              type="number"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="Max"
              min="0"
              step="1"
            />
          </Field>
        </div>
      </fieldset>

      <Field id="date" label="Available Date" hint={`Up to ${BOOKING_WINDOW_DAYS} days ahead`}>
        <Input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          min={minDate}
          max={maxDate}
        />
      </Field>

      <Field id="sort" label="Sort By">
        <Select
          value={sort}
          onChange={(e) => setSort(e.target.value as ListingSort)}
        >
          {Object.entries(SORT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
      </Field>
      </div>
    </div>
  )
}
