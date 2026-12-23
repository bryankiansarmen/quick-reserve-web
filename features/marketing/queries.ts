import { unstable_cache } from 'next/cache'
import { createPublicClient } from '@/lib/supabase/public'
import { CATEGORY_OPTIONS } from '@/lib/constants/categories'
import { HOMEPAGE_LISTINGS_TAG } from '@/lib/constants/listings'
import type { ListingSearchResult } from '@/features/listings/types'
import { SEARCH_COLUMNS, toListingSearchResult } from '@/features/listings/queries'

// Homepage data is identical for every visitor, so it is cached and shared
// (ARCHITECTURE.md §13). An entry is refreshed in two ways:
//   - The listing actions expire HOMEPAGE_LISTINGS_TAG after a successful
//     write, so the next visit waits for fresh data.
//   - Other changes, such as a new review, rely on `revalidate`. Once an entry
//     is over 60 seconds old, the next visit still gets it, whatever its age,
//     and refreshes it in the background for the visits after that.
//
// The cached functions use the anonymous client only and THROW on a database
// error: unstable_cache does not store a rejected call, so a failure is never
// cached. The exported wrappers catch, log and fall back to the empty value.
//
// supabase-js calls fetch() without cache options, which Next.js 16 does not
// cache, so there is no second cache underneath.

const CACHE_OPTIONS = { revalidate: 60, tags: [HOMEPAGE_LISTINGS_TAG] }

const loadFeaturedListings = unstable_cache(
  async (limit: number): Promise<ListingSearchResult[]> => {
    const supabase = createPublicClient()

    const { data, error } = await supabase
      .from('published_listings_with_rating')
      .select(SEARCH_COLUMNS)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .limit(limit)

    if (error) {
      throw new Error(`featured listings: ${error.code ?? ''} ${error.message}`)
    }

    // The cache stores JSON, so return plain data only.
    return (data || []).map(toListingSearchResult)
  },
  ['marketing-featured-listings'],
  CACHE_OPTIONS,
)

const loadCategoryCounts = unstable_cache(
  async (): Promise<Record<string, number>> => {
    const supabase = createPublicClient()

    const entries = await Promise.all(
      CATEGORY_OPTIONS.map(async ({ value }) => {
        const { count, error } = await supabase
          .from('listings')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'published')
          .eq('category', value)

        if (error) {
          throw new Error(`category count ${value}: ${error.code ?? ''} ${error.message}`)
        }
        return [value, count ?? 0] as const
      }),
    )

    return Object.fromEntries(entries)
  },
  ['marketing-category-counts'],
  CACHE_OPTIONS,
)

/**
 * Fetch the most recent published listings for the homepage "Featured Spaces"
 * section, as a signed-out visitor sees them. Reads from the
 * `published_listings_with_rating` view so ratings and review counts are real.
 * Cached per `limit`; see the top of this file for when it refreshes.
 */
export async function getFeaturedListings(limit = 8): Promise<ListingSearchResult[]> {
  try {
    return await loadFeaturedListings(limit)
  } catch (error) {
    console.error('[getFeaturedListings] Error fetching featured listings:', {
      message: error instanceof Error ? error.message : String(error),
    })
    return []
  }
}

/**
 * Fetch the count of published listings per category for the homepage
 * "Browse by Category" section. Only published listings count. Cached; see
 * the top of this file for when it refreshes. If any count fails every category
 * reports 0 and nothing is cached.
 */
export async function getCategoryCounts(): Promise<Record<string, number>> {
  try {
    return await loadCategoryCounts()
  } catch (error) {
    console.error('[getCategoryCounts] Error counting categories:', {
      message: error instanceof Error ? error.message : String(error),
    })
    return Object.fromEntries(CATEGORY_OPTIONS.map(({ value }) => [value, 0]))
  }
}
