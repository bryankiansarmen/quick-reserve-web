import { describe, it, expect, vi, beforeEach } from 'vitest'

type CachedFn = (...args: unknown[]) => Promise<unknown>

const cacheCalls = vi.hoisted(
  () => [] as Array<{ fn: CachedFn; keyParts: string[]; options: { revalidate?: number; tags?: string[] } }>,
)

// Pass-through: records how the wrapped functions were configured.
vi.mock('next/cache', () => ({
  unstable_cache: vi.fn((fn: CachedFn, keyParts: string[], options: { revalidate?: number; tags?: string[] }) => {
    cacheCalls.push({ fn, keyParts, options })
    return fn
  }),
}))

const cookieClient = vi.hoisted(() => vi.fn())
vi.mock('@/lib/supabase/server', () => ({ createClient: cookieClient }))

type Result = { data?: unknown; count?: number | null; error: unknown }
let featuredResult: Result = { data: [], error: null }
let countResults: Record<string, Result> = {}
const limitSpy = vi.fn()

function builder(resolve: () => Result) {
  const b: Record<string, unknown> = {}
  for (const m of ['select', 'eq', 'order']) b[m] = vi.fn(() => b)
  b.limit = vi.fn((n: number) => {
    limitSpy(n)
    return b
  })
  b.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) =>
    Promise.resolve(resolve()).then(ok, bad)
  return b
}

vi.mock('@/lib/supabase/public', () => ({
  createPublicClient: vi.fn(() => ({
    from: vi.fn((table: string) => {
      if (table === 'listings') {
        let category = ''
        const b = builder(() => countResults[category] ?? { count: 0, error: null })
        const eq = vi.fn((col: string, value: string) => {
          if (col === 'category') category = value
          return b
        })
        b.select = vi.fn(() => b)
        b.eq = eq
        return b
      }
      return builder(() => featuredResult)
    }),
  })),
}))

import { HOMEPAGE_LISTINGS_TAG } from '@/lib/constants/listings'
import { getFeaturedListings, getCategoryCounts } from '../queries'

beforeEach(() => {
  featuredResult = { data: [], error: null }
  countResults = {}
  limitSpy.mockClear()
  cookieClient.mockClear()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('homepage cache wiring', () => {
  it('wraps both queries with a 60 second revalidate, the shared tag and distinct keys', () => {
    expect(cacheCalls).toHaveLength(2)
    for (const call of cacheCalls) {
      expect(call.options).toEqual({ revalidate: 60, tags: [HOMEPAGE_LISTINGS_TAG] })
    }
    const keys = cacheCalls.map((c) => c.keyParts.join('/'))
    expect(new Set(keys).size).toBe(2)
  })

  it('never uses the cookie client', async () => {
    await getFeaturedListings()
    await getCategoryCounts()
    expect(cookieClient).not.toHaveBeenCalled()
  })
})

describe('getFeaturedListings', () => {
  it('passes the limit through to the query', async () => {
    await getFeaturedListings(3)
    expect(limitSpy).toHaveBeenCalledWith(3)
  })

  it('the cached function rejects on a database error so nothing is stored', async () => {
    featuredResult = { data: null, error: { code: 'X', message: 'boom' } }
    const featured = cacheCalls.find((c) => c.keyParts.join('/').includes('featured'))!
    await expect(featured.fn(8)).rejects.toBeDefined()
  })

  it('returns [] and logs on a database error', async () => {
    featuredResult = { data: null, error: { code: 'X', message: 'boom' } }
    await expect(getFeaturedListings()).resolves.toEqual([])
    expect(console.error).toHaveBeenCalled()
  })

  it('returns plain JSON-safe data', async () => {
    featuredResult = {
      data: [{ id: '1', title: 'A', price_cents: 5, location: 'L', images: [], created_at: 'x' }],
      error: null,
    }
    const result = await getFeaturedListings()
    expect(JSON.parse(JSON.stringify(result))).toEqual(result)
  })
})

describe('getCategoryCounts', () => {
  it('returns the count for every category', async () => {
    countResults = { 'photography-studio': { count: 3, error: null } }
    const result = await getCategoryCounts()
    expect(result['photography-studio']).toBe(3)
    expect(result['event-venue']).toBe(0)
  })

  it('the cached function rejects when any count fails so nothing is stored', async () => {
    countResults = { 'event-venue': { count: null, error: { code: 'X', message: 'boom' } } }
    const counts = cacheCalls.find((c) => c.keyParts.join('/').includes('count'))!
    await expect(counts.fn()).rejects.toBeDefined()
  })

  it('returns 0 for every category and logs if any count fails', async () => {
    countResults = {
      'photography-studio': { count: 5, error: null },
      'event-venue': { count: null, error: { code: 'X', message: 'boom' } },
    }
    const result = await getCategoryCounts()
    expect(Object.values(result).every((n) => n === 0)).toBe(true)
    expect(Object.keys(result).length).toBeGreaterThanOrEqual(4)
    expect(console.error).toHaveBeenCalled()
  })
})
