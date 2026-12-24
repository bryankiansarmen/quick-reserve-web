import { describe, it, expect, beforeAll, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  adminClient,
  anonClient,
  createListing,
  createSlot,
  seedBooking,
  signUpUser,
} from '@/tests/helpers/supabase'
import { getListingDetail, getSimilarListings } from '../queries'

// The queries build their own client; hand them whichever one the test sets.
const server = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => server.client,
}))

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

type TestUser = { client: SupabaseClient; user: { id: string } }

describe('getListingDetail', () => {
  let seller: TestUser
  let stranger: TestUser
  let draftId: string
  let slotsListingId: string
  let expectedSlotIds: string[]

  beforeAll(async () => {
    seller = await signUpUser('ld-seller')
    stranger = await signUpUser('ld-stranger')

    draftId = (await createListing(seller.client, seller.user.id, {
        status: 'draft',
        time_zone: 'America/New_York',
      })).id

    slotsListingId = (await createListing(seller.client, seller.user.id)).id
    const now = Date.now()
    // Past slots cannot be inserted by a user, so seed them as admin.
    const { error } = await adminClient()
      .from('availability_slots')
      .insert({
        listing_id: slotsListingId,
        start_time: new Date(now - 2 * HOUR_MS).toISOString(),
        end_time: new Date(now - HOUR_MS).toISOString(),
      })
    if (error) throw new Error(error.message)

    // Created out of order, to show the result is sorted rather than in insert order.
    const later = await createSlot(seller.client, slotsListingId, new Date(now + 10 * DAY_MS))
    const soon = await createSlot(seller.client, slotsListingId, new Date(now + 2 * HOUR_MS))
    const middle = await createSlot(seller.client, slotsListingId, new Date(now + 3 * DAY_MS))
    await createSlot(seller.client, slotsListingId, new Date(now + 31 * DAY_MS))
    expectedSlotIds = [soon.id, middle.id, later.id]
  })

  describe('a draft listing', () => {
    it('is hidden from a stranger', async () => {
      server.client = stranger.client
      expect(await getListingDetail(draftId, stranger.user.id)).toBeNull()
    })

    it('is hidden from a signed-out visitor', async () => {
      server.client = anonClient()
      expect(await getListingDetail(draftId)).toBeNull()
    })

    it('is returned to its owner, with no rating', async () => {
      server.client = seller.client
      const detail = await getListingDetail(draftId, seller.user.id)
      expect(detail).toMatchObject({
        id: draftId,
        status: 'draft',
        time_zone: 'America/New_York',
        avg_rating: 0,
        review_count: 0,
        seller: { id: seller.user.id },
      })
    })
  })

  it('returns a published listing to a signed-out visitor', async () => {
    server.client = anonClient()
    const detail = await getListingDetail(slotsListingId)
    expect(detail?.id).toBe(slotsListingId)
    expect(detail?.status).toBe('published')
  })

  it('returns null for an unknown id', async () => {
    server.client = stranger.client
    expect(await getListingDetail(randomUUID(), stranger.user.id)).toBeNull()
  })

  it('returns only upcoming slots within 30 days, earliest first', async () => {
    server.client = anonClient()
    const detail = await getListingDetail(slotsListingId)
    // Excludes the past slot and the one 31 days out.
    expect(detail?.available_slots.map((s) => s.id)).toEqual(expectedSlotIds)
  })

  it('returns no slots for a listing without any', async () => {
    const empty = await createListing(seller.client, seller.user.id)
    server.client = anonClient()
    expect((await getListingDetail(empty.id))?.available_slots).toEqual([])
  })

  it('hides an archived listing from the buyer who booked it', async () => {
    const buyer = await signUpUser('ld-buyer')
    const listing = await createListing(seller.client, seller.user.id)
    const slot = await createSlot(seller.client, listing.id, new Date(Date.now() + 2 * DAY_MS))
    await seedBooking({
      listing_id: listing.id,
      buyer_id: buyer.user.id,
      slot_id: slot.id,
      status: 'confirmed',
    })
    const { error } = await adminClient().from('listings').update({ status: 'archived' }).eq('id', listing.id)
    if (error) throw new Error(error.message)

    // RLS still lets the buyer read the row; the function must not show it.
    const { data: row } = await buyer.client.from('listings').select('id').eq('id', listing.id)
    expect(row).toEqual([{ id: listing.id }])

    server.client = buyer.client
    expect(await getListingDetail(listing.id, buyer.user.id)).toBeNull()
  })
})

describe('getSimilarListings', () => {
  // Free-text category, unique per run so other listings in the database never match.
  const category = `similar-${randomUUID()}`
  let seller: TestUser
  let currentId: string
  let siblingIds: string[]

  beforeAll(async () => {
    seller = await signUpUser('sl-seller')
    server.client = anonClient()

    currentId = (await createListing(seller.client, seller.user.id, { category })).id
    // Awaited in turn so created_at differs and "newest first" is decidable.
    siblingIds = []
    for (const title of ['oldest', 'middle', 'newest']) {
      siblingIds.push((await createListing(seller.client, seller.user.id, { category, title })).id)
    }
    await createListing(seller.client, seller.user.id, { category: `other-${randomUUID()}` })
    await createListing(seller.client, seller.user.id, { category, status: 'draft' })
    await createListing(seller.client, seller.user.id, { category, status: 'archived' })
  })

  it('returns published listings of the category, newest first, without the current one', async () => {
    server.client = anonClient()
    const result = await getSimilarListings(category, currentId)
    expect(result.map((r) => r.id)).toEqual([...siblingIds].reverse())
  })

  it('respects the limit', async () => {
    server.client = anonClient()
    const result = await getSimilarListings(category, currentId, 2)
    expect(result.map((r) => r.id)).toEqual([siblingIds[2], siblingIds[1]])
  })

  it('returns an empty list when nothing else matches', async () => {
    server.client = anonClient()
    expect(await getSimilarListings(`none-${randomUUID()}`, currentId)).toEqual([])
  })
})
