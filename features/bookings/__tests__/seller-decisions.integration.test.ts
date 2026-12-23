import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import {
  adminClient,
  anonClient,
  createListing,
  createSlot,
  seedBooking,
  signUpUser,
} from '@/tests/helpers/supabase'

/**
 * accept_booking(), decline_booking() and the reason cancel_booking() records.
 *
 * Unanswered requests past their deadline are seeded right before the call
 * under test, because run_booking_lifecycle() also runs from pg_cron and
 * cancels them.
 */

const MINUTE_MS = 60 * 1000
const HOUR = 60
const DAY = 24 * HOUR
const admin = adminClient()

type SeedFields = Partial<Parameters<typeof seedBooking>[0]>
type Decision = 'accept_booking' | 'decline_booking' | 'cancel_booking'

let seller: { client: SupabaseClient; user: User }
let otherSeller: { client: SupabaseClient; user: User }
let buyer: { client: SupabaseClient; user: User }

beforeAll(async () => {
  seller = await signUpUser('sd-seller')
  otherSeller = await signUpUser('sd-other-seller')
  buyer = await signUpUser('sd-buyer')
  await createListing(otherSeller.client, otherSeller.user.id)
})

afterAll(async () => {
  const users = [seller, otherSeller, buyer].filter(Boolean)
  // Bookings reference profiles and listings without a cascade, so they must
  // go first or deleting the users fails.
  await admin
    .from('bookings')
    .delete()
    .in('buyer_id', users.map(({ user }) => user.id))
  for (const { user } of users) {
    await admin.auth.admin.deleteUser(user.id)
  }
})

/** ISO timestamp this many minutes from now; negative is in the past. */
function at(minutes: number): string {
  return new Date(Date.now() + minutes * MINUTE_MS).toISOString()
}

/** A pending request with a card hold, on its own listing. */
async function givenHeldRequest(fields: SeedFields = {}) {
  const listing = await createListing(seller.client, seller.user.id)
  const slot = await createSlot(seller.client, listing.id, new Date(at(20 * DAY)))
  const paymentIntentId = `pi_test_${randomUUID()}`
  const { id } = await seedBooking({
    listing_id: listing.id,
    buyer_id: buyer.user.id,
    slot_id: slot.id,
    stripe_payment_intent_id: paymentIntentId,
    capture_method: 'manual',
    authorized_at: at(-HOUR),
    respond_by: at(4 * DAY),
    ...fields,
  })
  return { id, listingId: listing.id, paymentIntentId }
}

/** Moves a booking's slot so it starts this many minutes from now (negative: started). */
async function moveSlotStart(bookingId: string, minutes: number) {
  const { slot_id: slotId } = await readBooking(bookingId)
  const start = new Date(Date.now() + minutes * MINUTE_MS)
  const { error } = await admin
    .from('availability_slots')
    .update({
      start_time: start.toISOString(),
      end_time: new Date(start.getTime() + 2 * HOUR * MINUTE_MS).toISOString(),
    })
    .eq('id', slotId)
  if (error) throw new Error(`moveSlotStart failed: ${error.message}`)
}

function decide(client: SupabaseClient, decision: Decision, id: string) {
  return client.rpc(decision, { p_booking_id: id })
}

async function readBooking(id: string) {
  const { data, error } = await admin
    .from('bookings')
    .select('*')
    .eq('id', id)
    .single()
  if (error) throw new Error(`readBooking failed: ${error.message}`)
  return data
}

