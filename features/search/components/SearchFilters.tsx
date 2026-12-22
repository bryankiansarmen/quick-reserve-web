'use client'

import { useState, useCallback, useEffect } from 'react'
import { Field, Input, Select } from '@/components/ui/Field'
import { CATEGORY_OPTIONS } from '@/lib/constants/categories'
import { dollarsToCents } from '@/lib/utils/currency'
import { searchQuerySchema, type ListingCategory } from '@/features/listings/validation'
import type { ListingSearchParams } from '@/features/listings/types'

interface SearchFiltersProps {
  initialFilters: ListingSearchParams
  onFilterChange: (filters: ListingSearchParams) => void
  isLoading?: boolean
}

export function SearchFilters({
  initialFilters,
  onFilterChange,
  isLoading = false,
}: SearchFiltersProps) {
  const [category, setCategory] = useState(initialFilters.category || '')
  const [location, setLocation] = useState(initialFilters.location || '')
  const [minPrice, setMinPrice] = useState(
    initialFilters.minPrice ? (initialFilters.minPrice / 100).toString() : ''
  )
  const [maxPrice, setMaxPrice] = useState(
    initialFilters.maxPrice ? (initialFilters.maxPrice / 100).toString() : ''
  )
  const [date, setDate] = useState(initialFilters.date || '')
  const [sort, setSort] = useState(initialFilters.sort || 'newest')

  useEffect(() => {
    const timer = setTimeout(() => {
      const minPriceCents = minPrice ? dollarsToCents(minPrice) : undefined
      const maxPriceCents = maxPrice ? dollarsToCents(maxPrice) : undefined

      const filters: ListingSearchParams = {
        ...(category && { category: category as ListingCategory }),
        ...(location && { location }),
        ...(minPriceCents !== null && minPriceCents !== undefined && {
          minPrice: minPriceCents,
        }),
        ...(maxPriceCents !== null && maxPriceCents !== undefined && {
          maxPrice: maxPriceCents,
        }),
        ...(date && { date }),
        sort: sort as typeof sort,
        page: 1,
      }

      const result = searchQuerySchema.safeParse(filters)
      if (result.success) {
        onFilterChange(result.data)
      }
    }, 300)

    return () => clearTimeout(timer)
  }, [category, location, minPrice, maxPrice, date, sort, onFilterChange])

  const handleReset = useCallback(() => {
    setCategory('')
    setLocation('')
    setMinPrice('')
    setMaxPrice('')
    setDate('')
    setSort('newest')
    onFilterChange({ sort: 'newest', page: 1 })
  }, [onFilterChange])

  const minDate = new Date().toISOString().split('T')[0]

  return (
    <div className="space-y-6 rounded-2xl border border-default bg-surface p-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold text-fg">Filters</h2>
        <button
          type="button"
          onClick={handleReset}
          disabled={isLoading}
          className="text-sm text-fg hover:underline focus:outline-none focus-visible:ring-2 ring-primary disabled:cursor-not-allowed disabled:opacity-50"
          aria-label="Reset all filters"
        >
          Reset
        </button>
      </div>

      <Field id="category" label="Category">
        <Select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          disabled={isLoading}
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
          disabled={isLoading}
        />
      </Field>

      <fieldset className="space-y-2">
        <legend className="block text-sm font-medium text-fg">Price Range ($/hour)</legend>
        <div className="grid grid-cols-2 gap-2">
          <Field id="minPrice" label="Minimum price" srOnlyLabel>
            <Input
              type="number"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="Min"
              min="0"
              step="1"
              disabled={isLoading}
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
              disabled={isLoading}
            />
          </Field>
        </div>
      </fieldset>

      <Field id="date" label="Available Date">
        <Input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
          min={minDate}
          disabled={isLoading}
        />
      </Field>

      <Field id="sort" label="Sort By">
        <Select
          value={sort}
          onChange={(e) => setSort(e.target.value as typeof sort)}
          disabled={isLoading}
        >
          <option value="newest">Newest</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="rating_desc">Highest Rated</option>
        </Select>
      </Field>
    </div>
  )
}
