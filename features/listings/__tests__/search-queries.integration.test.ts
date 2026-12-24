import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest'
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
import { toLocalDate } from '@/lib/utils/timezone'
import { getListingDetail, searchListings } from '../queries'

// The query builds its own client; hand it whichever one the test sets.
const server = vi.hoisted(() => ({ client: null as unknown }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => server.client,
}))

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

type TestUser = { client: SupabaseClient; user: { id: string } }

/** A calendar day far enough ahead that slots can be created, at 00:00 UTC. */
function dayAhead(daysAhead: number): Date {
  const d = new Date(Date.now() + daysAhead * DAY_MS)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
}

function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10)
}

describe('searchListings', () => {
  let seller: TestUser
  let buyer: TestUser

  /** Each test searches its own location, so listings from other tests never match. */
  const uniqueLocation = (tag: string) => `${tag}-${randomUUID()}`

  async function listingAt(location: string, overrides: Record<string, unknown> = {}) {
    return createListing(seller.client, seller.user.id, { location, ...overrides })
  }

  beforeAll(async () => {
    seller = await signUpUser('sq-seller')
    buyer = await signUpUser('sq-buyer')
    server.client = anonClient()
  })

  describe('pagination', () => {
    it('shows five listings with the same price exactly once across three pages', async () => {
      const location = uniqueLocation('ties')
      const created = await Promise.all(
        Array.from({ length: 5 }, () => listingAt(location, { price_cents: 7000 })),
      )

      const ascending = created.map((l) => l.id).sort()

      for (const sort of ['price_asc', 'price_desc', 'newest', 'rating_desc'] as const) {
        const ids: string[] = []
        for (const page of [1, 2, 3]) {
          const result = await searchListings({ location, sort, page, pageSize: 2 })
          expect(result.pagination.total).toBe(5)
          ids.push(...result.data.map((l) => l.id))
        }
        expect(ids).toHaveLength(5)
        expect(new Set(ids)).toEqual(new Set(created.map((l) => l.id)))
        // Price and rating tie on every row, so the order is decided by id alone.
        if (sort !== 'newest') expect(ids).toEqual(ascending)
      }
    })

    it('returns an empty page past the last one', async () => {
      const location = uniqueLocation('past-end')
      await listingAt(location)
      await listingAt(location)

      const result = await searchListings({ location, page: 9, pageSize: 2 })
      expect(result.data).toEqual([])
      expect(result.pagination).toMatchObject({ page: 9, pageSize: 2 })
    })
  })

  describe('date filter', () => {
    /** The instant of a time on a calendar day in Manila, which is UTC+8 all year. */
    const manila = (day: Date, time: string) => new Date(`${isoDate(day)}T${time}:00+08:00`)
    const nextDay = (day: Date) => new Date(day.getTime() + DAY_MS)
    const previousDay = (day: Date) => new Date(day.getTime() - DAY_MS)

    const manilaListing = (location: string) => listingAt(location, { time_zone: 'Asia/Manila' })

    it('includes a listing with a free slot on that day at the venue', async () => {
      const location = uniqueLocation('free')
      const listing = await manilaListing(location)
      const day = dayAhead(20)
      await createSlot(seller.client, listing.id, manila(day, '23:30'))

      const result = await searchListings({ location, date: isoDate(day) })
      expect(result.data.map((l) => l.id)).toEqual([listing.id])
    })

    it('finds a slot at 23:00 UTC under the next day, which it is at the venue', async () => {
      const location = uniqueLocation('early')
      const listing = await manilaListing(location)
      const day = dayAhead(27)
      // 7:00 AM in Manila on the day after
      await createSlot(seller.client, listing.id, new Date(day.getTime() + 23 * HOUR_MS))

      const venueDay = await searchListings({ location, date: isoDate(nextDay(day)) })
      expect(venueDay.data.map((l) => l.id)).toEqual([listing.id])
      const utcDay = await searchListings({ location, date: isoDate(day) })
      expect(utcDay.data).toEqual([])
    })

    async function markBooked(slotId: string) {
      const { error } = await adminClient().from('availability_slots').update({ is_booked: true }).eq('id', slotId)
      if (error) throw new Error(error.message)
    }

    it('excludes a listing whose only slot that day is booked', async () => {
      const location = uniqueLocation('booked')
      const listing = await manilaListing(location)
      const day = dayAhead(21)
      const slot = await createSlot(seller.client, listing.id, manila(day, '07:00'))
      await seedBooking({
        listing_id: listing.id,
        buyer_id: buyer.user.id,
        slot_id: slot.id,
        status: 'confirmed',
      })
      await markBooked(slot.id)

      const result = await searchListings({ location, date: isoDate(day) })
      expect(result.data).toEqual([])
      expect(result.pagination.total).toBe(0)
    })

    it('excludes a listing whose only slot starts at the midnight ending that day', async () => {
      const location = uniqueLocation('next-day')
      const listing = await manilaListing(location)
      const day = dayAhead(22)
      await createSlot(seller.client, listing.id, manila(nextDay(day), '00:00'))

      const result = await searchListings({ location, date: isoDate(day) })
      expect(result.data).toEqual([])
    })

    it('excludes a listing whose only slot is at 23:30 the previous day', async () => {
      const location = uniqueLocation('prev-day')
      const listing = await manilaListing(location)
      const day = dayAhead(26)
      await createSlot(seller.client, listing.id, manila(previousDay(day), '23:30'))

      const result = await searchListings({ location, date: isoDate(day) })
      expect(result.data).toEqual([])
    })

    it('includes a listing with a slot at the midnight starting the day', async () => {
      const location = uniqueLocation('midnight')
      const listing = await manilaListing(location)
      const day = dayAhead(23)
      await createSlot(seller.client, listing.id, manila(day, '00:00'))

      const result = await searchListings({ location, date: isoDate(day) })
      expect(result.data.map((l) => l.id)).toEqual([listing.id])
    })

    it('finds a slot west of UTC under its date at the venue, not its UTC date', async () => {
      const location = uniqueLocation('west')
      const listing = await listingAt(location, { time_zone: 'America/New_York' })
      const day = dayAhead(28)
      // 02:00 UTC on the day after is the evening of this day in New York
      await createSlot(seller.client, listing.id, new Date(nextDay(day).getTime() + 2 * HOUR_MS))

      const venueDay = await searchListings({ location, date: isoDate(day) })
      expect(venueDay.data.map((l) => l.id)).toEqual([listing.id])
      const utcDay = await searchListings({ location, date: isoDate(nextDay(day)) })
      expect(utcDay.data).toEqual([])
    })

    it('returns a listing once, counted once, when it has two free slots that day', async () => {
      const location = uniqueLocation('two-slots')
      const listing = await manilaListing(location)
      const day = dayAhead(24)
      // The first is on the previous day in UTC
      await createSlot(seller.client, listing.id, manila(day, '07:00'))
      await createSlot(seller.client, listing.id, manila(day, '15:00'))

      const result = await searchListings({ location, date: isoDate(day) })
      expect(result.data.map((l) => l.id)).toEqual([listing.id])
      expect(result.pagination.total).toBe(1)
    })
  })

  describe('date filter, slots the listing page does not show', () => {
    const created: string[] = []

    // Slots go with their listing
    afterEach(async () => {
      const { error } = await adminClient().from('listings').delete().in('id', created.splice(0))
      if (error) throw new Error(error.message)
    })

    /**
     * A listing in a zone where it is now between 12:00 and 13:00, with one free
     * slot the given number of hours from now. An hour either way is then the
     * same day at the venue, whenever the test runs.
     */
    async function listingWithSlotFromNow(location: string, hours: number) {
      const now = new Date()
      const offset = 12 - now.getUTCHours()
      // Etc zones are named with the opposite sign: Etc/GMT-8 is UTC+8
      const timeZone = offset > 0 ? `Etc/GMT-${offset}` : `Etc/GMT+${-offset}`
      const listing = await listingAt(location, { time_zone: timeZone })
      created.push(listing.id)
      const start = new Date(now.getTime() + hours * HOUR_MS)
      await createSlot(seller.client, listing.id, start, new Date(start.getTime() + HOUR_MS / 2))
      return { id: listing.id, date: toLocalDate(now, timeZone), slotDate: toLocalDate(start, timeZone) }
    }

    it('excludes a listing whose only free slot today at the venue has started', async () => {
      const location = uniqueLocation('started')
      const { date, slotDate } = await listingWithSlotFromNow(location, -1)
      expect(slotDate).toBe(date)

      const result = await searchListings({ location, date })
      expect(result.data).toEqual([])
      expect(result.pagination.total).toBe(0)
    })

    it('includes a listing with a free slot later today at the venue', async () => {
      const location = uniqueLocation('later')
      const { id, date, slotDate } = await listingWithSlotFromNow(location, 1)
      expect(slotDate).toBe(date)

      const result = await searchListings({ location, date })
      expect(result.data.map((l) => l.id)).toEqual([id])
    })

    // The listing page shows slots up to 30 days ahead
    it('includes a listing whose slot is just inside the booking window', async () => {
      const location = uniqueLocation('window-in')
      const { id, slotDate } = await listingWithSlotFromNow(location, 30 * 24 - 1)

      const result = await searchListings({ location, date: slotDate })
      expect(result.data.map((l) => l.id)).toEqual([id])
      expect((await getListingDetail(id))?.available_slots).toHaveLength(1)
    })

    it('excludes a listing whose slot is just past the booking window', async () => {
      const location = uniqueLocation('window-out')
      const { id, slotDate } = await listingWithSlotFromNow(location, 30 * 24 + 1)

      const result = await searchListings({ location, date: slotDate })
      expect(result.data).toEqual([])
      expect(result.pagination.total).toBe(0)
      expect((await getListingDetail(id))?.available_slots).toEqual([])
    })
  })

  describe('ratings', () => {
    it('averages the reviews of a listing and counts them', async () => {
      const location = uniqueLocation('rated')
      const listing = await listingAt(location)
      const admin = adminClient()
      for (const rating of [4, 5]) {
        const slot = await createSlot(seller.client, listing.id, new Date(Date.now() + (rating + 30) * DAY_MS))
        const booking = await seedBooking({
          listing_id: listing.id,
          buyer_id: buyer.user.id,
          slot_id: slot.id,
          status: 'completed',
        })
        const { error } = await admin
          .from('reviews')
          .insert({ booking_id: booking.id, reviewer_id: buyer.user.id, rating })
        if (error) throw new Error(error.message)
      }

      const result = await searchListings({ location, sort: 'rating_desc' })
      expect(result.data).toHaveLength(1)
      expect(result.data[0]).toMatchObject({ id: listing.id, avg_rating: 4.5, review_count: 2 })
    })
  })

  describe('who is searching', () => {
    it('gives a signed-in buyer the same results as a signed-out visitor', async () => {
      const location = uniqueLocation('same')
      const day = dayAhead(25)
      const open = await listingAt(location)
      await createSlot(seller.client, open.id, new Date(day.getTime() + 9 * HOUR_MS))
      // The buyer can also read this unpublished listing and its slot (they booked it).
      const draft = await listingAt(location, { status: 'draft' })
      const draftSlot = await createSlot(seller.client, draft.id, new Date(day.getTime() + 9 * HOUR_MS))
      await seedBooking({
        listing_id: draft.id,
        buyer_id: buyer.user.id,
        slot_id: draftSlot.id,
        status: 'confirmed',
      })
      // A published listing the buyer booked, with its other slot still free.
      const booked = await listingAt(location)
      const bookedSlot = await createSlot(seller.client, booked.id, new Date(day.getTime() + 9 * HOUR_MS))
      await createSlot(seller.client, booked.id, new Date(day.getTime() + 14 * HOUR_MS))
      await seedBooking({
        listing_id: booked.id,
        buyer_id: buyer.user.id,
        slot_id: bookedSlot.id,
        status: 'confirmed',
      })

      const params = { location, sort: 'price_asc' as const }
      const withDate = { ...params, date: isoDate(day) }

      server.client = anonClient()
      const anonAll = await searchListings(params)
      const anonDated = await searchListings(withDate)
      server.client = buyer.client
      const buyerAll = await searchListings(params)
      const buyerDated = await searchListings(withDate)
      server.client = anonClient()

      expect(buyerAll).toEqual(anonAll)
      expect(buyerDated).toEqual(anonDated)
      expect(anonAll.data.map((l) => l.id).sort()).toEqual([open.id, booked.id].sort())
      expect(anonDated.data.map((l) => l.id).sort()).toEqual([open.id, booked.id].sort())
    })
  })
})
