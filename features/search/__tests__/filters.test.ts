import { describe, it, expect, vi, afterEach } from 'vitest'
import { searchQuerySchema } from '@/features/listings/validation'
import type { ListingSearchParams } from '@/features/listings/types'
import { toSearchQuery } from '../filters'

describe('toSearchQuery', () => {
  it('writes keys in one fixed order, whatever order they were set in', () => {
    expect(
      toSearchQuery({
        pageSize: 10,
        page: 2,
        sort: 'price_asc',
        date: '2030-01-02',
        maxPrice: 9000,
        minPrice: 1000,
        location: 'LA',
        category: 'event-venue',
      })
    ).toBe(
      'category=event-venue&location=LA&minPrice=1000&maxPrice=9000&date=2030-01-02&sort=price_asc&page=2&pageSize=10'
    )
  })

  it('omits defaults and empty values', () => {
    expect(toSearchQuery({ sort: 'newest', page: 1, pageSize: 20 })).toBe('')
    expect(toSearchQuery({})).toBe('')
    expect(toSearchQuery({ category: '', location: '', date: '', minPrice: undefined })).toBe('')
  })

  it('keeps a price of 0, which is a real filter', () => {
    expect(toSearchQuery({ minPrice: 0, maxPrice: 0 })).toBe('minPrice=0&maxPrice=0')
  })

  it.each<ListingSearchParams>([
    { sort: 'newest', page: 1 },
    { location: 'Los Angeles ' },
    { location: '100% & more + #1?' },
    { location: 'São Paulo' },
    { category: 'event-venue', minPrice: 0, maxPrice: 1050, sort: 'price_desc' },
    { page: 3, pageSize: 5 },
  ])('gives the same string for what was pushed and what the server parsed: %j', (filters) => {
    const pushed = toSearchQuery(filters)
    const parsed = searchQuerySchema.parse(Object.fromEntries(new URLSearchParams(pushed)))
    expect(toSearchQuery(parsed)).toBe(pushed)
  })
})

describe('searchQuerySchema date', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('refuses a day only once it has ended in every zone', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T01:00:00Z'))
    const past = searchQuerySchema.safeParse({ date: '2026-12-22' })
    expect(past.success).toBe(false)
    if (!past.success) expect(past.error.issues[0].message).toBe('Date cannot be in the past')
    // Still the 23rd at UTC-12, so a venue somewhere is on that day
    expect(searchQuerySchema.safeParse({ date: '2026-12-23' }).success).toBe(true)
  })

  it('rejects an impossible calendar date with the format message', () => {
    const result = searchQuerySchema.safeParse({ date: '2027-02-31' })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.issues.map((i) => i.message)).toEqual([
        'Date must be in YYYY-MM-DD format',
      ])
    }
  })
})
