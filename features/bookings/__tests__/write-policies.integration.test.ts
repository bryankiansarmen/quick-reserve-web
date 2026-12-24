import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import {
  adminClient,
  anonClient,
  createListing,
  createSlot,
  seedBooking,
  signUpUser,
} from '@/tests/helpers/supabase'

/**
 * What a signed-in user can and cannot write by calling Supabase directly,
 * bypassing the app's route handlers.
 */

const createdUserIds: string[] = []

afterAll(async () => {
  const admin = adminClient()
  // Bookings reference profiles and listings without a cascade, so they must
  // go first or deleting the users fails.
  await admin.from('bookings').delete().in('buyer_id', createdUserIds)
  for (const id of createdUserIds) {
    await admin.auth.admin.deleteUser(id)
  }
})

async function newUser(tag: string) {
  const created = await signUpUser(tag)
  createdUserIds.push(created.user.id)
  return created
}

/** A seller with one listing (5000 cents) and slot, plus a buyer. */
async function marketplace(listingOverrides: Record<string, unknown> = {}) {
  const { client: sellerClient, user: seller } = await newUser('wp-seller')
  const { client: buyerClient, user: buyer } = await newUser('wp-buyer')
  const listing = await createListing(sellerClient, seller.id, listingOverrides)
  const slot = await createSlot(sellerClient, listing.id)
  const booking = {
    listing_id: listing.id,
    buyer_id: buyer.id,
    slot_id: slot.id,
    status: 'pending' as const,
    amount_cents: listing.price_cents,
    capture_method:
      listingOverrides.booking_mode === 'instant'
        ? ('automatic' as const)
        : ('manual' as const),
  }
  return { sellerClient, seller, buyerClient, booking }
}

describe('bookings INSERT by a buyer', () => {
  it('buyer cannot insert a completed booking', async () => {
    const { buyerClient, booking } = await marketplace()

    const { error } = await buyerClient
      .from('bookings')
      .insert({ ...booking, status: 'completed' })

    expect(error?.code).toBe('42501')
  })

  it('buyer cannot insert at the wrong price', async () => {
    const { buyerClient, booking } = await marketplace()

    const { error } = await buyerClient
      .from('bookings')
      .insert({ ...booking, amount_cents: 1 })

    expect(error?.code).toBe('42501')
  })

  it('buyer cannot book a draft listing', async () => {
    const { buyerClient, booking } = await marketplace({ status: 'draft' })

    const { error } = await buyerClient.from('bookings').insert(booking)

    expect(error?.code).toBe('42501')
  })

  it('buyer cannot pair a slot with another listing', async () => {
    const { sellerClient, seller, buyerClient, booking } = await marketplace()
    const otherListing = await createListing(sellerClient, seller.id)

    const { error } = await buyerClient
      .from('bookings')
      .insert({ ...booking, listing_id: otherListing.id })

    expect(error?.code).toBe('42501')
  })

  it('buyer cannot book a slot that has already started', async () => {
    const { sellerClient, buyerClient, booking } = await marketplace()
    // Ends in the past too, so that it does not overlap the default slot.
    const startedSlot = await createSlot(
      sellerClient,
      booking.listing_id,
      new Date(Date.now() - 2 * 60 * 60 * 1000),
    )

    const { error } = await buyerClient
      .from('bookings')
      .insert({ ...booking, slot_id: startedSlot.id })

    expect(error?.code).toBe('42501')
  })

  it('buyer can insert a pending booking at the listed price', async () => {
    const { buyerClient, booking } = await marketplace()

    const { error } = await buyerClient.from('bookings').insert(booking)

    expect(error).toBeNull()
  })
})

