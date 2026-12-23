import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import {
  adminClient,
  createListing,
  createSlot,
  seedBooking,
  signUpUser,
} from '@/tests/helpers/supabase'

/**
 * Card holds for request-to-book bookings: the buyer insert policy,
 * authorize_booking(), release_booking() and the expiry rules.
 *
 * The lifecycle function acts on the whole table and also runs from pg_cron,
 * so these tests assert on their own rows and never on the returned counts.
 */

const MINUTE_MS = 60 * 1000
const HOUR = 60
const DAY = 24 * HOUR
const admin = adminClient()

type SeedFields = Partial<Parameters<typeof seedBooking>[0]>

let seller: { client: SupabaseClient; user: User }
let buyer: { client: SupabaseClient; user: User }

beforeAll(async () => {
  seller = await signUpUser('rh-seller')
  buyer = await signUpUser('rh-buyer')
})

afterAll(async () => {
  const users = [seller, buyer].filter(Boolean)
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

async function givenListingAndSlot(
  mode: 'instant' | 'request',
  slotStartsIn = 20 * DAY,
) {
  const listing = await createListing(seller.client, seller.user.id, {
    booking_mode: mode,
  })
  const slotStart = at(slotStartsIn)
  const slot = await createSlot(seller.client, listing.id, new Date(slotStart))
  return { listingId: listing.id, slotId: slot.id, slotStart }
}

/** A pending manual-capture booking on its own request listing. */
async function givenRequest(fields: SeedFields = {}, slotStartsIn?: number) {
  const { listingId, slotId, slotStart } = await givenListingAndSlot(
    'request',
    slotStartsIn,
  )
  const paymentIntentId = `pi_test_${randomUUID()}`
  const { id } = await seedBooking({
    listing_id: listingId,
    buyer_id: buyer.user.id,
    slot_id: slotId,
    stripe_payment_intent_id: paymentIntentId,
    capture_method: 'manual',
    ...fields,
  })
  return { id, listingId, slotStart, paymentIntentId }
}

async function authorize(paymentIntentId: string, captureBefore: string | null) {
  const { data, error } = await admin.rpc('authorize_booking', {
    p_payment_intent_id: paymentIntentId,
    p_capture_before: captureBefore,
  })
  expect(error).toBeNull()
  return data as {
    outcome: string
    booking_id: string | null
    respond_by: string | null
  }
}

async function release(paymentIntentId: string) {
  const { data, error } = await admin.rpc('release_booking', {
    p_payment_intent_id: paymentIntentId,
  })
  expect(error).toBeNull()
  return data as {
    outcome: string
    booking_id: string | null
    capture_method: string | null
    cancel_reason: string | null
  }
}

async function confirm(paymentIntentId: string) {
  const { data, error } = await admin.rpc('confirm_booking', {
    p_payment_intent_id: paymentIntentId,
  })
  expect(error).toBeNull()
  return data as { outcome: string }
}

async function runLifecycle() {
  const { error } = await admin.rpc('run_booking_lifecycle')
  expect(error).toBeNull()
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

function expectSameTime(actual: string | null, expected: string) {
  expect(actual).not.toBeNull()
  expect(new Date(actual!).getTime()).toBe(new Date(expected).getTime())
}

describe('capture_method on buyer INSERT', () => {
  async function insertAsBuyer(
    mode: 'instant' | 'request',
    fields: Record<string, unknown>,
  ) {
    const { listingId, slotId } = await givenListingAndSlot(mode)
    return buyer.client.from('bookings').insert({
      listing_id: listingId,
      buyer_id: buyer.user.id,
      slot_id: slotId,
      amount_cents: 5000,
      ...fields,
    })
  }

  it.each([
    ['request', 'manual'],
    ['instant', 'automatic'],
  ] as const)('%s listing accepts %s', async (mode, capture_method) => {
    const { error } = await insertAsBuyer(mode, { capture_method })

    expect(error).toBeNull()
  })

  it.each([
    ['request', 'automatic'],
    ['instant', 'manual'],
  ] as const)('%s listing refuses %s', async (mode, capture_method) => {
    const { error } = await insertAsBuyer(mode, { capture_method })

    expect(error?.code).toBe('42501')
  })

  it.each([
    ['authorized_at', at(0)],
    ['respond_by', at(DAY)],
    ['accepted_at', at(0)],
    ['hold_released_at', at(0)],
    ['cancel_reason', 'expired'],
  ])('buyer cannot set %s', async (column, value) => {
    const { error } = await insertAsBuyer('request', {
      capture_method: 'manual',
      [column]: value,
    })

    expect(error?.code).toBe('42501')
  })
})

describe('authorize_booking', () => {
  it('gives the host until two hours before the hold expires', async () => {
    const { id, paymentIntentId } = await givenRequest()
    const captureBefore = at(7 * DAY)

    const result = await authorize(paymentIntentId, captureBefore)

    expect(result).toMatchObject({ outcome: 'authorized', booking_id: id })
    const expected = new Date(
      new Date(captureBefore).getTime() - 2 * HOUR * MINUTE_MS,
    ).toISOString()
    expectSameTime(result.respond_by, expected)
    const booking = await readBooking(id)
    expect(booking).toMatchObject({
      status: 'pending',
      authorized_at: expect.any(String),
      cancel_reason: null,
    })
    expectSameTime(booking.respond_by, expected)
  })

  it('gives the host until the slot starts when that is sooner', async () => {
    const { id, paymentIntentId, slotStart } = await givenRequest({}, DAY)

    const result = await authorize(paymentIntentId, at(7 * DAY))

    expect(result).toMatchObject({ outcome: 'authorized', booking_id: id })
    expectSameTime(result.respond_by, slotStart)
  })

  it('gives the host four days when the hold expiry is unknown', async () => {
    const { paymentIntentId } = await givenRequest()

    const { outcome, respond_by } = await authorize(paymentIntentId, null)

    expect(outcome).toBe('authorized')
    const drift = new Date(respond_by!).getTime() - new Date(at(4 * DAY)).getTime()
    expect(Math.abs(drift)).toBeLessThan(MINUTE_MS)
  })

  it('keeps the first deadline when the event is delivered again', async () => {
    const { id, paymentIntentId } = await givenRequest()
    const first = await authorize(paymentIntentId, at(7 * DAY))
    const afterFirst = await readBooking(id)

    expect(await authorize(paymentIntentId, at(3 * DAY))).toEqual({
      outcome: 'already_authorized',
      booking_id: id,
      respond_by: first.respond_by,
    })

    expect(await readBooking(id)).toEqual(afterFirst)
  })

  it('leaves a cancelled booking alone', async () => {
    const { id, paymentIntentId } = await givenRequest({
      status: 'cancelled',
      cancel_reason: 'buyer_cancelled',
    })
    const before = await readBooking(id)

    expect(await authorize(paymentIntentId, at(7 * DAY))).toEqual({
      outcome: 'cancelled',
      booking_id: id,
      respond_by: null,
    })

    expect(await readBooking(id)).toEqual(before)
  })

  it('cancels a booking whose deadline has already passed', async () => {
    const { id, paymentIntentId } = await givenRequest()

    // Under two hours of hold left, so the deadline is in the past.
    const result = await authorize(paymentIntentId, at(HOUR))

    expect(result).toMatchObject({ outcome: 'cancelled', booking_id: id })
    expect(await readBooking(id)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'expired',
      authorized_at: expect.any(String),
    })
  })

  it.each(['confirmed', 'completed'] as const)(
    'leaves a %s booking alone',
    async (status) => {
      const { id, paymentIntentId } = await givenRequest({ status })
      const before = await readBooking(id)

      expect(await authorize(paymentIntentId, at(7 * DAY))).toMatchObject({
        outcome: 'already_confirmed',
        booking_id: id,
      })

      expect(await readBooking(id)).toEqual(before)
    },
  )

  it('reports not_found for an unknown payment intent', async () => {
    expect(await authorize(`pi_test_${randomUUID()}`, null)).toEqual({
      outcome: 'not_found',
      booking_id: null,
      respond_by: null,
    })
  })
})

describe('release_booking', () => {
  it('cancels a pending booking as expired', async () => {
    const { id, paymentIntentId } = await givenRequest()

    expect(await release(paymentIntentId)).toEqual({
      outcome: 'released',
      booking_id: id,
      capture_method: 'manual',
      cancel_reason: 'expired',
    })

    expect(await readBooking(id)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'expired',
      hold_released_at: expect.any(String),
    })
  })

  it('keeps the reason of a booking that was already cancelled', async () => {
    const { id, paymentIntentId } = await givenRequest({
      status: 'cancelled',
      cancel_reason: 'declined',
    })

    expect(await release(paymentIntentId)).toEqual({
      outcome: 'released',
      booking_id: id,
      capture_method: 'manual',
      cancel_reason: 'declined',
    })

    expect(await readBooking(id)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'declined',
      hold_released_at: expect.any(String),
    })
  })

  it('does not invent a reason for a cancellation that has none', async () => {
    const { id, paymentIntentId } = await givenRequest({ status: 'cancelled' })

    expect(await release(paymentIntentId)).toMatchObject({
      outcome: 'released',
      cancel_reason: null,
    })

    expect((await readBooking(id)).cancel_reason).toBeNull()
  })

  it('changes nothing when called again', async () => {
    const { id, paymentIntentId } = await givenRequest()
    const first = await release(paymentIntentId)
    const afterFirst = await readBooking(id)

    expect(await release(paymentIntentId)).toEqual(first)

    expect(await readBooking(id)).toEqual(afterFirst)
  })

  it.each(['confirmed', 'completed'] as const)(
    'leaves a %s booking alone',
    async (status) => {
      const { id, paymentIntentId } = await givenRequest({ status })
      const before = await readBooking(id)

      expect(await release(paymentIntentId)).toEqual({
        outcome: 'already_confirmed',
        booking_id: id,
        capture_method: 'manual',
        cancel_reason: null,
      })

      expect(await readBooking(id)).toEqual(before)
    },
  )

  it('reports not_found for an unknown payment intent', async () => {
    expect(await release(`pi_test_${randomUUID()}`)).toEqual({
      outcome: 'not_found',
      booking_id: null,
      capture_method: null,
      cancel_reason: null,
    })
  })
})