describe('accept_booking', () => {
  it('records the acceptance and returns the payment intent', async () => {
    const { id, paymentIntentId } = await givenHeldRequest()

    const { data, error } = await decide(seller.client, 'accept_booking', id)

    expect(error).toBeNull()
    expect(data).toEqual({ stripe_payment_intent_id: paymentIntentId })
    expect(await readBooking(id)).toMatchObject({
      status: 'pending',
      accepted_at: expect.any(String),
      confirmed_at: null,
      cancel_reason: null,
    })
  })

  it('succeeds again and keeps the first accepted_at', async () => {
    const { id, paymentIntentId } = await givenHeldRequest()
    await decide(seller.client, 'accept_booking', id)
    const afterFirst = await readBooking(id)
    expect(afterFirst.accepted_at).not.toBeNull()

    const { data, error } = await decide(seller.client, 'accept_booking', id)

    expect(error).toBeNull()
    expect(data).toEqual({ stripe_payment_intent_id: paymentIntentId })
    expect(await readBooking(id)).toEqual(afterFirst)
  })

  it('refuses once respond_by has passed (BKC06)', async () => {
    const { id } = await givenHeldRequest({ respond_by: at(-1) })

    const { error } = await decide(seller.client, 'accept_booking', id)

    expect(error?.code).toBe('BKC06')
    expect((await readBooking(id)).accepted_at).toBeNull()
  })

  it('succeeds after respond_by when already accepted', async () => {
    const { id, paymentIntentId } = await givenHeldRequest({
      respond_by: at(-1),
      accepted_at: at(-2),
    })

    const { data, error } = await decide(seller.client, 'accept_booking', id)

    expect(error).toBeNull()
    expect(data).toEqual({ stripe_payment_intent_id: paymentIntentId })
  })
})

describe('accept_booking once the slot has started', () => {
  it('refuses a retry of an accepted, unpaid request (BKC05) and changes nothing', async () => {
    const { id } = await givenHeldRequest({ respond_by: at(-2 * HOUR), accepted_at: at(-3 * HOUR) })
    await moveSlotStart(id, -1)
    const before = await readBooking(id)

    const { data, error } = await decide(seller.client, 'accept_booking', id)

    expect(error?.code).toBe('BKC05')
    expect(data).toBeNull()
    expect(await readBooking(id)).toEqual(before)
  })

  it('still retries after respond_by while the slot has not started', async () => {
    const { id, paymentIntentId } = await givenHeldRequest({
      respond_by: at(-2 * HOUR),
      accepted_at: at(-3 * HOUR),
    })
    await moveSlotStart(id, 30)

    const { data, error } = await decide(seller.client, 'accept_booking', id)

    expect(error).toBeNull()
    expect(data).toEqual({ stripe_payment_intent_id: paymentIntentId })
  })

  it('gives a first accept after respond_by BKC06, even though the slot has started', async () => {
    const { id } = await givenHeldRequest({ respond_by: at(-2 * HOUR) })
    await moveSlotStart(id, -1)

    const { error } = await decide(seller.client, 'accept_booking', id)

    expect(error?.code).toBe('BKC06')
    expect((await readBooking(id)).accepted_at).toBeNull()
  })

  it('refuses a first accept before respond_by once the slot has started (BKC05)', async () => {
    // respond_by is normally never after the slot start; here it is.
    const { id } = await givenHeldRequest({ respond_by: at(HOUR) })
    await moveSlotStart(id, -1)

    const { error } = await decide(seller.client, 'accept_booking', id)

    expect(error?.code).toBe('BKC05')
    expect((await readBooking(id)).accepted_at).toBeNull()
  })
})

describe('decline_booking', () => {
  it.each([
    ['before the deadline', 4 * DAY],
    ['after the deadline', -1],
  ])('cancels the request as declined %s', async (_, respondBy) => {
    const { id, paymentIntentId } = await givenHeldRequest({
      respond_by: at(respondBy),
    })

    const { data, error } = await decide(seller.client, 'decline_booking', id)

    expect(error).toBeNull()
    expect(data).toEqual({ stripe_payment_intent_id: paymentIntentId })
    expect(await readBooking(id)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'declined',
      accepted_at: null,
    })
  })

  it('refuses after the request was accepted (BKC04)', async () => {
    const { id } = await givenHeldRequest()
    await decide(seller.client, 'accept_booking', id)

    const { error } = await decide(seller.client, 'decline_booking', id)

    expect(error?.code).toBe('BKC04')
    expect((await readBooking(id)).status).toBe('pending')
  })
})

