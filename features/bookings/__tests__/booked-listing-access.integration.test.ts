import { describe, it, expect, beforeAll, vi } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import {
  adminClient,
  anonClient,
  createListing,
  createSlot,
  seedBooking,
  signUpUser,
} from '@/tests/helpers/supabase'
import { getBuyerBookings, getCheckoutBooking } from '../queries'
import { getListingDetail } from '@/features/listings/queries'

// getListingDetail builds its own client; hand it whichever one the test sets.
const server = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => server.client,
}))

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

describe('buyers keep access to what they booked', () => {
  let seller: { client: SupabaseClient; user: { id: string } }
  let buyer: { client: SupabaseClient; user: { id: string } }
  let other: { client: SupabaseClient; user: { id: string } }
  let listingId: string
  let bookedSlotId: string
  let otherSlotId: string
  let bookingId: string

  async function setListingStatus(status: 'published' | 'draft' | 'archived') {
    const { error } = await adminClient()
      .from('listings')
      .update({ status })
      .eq('id', listingId)
    if (error) throw new Error(error.message)
  }

  beforeAll(async () => {
    seller = await signUpUser('bla-seller')
    buyer = await signUpUser('bla-buyer')
    other = await signUpUser('bla-other')

    const listing = await createListing(seller.client, seller.user.id)
    listingId = listing.id
    bookedSlotId = (await createSlot(seller.client, listingId, new Date(Date.now() + 2 * DAY_MS))).id
    otherSlotId = (await createSlot(seller.client, listingId, new Date(Date.now() + 3 * DAY_MS))).id
    bookingId = (
      await seedBooking({
        listing_id: listingId,
        buyer_id: buyer.user.id,
        slot_id: bookedSlotId,
        status: 'confirmed',
        amount_cents: listing.price_cents,
      })
    ).id
  })

  describe.each(['archived', 'draft'] as const)('when the listing is %s', (status) => {
    beforeAll(async () => {
      await setListingStatus(status)
    })

    it('shows the buyer the booking with its listing and slot', async () => {
      const checkout = await getCheckoutBooking(buyer.client, bookingId, buyer.user.id)
      expect(checkout?.listing.id).toBe(listingId)
      expect(checkout?.slot.id).toBe(bookedSlotId)

      const { upcoming, past } = await getBuyerBookings(buyer.client, buyer.user.id)
      expect([...upcoming, ...past].map((b) => b.id)).toContain(bookingId)
    })

    it("does not show the buyer the listing's other slots", async () => {
      const { data } = await buyer.client
        .from('availability_slots')
        .select('id')
        .eq('listing_id', listingId)
      expect(data?.map((s) => s.id)).toEqual([bookedSlotId])

      const { data: hidden } = await buyer.client
        .from('availability_slots')
        .select('id')
        .eq('id', otherSlotId)
      expect(hidden).toEqual([])
    })

    it('hides the listing and slot from another signed-in user', async () => {
      const { data: listings } = await other.client.from('listings').select('id').eq('id', listingId)
      const { data: slots } = await other.client
        .from('availability_slots')
        .select('id')
        .eq('listing_id', listingId)
      expect(listings).toEqual([])
      expect(slots).toEqual([])
    })

    it('hides the listing and slot from a signed-out visitor', async () => {
      const anon = anonClient()
      const { data: listings } = await anon.from('listings').select('id').eq('id', listingId)
      const { data: slots } = await anon
        .from('availability_slots')
        .select('id')
        .eq('listing_id', listingId)
      expect(listings).toEqual([])
      expect(slots).toEqual([])
    })

    it('keeps the public listing page hidden from the buyer', async () => {
      server.client = buyer.client
      expect(await getListingDetail(listingId, buyer.user.id)).toBeNull()
    })

    it('does not let the buyer book it again', async () => {
      const { error } = await buyer.client.from('bookings').insert({
        listing_id: listingId,
        buyer_id: buyer.user.id,
        slot_id: otherSlotId,
        status: 'pending',
        amount_cents: 5000,
        capture_method: 'manual',
      })
      expect(error?.code).toBe('42501')
    })

    it("does not show the buyer another user's booking, its slot, or either through the listing", async () => {
      const otherBooking = await seedBooking({
        listing_id: listingId,
        buyer_id: other.user.id,
        slot_id: otherSlotId,
        status: 'confirmed',
        amount_cents: 5000,
      })

      const { data: bookings } = await buyer.client.from('bookings').select('id')
      expect(bookings?.map((b) => b.id)).toEqual([bookingId])
      const { data: direct } = await buyer.client.from('bookings').select('id').eq('id', otherBooking.id)
      expect(direct).toEqual([])
      const { data: slot } = await buyer.client.from('availability_slots').select('id').eq('id', otherSlotId)
      expect(slot).toEqual([])

      const { data: embedded } = await buyer.client
        .from('listings')
        .select('id, bookings(id), availability_slots(id)')
        .eq('id', listingId)
        .single()
      expect(embedded?.bookings).toEqual([{ id: bookingId }])
      expect(embedded?.availability_slots).toEqual([{ id: bookedSlotId }])

      // Leave the shared fixture as it was for the tests after this one.
      await adminClient().from('bookings').delete().eq('id', otherBooking.id)
    })

    it('keeps the buyer\'s access after the booking is cancelled', async () => {
      const { error } = await adminClient().from('bookings').update({ status: 'cancelled' }).eq('id', bookingId)
      if (error) throw new Error(error.message)

      const { data: listing } = await buyer.client.from('listings').select('id').eq('id', listingId)
      const { data: slot } = await buyer.client.from('availability_slots').select('id').eq('id', bookedSlotId)
      expect(listing).toEqual([{ id: listingId }])
      expect(slot).toEqual([{ id: bookedSlotId }])

      const { error: restore } = await adminClient().from('bookings').update({ status: 'confirmed' }).eq('id', bookingId)
      if (restore) throw new Error(restore.message)
    })
  })

  describe('for a signed-out visitor', () => {
    it('still reads a published listing and its slots', async () => {
      await setListingStatus('published')
      const anon = anonClient()
      const { data: listings } = await anon.from('listings').select('id').eq('id', listingId)
      const { data: slots } = await anon
        .from('availability_slots')
        .select('id')
        .eq('listing_id', listingId)
      expect(listings).toHaveLength(1)
      expect(slots?.map((s) => s.id).sort()).toEqual([bookedSlotId, otherSlotId].sort())
    })

    it.each(['booked_listing_ids', 'booked_slot_ids'])('cannot call %s', async (fn) => {
      const { error } = await anonClient().rpc(fn)
      expect(error?.code).toBe('42501')
    })
  })
})
