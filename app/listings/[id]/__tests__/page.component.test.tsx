import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { ListingDetail } from '@/features/listings/types'
import ListingDetailPage, { generateMetadata } from '../page'

const m = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  getListingDetail: vi.fn(),
  getSimilarListings: vi.fn(),
}))

vi.mock('@/lib/auth/session', () => ({ getCurrentUser: m.getCurrentUser }))
vi.mock('@/features/listings/queries', () => ({
  getListingDetail: m.getListingDetail,
  getSimilarListings: m.getSimilarListings,
}))
// Like the real function, the mocked one stops rendering by throwing.
vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('notFound')
  },
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}))

const DRAFT: ListingDetail = {
  id: 'listing-1',
  title: 'My Draft Studio',
  description: null,
  category: 'photography-studio',
  price_cents: 5000,
  location: 'Test City',
  time_zone: 'Asia/Manila',
  lat: null,
  lng: null,
  images: [],
  booking_mode: 'instant',
  status: 'draft',
  created_at: '2026-01-01T00:00:00Z',
  seller: {
    id: 'owner-1',
    full_name: 'Owner',
    avatar_url: null,
    bio: null,
    avg_rating: 0,
    review_count: 0,
  },
  available_slots: [],
  avg_rating: 0,
  review_count: 0,
}

const props = { params: Promise.resolve({ id: DRAFT.id }) }

describe('listing page for a draft', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    // The real query shows a draft to its owner only.
    m.getListingDetail.mockImplementation(async (_id: string, userId?: string) =>
      userId === DRAFT.seller.id ? DRAFT : null,
    )
    m.getSimilarListings.mockResolvedValue([])
  })

  it('gives the owner the real title', async () => {
    m.getCurrentUser.mockResolvedValue({ id: 'owner-1' })

    const metadata = await generateMetadata(props)

    expect(m.getListingDetail).toHaveBeenCalledWith('listing-1', 'owner-1')
    expect(metadata.title).toBe('My Draft Studio | Quick Reserve')
    expect(metadata.description).toBe('Book My Draft Studio in Test City for $50.00 per slot')
  })

  it.each([
    ['another signed-in user', { id: 'stranger-1' }],
    ['a signed-out visitor', null],
  ])('gives %s the not-found title and a 404', async (_name, user) => {
    m.getCurrentUser.mockResolvedValue(user)

    const metadata = await generateMetadata(props)
    expect(metadata.title).toBe('Listing Not Found | Quick Reserve')
    expect(JSON.stringify(metadata)).not.toContain(DRAFT.title)

    await expect(ListingDetailPage(props)).rejects.toThrow('notFound')
    expect(m.getListingDetail).toHaveBeenLastCalledWith('listing-1', user?.id)
  })
})