describe.each(['accept_booking', 'decline_booking'] as const)('%s guards', (decision) => {
  it.each<[string, SeedFields]>([
    ['a request without a hold', { authorized_at: undefined, respond_by: undefined }],
    // On a request-to-book listing: the booking decides, not the listing.
    ['a booking charged at checkout', { capture_method: 'automatic' }],
    ['a cancelled request', { status: 'cancelled', cancel_reason: 'buyer_cancelled' }],
    ['a confirmed request', { status: 'confirmed', accepted_at: at(-1) }],
  ])('refuses %s (BKC04)', async (_, fields) => {
    const { id } = await givenHeldRequest(fields)
    const before = await readBooking(id)

    const { error } = await decide(seller.client, decision, id)

    expect(error?.code).toBe('BKC04')
    expect(await readBooking(id)).toEqual(before)
  })

  it('still works after the listing switches to instant', async () => {
    const { id, listingId } = await givenHeldRequest()
    const { error: switchError } = await seller.client
      .from('listings')
      .update({ booking_mode: 'instant' })
      .eq('id', listingId)
    expect(switchError).toBeNull()

    const { error } = await decide(seller.client, decision, id)

    expect(error).toBeNull()
  })

  it('refuses the buyer and an unrelated seller (BKC03)', async () => {
    const { id } = await givenHeldRequest()
    const before = await readBooking(id)

    for (const { client } of [buyer, otherSeller]) {
      const { error } = await decide(client, decision, id)
      expect(error?.code).toBe('BKC03')
    }

    expect(await readBooking(id)).toEqual(before)
  })

  it('refuses a missing booking (BKC02)', async () => {
    const { error } = await decide(seller.client, decision, randomUUID())

    expect(error?.code).toBe('BKC02')
  })
})

describe('execute grants', () => {
  // The grants stop these callers before the functions' own BKC01 check.
  describe.each(['accept_booking', 'decline_booking', 'cancel_booking'] as const)(
    '%s',
    (decision) => {
      it.each([
        ['a signed-out caller', anonClient()],
        ['the service role', admin],
      ])('refuses %s', async (_, client) => {
        const { id } = await givenHeldRequest()

        const { error } = await decide(client, decision, id)

        expect(error?.code).toBe('42501')
        expect((await readBooking(id)).status).toBe('pending')
      })
    },
  )

  it('lock_request_for_seller cannot be called directly, even by the seller', async () => {
    const { id } = await givenHeldRequest()

    const { error } = await seller.client.rpc('lock_request_for_seller', {
      p_booking_id: id,
    })

    expect(error?.code).toBe('42501')
  })
})

describe('card hold deadline', () => {
  it.each(['authorized_at', 'respond_by'])(
    'a booking cannot lose only its %s',
    async (column) => {
      const { id } = await givenHeldRequest()

      const { error } = await admin
        .from('bookings')
        .update({ [column]: null })
        .eq('id', id)

      expect(error?.code).toBe('23514')
      expect(error?.message).toContain('bookings_hold_has_deadline')
    },
  )
})

