import { unstable_cache } from 'next/cache'
import { createPublicClient } from '@/lib/supabase/public'
import { CATEGORY_OPTIONS } from '@/lib/constants/categories'
import type { ListingSearchResult } from '@/features/listings/types'
import { SEARCH_COLUMNS, toListingSearchResult } from '@/features/listings/queries'

// Homepage data is identical for every visitor, so it is cached for 60 seconds
// (ARCHITECTURE.md §13). The cached functions use the anonymous client only and
// THROW on a database error: unstable_cache does not store a rejected call, so
// a failure is never served for the cache window. The exported wrappers catch,
// log and fall back to the empty value.
//
// supabase-js calls fetch() without cache options, which Next.js 16 does not
// cache, so the 60 seconds are not stacked with the fetch cache.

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
  { revalidate: 60 },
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
  { revalidate: 60 },
)

/**
 * Fetch the most recent published listings for the homepage "Featured Spaces"
 * section, as a signed-out visitor sees them. Reads from the
 * `published_listings_with_rating` view so ratings and review counts are real.
 * Cached for 60 seconds per `limit`.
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
 * "Browse by Category" section. Only published listings count. Cached for 60
 * seconds; if any count fails every category reports 0 and nothing is cached.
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