// Status changes go through accept_booking(), decline_booking() and
// cancel_booking(), which are SECURITY DEFINER.
describe.each(['sellerClient', 'buyerClient'] as const)(
  'bookings UPDATE by %s',
  (role) => {
    it('cannot change amount_cents', async () => {
      const { booking, ...clients } = await marketplace()
      const { id } = await seedBooking(booking)

      const { error } = await clients[role]
        .from('bookings')
        .update({ amount_cents: 1 })
        .eq('id', id)

      expect(error?.code).toBe('42501')
    })

    it.each([
      ['request', 'confirmed'],
      ['request', 'cancelled'],
      ['request', 'completed'],
      ['instant', 'confirmed'],
    ])('cannot move a pending %s booking to %s', async (booking_mode, status) => {
      const { booking, ...clients } = await marketplace({ booking_mode })
      const { id } = await seedBooking(booking)

      const { error } = await clients[role]
        .from('bookings')
        .update({ status })
        .eq('id', id)

      expect(error?.code).toBe('42501')
    })
  },
)

describe('bookings.confirmed_at', () => {
  const confirmed_at = new Date().toISOString()

  it('buyer cannot insert a booking with confirmed_at', async () => {
    const { buyerClient, booking } = await marketplace()

    const { error } = await buyerClient
      .from('bookings')
      .insert({ ...booking, confirmed_at })

    expect(error?.code).toBe('42501')
  })

  it.each(['buyerClient', 'sellerClient'] as const)(
    '%s cannot update confirmed_at',
    async (role) => {
      const { booking, ...clients } = await marketplace()
      const { id } = await seedBooking(booking)

      const { error } = await clients[role]
        .from('bookings')
        .update({ confirmed_at })
        .eq('id', id)

      expect(error?.code).toBe('42501')
    },
  )
})

describe('profiles roles', () => {
  it('user cannot add admin to own roles', async () => {
    const { client, user } = await newUser('wp-admin')

    const { error } = await client
      .from('profiles')
      .update({ roles: ['buyer', 'admin'] })
      .eq('id', user.id)

    expect(error?.code).toBe('42501')
  })

  it('user can still add seller', async () => {
    const { client, user } = await newUser('wp-optin')

    const { data, error } = await client
      .from('profiles')
      .update({ roles: ['buyer', 'seller'] })
      .eq('id', user.id)
      .select('roles')
      .single()

    expect(error).toBeNull()
    expect(data?.roles).toEqual(['buyer', 'seller'])
  })
})

describe('listing-images storage', () => {
  it("user cannot upload to another user's storage folder", async () => {
    const { client, user } = await newUser('wp-uploader')
    const { user: victim } = await newUser('wp-victim')
    const image = new Blob(['x'], { type: 'image/png' })
    const paths = [`${user.id}/a.png`, `${victim.id}/a.png`]
    const bucket = client.storage.from('listing-images')

    const own = await bucket.upload(paths[0], image, { contentType: 'image/png' })
    const foreign = await bucket.upload(paths[1], image, { contentType: 'image/png' })
    await adminClient().storage.from('listing-images').remove(paths)

    // The own-folder upload proves the refusal is about the folder.
    expect(own.error).toBeNull()
    expect(foreign.error).not.toBeNull()
  })
})

describe('table access', () => {
  it.each(['profiles', 'listings', 'reviews'])(
    'a visitor who is not signed in cannot write to %s',
    async (table) => {
      const { error } = await anonClient().from(table).delete().eq('id', randomUUID())
      expect(error?.code).toBe('42501')
    },
  )

  it.each(['profiles', 'listings', 'reviews', 'published_listings_with_rating'])(
    'a visitor who is not signed in can read %s',
    async (table) => {
      const { error } = await anonClient().from(table).select('id').limit(1)
      expect(error).toBeNull()
    },
  )

  it('a signed-in user cannot change or delete reviews', async () => {
    const { client } = await newUser('wp-reviewer')
    const id = randomUUID()

    const update = await client.from('reviews').update({ rating: 1 }).eq('id', id)
    const remove = await client.from('reviews').delete().eq('id', id)

    expect(update.error?.code).toBe('42501')
    expect(remove.error?.code).toBe('42501')
  })
})
