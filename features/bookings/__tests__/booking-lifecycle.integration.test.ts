import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { SupabaseClient, User } from '@supabase/supabase-js'
import type { BookingStatus } from '@/features/bookings/types'
import {
  adminClient,
  createListing,
  createSlot,
  seedBooking,
  signUpUser,
} from '@/tests/helpers/supabase'

/**
 * confirm_booking() and run_booking_lifecycle().
 *
 * The lifecycle function acts on the whole table and also runs from pg_cron,
 * so these tests assert on their own rows and never on the returned counts.
 */

const MINUTE_MS = 60 * 1000
const admin = adminClient()

let seller: { client: SupabaseClient; user: User }
let buyer: { client: SupabaseClient; user: User }
let otherBuyer: { client: SupabaseClient; user: User }

beforeAll(async () => {
  seller = await signUpUser('lc-seller')
  buyer = await signUpUser('lc-buyer')
  otherBuyer = await signUpUser('lc-other-buyer')
})

afterAll(async () => {
  const users = [seller, buyer, otherBuyer].filter(Boolean)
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

function minutesFromNow(minutes: number): Date {
  return new Date(Date.now() + minutes * MINUTE_MS)
}

/** A booking on its own listing and slot. Defaults: pending, request, future slot. */
async function givenBooking({
  mode = 'request',
  status,
  createdAt,
  authorizedAt,
  respondBy,
  slotStart,
  slotEnd,
  acceptedAt,
  cancelReason,
}: {
  mode?: 'instant' | 'request'
  status?: BookingStatus
  createdAt?: Date
  authorizedAt?: Date
  respondBy?: Date
  slotStart?: Date
  slotEnd?: Date
  acceptedAt?: Date
  cancelReason?: 'buyer_cancelled'
} = {}) {
  const listing = await createListing(seller.client, seller.user.id, {
    booking_mode: mode,
  })
  const slot = await createSlot(seller.client, listing.id, slotStart, slotEnd)
  const paymentIntentId = `pi_test_${randomUUID()}`
  const { id } = await seedBooking({
    listing_id: listing.id,
    buyer_id: buyer.user.id,
    slot_id: slot.id,
    stripe_payment_intent_id: paymentIntentId,
    ...(status && { status }),
    ...(createdAt && { created_at: createdAt.toISOString() }),
    ...(authorizedAt && { authorized_at: authorizedAt.toISOString() }),
    ...(respondBy && { respond_by: respondBy.toISOString() }),
    ...(acceptedAt && { accepted_at: acceptedAt.toISOString() }),
    ...(cancelReason && { cancel_reason: cancelReason }),
  })
  return { id, listingId: listing.id, slotId: slot.id, paymentIntentId }
}

async function confirm(paymentIntentId: string) {
  const { data, error } = await admin.rpc('confirm_booking', {
    p_payment_intent_id: paymentIntentId,
  })
  expect(error).toBeNull()
  return data as { outcome: string; booking_id: string | null }
}

async function runLifecycle() {
  const { data, error } = await admin.rpc('run_booking_lifecycle')
  expect(error).toBeNull()
  expect(data).toEqual({
    expired: expect.any(Number),
    completed: expect.any(Number),
  })
}

async function readBooking(id: string) {
  const { data, error } = await admin
    .from('bookings')
    .select('*, availability_slots(is_booked)')
    .eq('id', id)
    .single()
  if (error) throw new Error(`readBooking failed: ${error.message}`)
  const { availability_slots: slot, ...booking } = data
  return { ...booking, slotBooked: slot.is_booked as boolean }
}

describe('confirm_booking', () => {
  it('confirms a pending booking and books its slot', async () => {
    const { id, paymentIntentId } = await givenBooking()

    expect(await confirm(paymentIntentId)).toEqual({
      outcome: 'confirmed',
      booking_id: id,
    })

    expect(await readBooking(id)).toMatchObject({
      status: 'confirmed',
      confirmed_at: expect.any(String),
      slotBooked: true,
    })
  })

  it('reports already_confirmed on the second call and changes nothing', async () => {
    const { id, paymentIntentId } = await givenBooking()
    await confirm(paymentIntentId)
    const afterFirst = await readBooking(id)

    expect(await confirm(paymentIntentId)).toEqual({
      outcome: 'already_confirmed',
      booking_id: id,
    })

    expect(await readBooking(id)).toEqual(afterFirst)
  })

  it('records the payment for a booking that was confirmed without one', async () => {
    // Sellers could once confirm before payment, so such rows exist.
    const { id, paymentIntentId } = await givenBooking({ status: 'confirmed' })
    expect(await readBooking(id)).toMatchObject({
      status: 'confirmed',
      confirmed_at: null,
      slotBooked: false,
    })

    expect(await confirm(paymentIntentId)).toEqual({
      outcome: 'already_confirmed',
      booking_id: id,
    })

    expect(await readBooking(id)).toMatchObject({
      status: 'confirmed',
      confirmed_at: expect.any(String),
      slotBooked: true,
    })
  })

  it('treats a completed booking as already confirmed', async () => {
    const { id, paymentIntentId } = await givenBooking({ status: 'completed' })

    expect(await confirm(paymentIntentId)).toEqual({
      outcome: 'already_confirmed',
      booking_id: id,
    })

    expect((await readBooking(id)).status).toBe('completed')
  })

  it('leaves both bookings alone when the slot was rebooked before payment', async () => {
    const cancelled = await givenBooking({ status: 'cancelled' })
    const rebooked = await seedBooking({
      listing_id: cancelled.listingId,
      buyer_id: otherBuyer.user.id,
      slot_id: cancelled.slotId,
    })
    const before = [await readBooking(cancelled.id), await readBooking(rebooked.id)]

    expect(await confirm(cancelled.paymentIntentId)).toEqual({
      outcome: 'cancelled_before_payment',
      booking_id: cancelled.id,
    })

    expect([
      await readBooking(cancelled.id),
      await readBooking(rebooked.id),
    ]).toEqual(before)
  })

  it('keeps a booking cancelled when it was cancelled after payment', async () => {
    const { id, paymentIntentId } = await givenBooking()
    await confirm(paymentIntentId)
    const { error } = await buyer.client.rpc('cancel_booking', {
      p_booking_id: id,
    })
    expect(error).toBeNull()

    expect(await confirm(paymentIntentId)).toEqual({
      outcome: 'cancelled_after_payment',
      booking_id: id,
    })

    expect(await readBooking(id)).toMatchObject({
      status: 'cancelled',
      slotBooked: false,
    })
  })

  it('reports not_found for an unknown payment intent', async () => {
    expect(await confirm(`pi_test_${randomUUID()}`)).toEqual({
      outcome: 'not_found',
      booking_id: null,
    })
  })
})

describe('confirm_booking once the slot has started', () => {
  const ended = { slotStart: minutesFromNow(-180), slotEnd: minutesFromNow(-60) }

  // The cron job can act on these fixtures between two steps of a test. It runs
  // every five minutes, so it cannot also hit the retry, while a real defect
  // fails both attempts.
  const cronCanInterfere = { retry: 1 }

  // If cron cancels this booking first, every expectation still holds.
  it('refuses a payment that arrives after the slot has ended', async () => {
    const { id, paymentIntentId } = await givenBooking(ended)
    const refused = { outcome: 'cancelled_before_payment', booking_id: id }

    expect(await confirm(paymentIntentId)).toEqual(refused)
    expect(await confirm(paymentIntentId)).toEqual(refused)

    expect(await readBooking(id)).toMatchObject({
      status: 'cancelled',
      confirmed_at: null,
      slotBooked: false,
    })
  })

  it(
    'confirms a pending booking while its slot is in progress',
    cronCanInterfere,
    async () => {
      const { id, paymentIntentId } = await givenBooking({
        slotStart: minutesFromNow(-60),
        slotEnd: minutesFromNow(60),
      })

      expect(await confirm(paymentIntentId)).toEqual({
        outcome: 'confirmed',
        booking_id: id,
      })

      expect(await readBooking(id)).toMatchObject({
        status: 'confirmed',
        slotBooked: true,
      })
    },
  )

  it(
    'keeps a confirmed booking without confirmed_at after its slot has ended',
    cronCanInterfere,
    async () => {
      const { id, paymentIntentId } = await givenBooking({
        ...ended,
        status: 'confirmed',
      })

      expect(await confirm(paymentIntentId)).toEqual({
        outcome: 'already_confirmed',
        booking_id: id,
      })

      expect((await readBooking(id)).status).toBe('confirmed')
    },
  )

  // Accepted less than an hour ago, so the cron job leaves this booking alone.
  it('records an accepted request whose payment came too late as expired', async () => {
    const { id, paymentIntentId } = await givenBooking({
      slotStart: minutesFromNow(-40),
      slotEnd: minutesFromNow(-10),
      authorizedAt: minutesFromNow(-120),
      respondBy: minutesFromNow(-40),
      acceptedAt: minutesFromNow(-45),
    })

    expect(await confirm(paymentIntentId)).toEqual({
      outcome: 'cancelled_before_payment',
      booking_id: id,
    })

    expect(await readBooking(id)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'expired',
      confirmed_at: null,
      slotBooked: false,
    })
  })

  it('keeps the reason of a booking that was already cancelled', async () => {
    const { id, paymentIntentId } = await givenBooking({
      ...ended,
      status: 'cancelled',
      cancelReason: 'buyer_cancelled',
    })

    expect((await confirm(paymentIntentId)).outcome).toBe('cancelled_before_payment')
    expect((await readBooking(id)).cancel_reason).toBe('buyer_cancelled')
  })
})

describe('confirm_booking under concurrency', () => {
  it('confirms exactly once when the same event arrives in parallel', async () => {
    const { id, paymentIntentId } = await givenBooking()

    const results = await Promise.all(
      Array.from({ length: 5 }, () => confirm(paymentIntentId)),
    )

    expect(results.map(({ outcome }) => outcome).sort()).toEqual([
      ...Array(4).fill('already_confirmed'),
      'confirmed',
    ])
    expect(await readBooking(id)).toMatchObject({
      status: 'confirmed',
      slotBooked: true,
    })
  })

  it('ends cancelled with a free slot when racing cancel_booking', async () => {
    const bookings = await Promise.all(
      Array.from({ length: 5 }, () => givenBooking()),
    )

    await Promise.all(
      bookings.map(async ({ id, paymentIntentId }) => {
        const [confirmation, cancellation] = await Promise.all([
          confirm(paymentIntentId),
          buyer.client.rpc('cancel_booking', { p_booking_id: id }),
        ])
        expect(cancellation.error).toBeNull()

        // Whichever ran second must have seen what the first one did.
        const confirmedFirst = cancellation.data.previous_status === 'confirmed'
        expect(confirmation.outcome).toBe(
          confirmedFirst ? 'confirmed' : 'cancelled_before_payment',
        )
        const booking = await readBooking(id)
        expect(booking).toMatchObject({ status: 'cancelled', slotBooked: false })
        expect(booking.confirmed_at !== null).toBe(confirmedFirst)
      }),
    )
  })
})

describe('run_booking_lifecycle: pending bookings', () => {
  it('cancels an instant booking after the 30-minute hold', async () => {
    const { id } = await givenBooking({
      mode: 'instant',
      createdAt: minutesFromNow(-31),
    })

    await runLifecycle()

    expect((await readBooking(id)).status).toBe('cancelled')
  })

  it('keeps an instant booking within the 30-minute hold', async () => {
    const { id } = await givenBooking({
      mode: 'instant',
      createdAt: minutesFromNow(-29),
    })

    await runLifecycle()

    expect((await readBooking(id)).status).toBe('pending')
  })

  it('keeps an old request with a card hold while its slot is in the future', async () => {
    const { id } = await givenBooking({
      createdAt: minutesFromNow(-31),
      authorizedAt: minutesFromNow(-30),
      respondBy: minutesFromNow(60),
    })

    await runLifecycle()

    expect((await readBooking(id)).status).toBe('pending')
  })

  it.each(['instant', 'request'] as const)(
    'cancels a new %s booking once its slot has started',
    async (mode) => {
      const { id } = await givenBooking({ mode, slotStart: minutesFromNow(-1) })

      await runLifecycle()

      expect((await readBooking(id)).status).toBe('cancelled')
    },
  )
})

describe('run_booking_lifecycle: confirmed bookings', () => {
  const ended = { slotStart: minutesFromNow(-120), slotEnd: minutesFromNow(-1) }

  it('completes a paid booking whose slot has ended', async () => {
    const { id, paymentIntentId } = await givenBooking({
      ...ended,
      status: 'confirmed',
    })
    await confirm(paymentIntentId)

    await runLifecycle()

    expect((await readBooking(id)).status).toBe('completed')
  })

  it('never completes a booking that was not paid for', async () => {
    const { id } = await givenBooking({ ...ended, status: 'confirmed' })

    await runLifecycle()

    expect(await readBooking(id)).toMatchObject({
      status: 'confirmed',
      confirmed_at: null,
    })
  })

  it('keeps a paid booking confirmed while its slot is in progress', async () => {
    const { id, paymentIntentId } = await givenBooking({
      status: 'confirmed',
      slotStart: minutesFromNow(-60),
      slotEnd: minutesFromNow(60),
    })
    await confirm(paymentIntentId)

    await runLifecycle()

    expect((await readBooking(id)).status).toBe('confirmed')
  })
})

describe('execute privileges', () => {
  it.each([
    ['confirm_booking', { p_payment_intent_id: 'pi_test_forged' }],
    ['run_booking_lifecycle', undefined],
  ])('signed-in user cannot call %s', async (name, args) => {
    const { error } = await buyer.client.rpc(name, args)

    expect(error?.code).toBe('42501')
  })
})
