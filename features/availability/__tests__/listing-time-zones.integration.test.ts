import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { adminClient, createListing, createSlot, signUpUser } from '@/tests/helpers/supabase'

const DAY_MS = 24 * 60 * 60 * 1000

/** The UTC date `days` from now, as `YYYY-MM-DD`. */
function utcDate(days: number): string {
  return new Date(Date.now() + days * DAY_MS).toISOString().slice(0, 10)
}

// 23:00 UTC is 7:00 AM on the next day in Manila.
const slotDate = utcDate(30)
const nextDate = utcDate(31)
const slotStart = new Date(`${slotDate}T23:00:00Z`)

describe('listing time zones', () => {
  const admin = adminClient()
  let seller: Awaited<ReturnType<typeof signUpUser>>

  async function addListing(overrides: Record<string, unknown> = {}): Promise<string> {
    const { id } = await createListing(seller.client, seller.user.id, overrides)
    return id
  }

  async function readListing(id: string) {
    const { data, error } = await admin
      .from('listings')
      .select('title, time_zone')
      .eq('id', id)
      .single()
    if (error) throw new Error(`readListing failed: ${error.message}`)
    return data
  }

  async function readLocalDate(slotId: string): Promise<string> {
    const { data, error } = await admin
      .from('availability_slots')
      .select('local_date')
      .eq('id', slotId)
      .single()
    if (error) throw new Error(`readLocalDate failed: ${error.message}`)
    return data.local_date
  }

  beforeAll(async () => {
    seller = await signUpUser('time-zones-seller')
  })

  afterEach(async () => {
    // Deleting a listing deletes its slots.
    const { error } = await admin.from('listings').delete().eq('seller_id', seller.user.id)
    if (error) throw new Error(`deleting listings failed: ${error.message}`)
  })

  describe('local_date', () => {
    it('is the date in Manila on a listing that uses the default zone', async () => {
      const listingId = await addListing()
      const slot = await createSlot(seller.client, listingId, slotStart)

      expect((await readListing(listingId)).time_zone).toBe('Asia/Manila')
      expect(await readLocalDate(slot.id)).toBe(nextDate)
    })

    it('is the UTC date for the same instant on a UTC listing', async () => {
      const listingId = await addListing({ time_zone: 'UTC' })
      const slot = await createSlot(seller.client, listingId, slotStart)

      expect(await readLocalDate(slot.id)).toBe(slotDate)
    })

    it('follows the start time when it is changed', async () => {
      const listingId = await addListing()
      const slot = await createSlot(seller.client, listingId, slotStart)

      // 15:00 UTC is 11:00 PM on the same day in Manila.
      const { error } = await admin
        .from('availability_slots')
        .update({ start_time: `${slotDate}T15:00:00Z` })
        .eq('id', slot.id)

      expect(error).toBeNull()
      expect(await readLocalDate(slot.id)).toBe(slotDate)
    })

    it('cannot be supplied by a seller', async () => {
      const listingId = await addListing()
      const { error } = await seller.client.from('availability_slots').insert({
        listing_id: listingId,
        start_time: slotStart.toISOString(),
        end_time: new Date(slotStart.getTime() + 60 * 60 * 1000).toISOString(),
        local_date: slotDate,
      })

      expect(error?.code).toBe('42501')
    })
  })

  describe('time_zone', () => {
    it('can be changed while the listing has no slots', async () => {
      const listingId = await addListing()
      const { error } = await seller.client
        .from('listings')
        .update({ time_zone: 'America/New_York' })
        .eq('id', listingId)

      expect(error).toBeNull()
      expect((await readListing(listingId)).time_zone).toBe('America/New_York')
    })

    it('cannot be changed once the listing has a slot', async () => {
      const listingId = await addListing()
      await createSlot(seller.client, listingId, slotStart)
      const { error } = await seller.client
        .from('listings')
        .update({ time_zone: 'America/New_York' })
        .eq('id', listingId)

      expect(error?.code).toBe('LST01')
      expect((await readListing(listingId)).time_zone).toBe('Asia/Manila')
    })

    it('does not block other edits to a listing with a slot', async () => {
      const listingId = await addListing()
      await createSlot(seller.client, listingId, slotStart)

      const titleOnly = await seller.client
        .from('listings')
        .update({ title: 'New title' })
        .eq('id', listingId)
      expect(titleOnly.error).toBeNull()

      // The edit form sends every field, so the same zone must be accepted.
      const sameZone = await seller.client
        .from('listings')
        .update({ title: 'Newer title', time_zone: 'Asia/Manila' })
        .eq('id', listingId)
      expect(sameZone.error).toBeNull()

      expect((await readListing(listingId)).title).toBe('Newer title')
    })

    // Postgres knows posix/Asia/Manila and Factory, but Intl rejects them.
    it.each(['Not/AZone', 'posix/Asia/Manila', 'Factory'])('cannot be %s', async (timeZone) => {
      const inserted = await seller.client
        .from('listings')
        .insert({
          seller_id: seller.user.id,
          title: 'Refused zone',
          category: 'photography-studio',
          price_cents: 5000,
          location: 'Test City',
          time_zone: timeZone,
        })
      expect(inserted.error?.code).toBe('22023')

      const listingId = await addListing()
      const updated = await seller.client
        .from('listings')
        .update({ time_zone: timeZone })
        .eq('id', listingId)
      expect(updated.error?.code).toBe('22023')
      expect((await readListing(listingId)).time_zone).toBe('Asia/Manila')
    })
  })
})