describe('card holds under concurrency', () => {
  it('records a hold once when the same event arrives in parallel', async () => {
    const { paymentIntentId } = await givenRequest()

    const results = await Promise.all(
      Array.from({ length: 5 }, () => authorize(paymentIntentId, null)),
    )

    expect(results.map(({ outcome }) => outcome).sort()).toEqual([
      ...Array(4).fill('already_authorized'),
      'authorized',
    ])
    expect(new Set(results.map(({ respond_by }) => respond_by)).size).toBe(1)
  })

  it('either confirms or releases when the two race', async () => {
    const requests = await Promise.all(
      Array.from({ length: 5 }, () => givenRequest()),
    )

    await Promise.all(
      requests.map(async ({ id, paymentIntentId }) => {
        const [confirmation, released] = await Promise.all([
          confirm(paymentIntentId),
          release(paymentIntentId),
        ])

        // Whichever ran second must have seen what the first one did.
        const confirmedFirst = confirmation.outcome === 'confirmed'
        expect(confirmation.outcome).toBe(
          confirmedFirst ? 'confirmed' : 'cancelled_before_payment',
        )
        expect(released.outcome).toBe(
          confirmedFirst ? 'already_confirmed' : 'released',
        )
        expect((await readBooking(id)).status).toBe(
          confirmedFirst ? 'confirmed' : 'cancelled',
        )
      }),
    )
  })
})

