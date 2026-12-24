import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { searchQuerySchema } from '@/features/listings/validation'
import { LISTING_CATEGORIES, LISTING_SORTS } from '@/lib/constants/listings'
import { buildFilters } from '../components/SearchFilters'
import { toSearchQuery } from '../filters'

const EMPTY = { category: '', location: '', minPrice: '', maxPrice: '', date: '', sort: 'newest' }

describe('buildFilters and searchQuerySchema', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-24T12:00:00Z'))
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it.each([
    {},
    ...LISTING_CATEGORIES.map((category) => ({ category })),
    ...LISTING_SORTS.map((sort) => ({ sort })),
    { location: 'LA' },
    { location: ' ' },
    { location: '  São Paulo & more + #1? 100% ' },
    { minPrice: '0' },
    { maxPrice: '0' },
    { minPrice: '10', maxPrice: '10' },
    { minPrice: '10.555', maxPrice: '1e3' },
    { minPrice: '0.001' },
    { minPrice: 'abc', maxPrice: '-5' },
    { maxPrice: '90071992547409.91' }, // Number.MAX_SAFE_INTEGER cents
    { date: '2026-12-24' }, // today
    { date: '2028-02-29' },
    {
      category: 'event-venue',
      location: 'LA',
      minPrice: '10',
      maxPrice: '50.5',
      date: '2027-01-31',
      sort: 'rating_desc',
    },
  ])('gives filters the schema accepts and does not change: %j', (input) => {
    const built = buildFilters({ ...EMPTY, ...input })
    expect(built).not.toBeNull()

    expect(searchQuerySchema.parse(built)).toEqual(built)
    // And the same after a trip through the URL, where every value is a string.
    const params = Object.fromEntries(new URLSearchParams(toSearchQuery(built!)))
    expect(searchQuerySchema.parse(params)).toEqual(built)
  })

  it.each([
    { category: 'boat' },
    { sort: 'oldest' },
    { minPrice: '20', maxPrice: '10' },
    { maxPrice: '1e30' },
    { date: '2026-12-23' },
    { date: '2027-02-31' },
  ])('gives nothing for what the schema would refuse: %j', (input) => {
    expect(buildFilters({ ...EMPTY, ...input })).toBeNull()
  })

  // Venues west of UTC are then still on the previous day
  it('accepts yesterday in UTC before 12:00 UTC', () => {
    vi.setSystemTime(new Date('2026-12-24T11:59:00Z'))
    const built = buildFilters({ ...EMPTY, date: '2026-12-23' })

    expect(built).toMatchObject({ date: '2026-12-23' })
    expect(searchQuerySchema.parse(built)).toEqual(built)
    expect(buildFilters({ ...EMPTY, date: '2026-12-22' })).toBeNull()
  })
})
