import { SEARCH_DEFAULTS } from '@/lib/constants/listings'
import type { ListingSearchParams } from '@/features/listings/types'

/** Values the server fills in when the URL leaves them out. */
const DEFAULTS: ListingSearchParams = SEARCH_DEFAULTS

/** Every search parameter, in URL order. Leaving one out is a type error. */
const KEYS = Object.keys({
  category: true,
  location: true,
  minPrice: true,
  maxPrice: true,
  date: true,
  sort: true,
  page: true,
  pageSize: true,
} satisfies Record<keyof ListingSearchParams, true>) as (keyof ListingSearchParams)[]

/**
 * The query string for a set of filters, without a leading "?".
 *
 * Equal filters always give the same string: the key order is fixed, and empty
 * values and defaults are left out. So filters that were pushed to the URL can
 * be compared with the parsed filters the server sends back.
 */
export function toSearchQuery(filters: ListingSearchParams): string {
  const params = new URLSearchParams()
  for (const key of KEYS) {
    const value = filters[key]
    if (value === undefined || value === '' || value === DEFAULTS[key]) continue
    params.set(key, String(value))
  }
  return params.toString()
}