describe('run_booking_lifecycle: requests', () => {
  const held = { authorized_at: at(-DAY), respond_by: at(-1) }

  it.each<[string, SeedFields]>([
    ['no card was entered within 30 minutes', { created_at: at(-31) }],
    ['the host did not answer in time', held],
    [
      'the host accepted over an hour ago but was never paid',
      { ...held, accepted_at: at(-61) },
    ],
  ])('expires a request when %s', async (_, fields) => {
    const { id } = await givenRequest(fields)

    await runLifecycle()

    expect(await readBooking(id)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'expired',
    })
  })

  const waiting = {
    created_at: at(-31),
    authorized_at: at(-30),
    respond_by: at(DAY),
  }

  it.each<[string, SeedFields]>([
    ['the host still has time to answer', waiting],
    [
      'the host accepted moments ago and the charge is under way',
      { ...held, accepted_at: at(-10) },
    ],
  ])('keeps a request while %s', async (_, fields) => {
    const { id } = await givenRequest(fields)

    await runLifecycle()

    expect(await readBooking(id)).toMatchObject({
      status: 'pending',
      cancel_reason: null,
    })
  })

  it('keeps a held request after its listing switches to instant', async () => {
    const { id, listingId } = await givenRequest(waiting)
    const { error } = await admin
      .from('listings')
      .update({ booking_mode: 'instant' })
      .eq('id', listingId)
    expect(error).toBeNull()

    await runLifecycle()

    expect((await readBooking(id)).status).toBe('pending')
  })
})

describe('execute privileges', () => {
  it.each([
    [
      'authorize_booking',
      { p_payment_intent_id: 'pi_test_forged', p_capture_before: null },
    ],
    ['release_booking', { p_payment_intent_id: 'pi_test_forged' }],
  ])('signed-in user cannot call %s', async (name, args) => {
    const { error } = await buyer.client.rpc(name, args)

    expect(error?.code).toBe('42501')
  })
})