describe('cancel_booking', () => {
  it.each([
    ['buyer', 'buyer_cancelled'],
    ['seller', 'seller_cancelled'],
  ] as const)('records why when the %s cancels', async (role, reason) => {
    const { id, paymentIntentId } = await givenHeldRequest()
    const { client } = role === 'buyer' ? buyer : seller

    const { data, error } = await decide(client, 'cancel_booking', id)

    expect(error).toBeNull()
    expect(data).toEqual({
      previous_status: 'pending',
      stripe_payment_intent_id: paymentIntentId,
      cancelled_by: role,
    })
    expect(await readBooking(id)).toMatchObject({
      status: 'cancelled',
      cancel_reason: reason,
    })
  })

  it('records buyer_cancelled when the caller is both buyer and seller', async () => {
    const { id } = await givenHeldRequest({ buyer_id: seller.user.id })

    const { data, error } = await decide(seller.client, 'cancel_booking', id)

    expect(error).toBeNull()
    expect(data).toMatchObject({ cancelled_by: 'buyer' })
    expect((await readBooking(id)).cancel_reason).toBe('buyer_cancelled')
  })

  describe('with the status the caller saw', () => {
    async function givenConfirmedBooking() {
      const { id } = await givenHeldRequest({ status: 'confirmed', accepted_at: at(-1) })
      const { slot_id: slotId } = await readBooking(id)
      const { error } = await admin
        .from('availability_slots')
        .update({ is_booked: true })
        .eq('id', slotId)
      if (error) throw new Error(`booking the slot failed: ${error.message}`)
      return { id, slotId: slotId as string }
    }

    async function readSlot(id: string) {
      const { data, error } = await admin
        .from('availability_slots')
        .select('*')
        .eq('id', id)
        .single()
      if (error) throw new Error(`readSlot failed: ${error.message}`)
      return data
    }

    function cancel(client: SupabaseClient, id: string, expected: string | null) {
      return client.rpc('cancel_booking', { p_booking_id: id, p_expected_status: expected })
    }

    it.each(['buyer', 'seller'] as const)(
      'refuses the %s who saw pending once the booking is confirmed (BKC07)',
      async (role) => {
        const { id, slotId } = await givenConfirmedBooking()
        const before = { booking: await readBooking(id), slot: await readSlot(slotId) }

        const { error } = await cancel((role === 'buyer' ? buyer : seller).client, id, 'pending')

        expect(error?.code).toBe('BKC07')
        expect({ booking: await readBooking(id), slot: await readSlot(slotId) }).toEqual(before)
      },
    )

    it.each(['confirmed', null])(
      'cancels a confirmed booking and frees its slot when told %s',
      async (expected) => {
        const { id, slotId } = await givenConfirmedBooking()

        const { data, error } = await cancel(buyer.client, id, expected)

        expect(error).toBeNull()
        expect(data).toMatchObject({ previous_status: 'confirmed', cancelled_by: 'buyer' })
        expect((await readBooking(id)).status).toBe('cancelled')
        expect((await readSlot(slotId)).is_booked).toBe(false)
      },
    )

    it('cancels a pending booking when told pending', async () => {
      const { id } = await givenHeldRequest()

      const { data, error } = await cancel(buyer.client, id, 'pending')

      expect(error).toBeNull()
      expect(data).toMatchObject({ previous_status: 'pending' })
    })

    // A second overload would make the call without a status ambiguous (PGRST203).
    it('can still be called without a status, so only one function exists', async () => {
      const { id } = await givenConfirmedBooking()

      const { data, error } = await decide(buyer.client, 'cancel_booking', id)

      expect(error).toBeNull()
      expect(data).toMatchObject({ previous_status: 'confirmed' })
    })

    it('refuses a stranger before comparing statuses (BKC03)', async () => {
      const { id } = await givenConfirmedBooking()

      const { error } = await cancel(otherSeller.client, id, 'pending')

      expect(error?.code).toBe('BKC03')
    })

    it('refuses a signed-out caller', async () => {
      const { id } = await givenConfirmedBooking()

      const { error } = await cancel(anonClient(), id, 'confirmed')

      expect(error?.code).toBe('42501')
      expect((await readBooking(id)).status).toBe('confirmed')
    })
  })
})

describe('races', () => {
  const ROUNDS = 5

  it('accept against cancel always ends cancelled', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await givenHeldRequest()

      const [accepted, cancelled] = await Promise.all([
        decide(seller.client, 'accept_booking', id),
        decide(buyer.client, 'cancel_booking', id),
      ])

      // An accepted request can still be cancelled, so cancel wins either way.
      expect(cancelled.error).toBeNull()
      expect([undefined, 'BKC04']).toContain(accepted.error?.code)
      const booking = await readBooking(id)
      expect(booking).toMatchObject({
        status: 'cancelled',
        cancel_reason: 'buyer_cancelled',
      })
      expect(booking.accepted_at !== null).toBe(accepted.error === null)
    }
  })

  it('accept against decline lets exactly one through', async () => {
    for (let round = 0; round < ROUNDS; round++) {
      const { id } = await givenHeldRequest()

      const [accepted, declined] = await Promise.all([
        decide(seller.client, 'accept_booking', id),
        decide(seller.client, 'decline_booking', id),
      ])

      const codes = [accepted.error?.code, declined.error?.code]
      expect(codes.filter((code) => code === 'BKC04')).toHaveLength(1)
      expect(codes.filter((code) => code === undefined)).toHaveLength(1)
      expect(await readBooking(id)).toMatchObject(
        accepted.error === null
          ? { status: 'pending', accepted_at: expect.any(String), cancel_reason: null }
          : { status: 'cancelled', accepted_at: null, cancel_reason: 'declined' },
      )
    }
  })
})
