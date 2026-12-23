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
 * Seller decisions followed through to payment: what the database functions
 * leave behind when they are called one after another. The rules of each
 * decision are covered in seller-decisions.integration.test.ts.
 */

const HOUR_MS = 60 * 60 * 1000
const admin = adminClient()

let seller: { client: SupabaseClient; user: User }
let buyer: { client: SupabaseClient; user: User }

beforeAll(async () => {
  seller = await signUpUser('st-seller')
  buyer = await signUpUser('st-buyer')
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

/** A request whose card hold was recorded the way the webhook service does it. */
async function givenHeldRequest() {
  const listing = await createListing(seller.client, seller.user.id)
  const slot = await createSlot(
    seller.client,
    listing.id,
    new Date(Date.now() + 48 * HOUR_MS),
  )
  const paymentIntentId = `pi_test_${randomUUID()}`
  const request = {
    listing_id: listing.id,
    buyer_id: buyer.user.id,
    slot_id: slot.id,
    capture_method: 'manual' as const,
  }
  const { id } = await seedBooking({
    ...request,
    stripe_payment_intent_id: paymentIntentId,
  })
  const { data, error } = await admin.rpc('authorize_booking', {
    p_payment_intent_id: paymentIntentId,
    p_capture_before: null,
  })
  expect(error).toBeNull()
  expect(data).toMatchObject({ outcome: 'authorized' })
  return { id, request, paymentIntentId }
}

async function decide(
  client: SupabaseClient,
  decision: 'accept_booking' | 'decline_booking' | 'cancel_booking',
  id: string,
) {
  const { error } = await client.rpc(decision, { p_booking_id: id })
  expect(error).toBeNull()
}

async function confirm(paymentIntentId: string) {
  const { data, error } = await admin.rpc('confirm_booking', {
    p_payment_intent_id: paymentIntentId,
  })
  expect(error).toBeNull()
  return data as { outcome: string }
}

async function readBooking(id: string) {
  const { data, error } = await admin
    .from('bookings')
    .select('status, confirmed_at, cancel_reason, availability_slots(is_booked)')
    .eq('id', id)
    .single()
  if (error) throw new Error(`readBooking failed: ${error.message}`)
  return data
}

describe('Seller decision to payment', () => {
  it('an accepted request is confirmed and books its slot once it is charged', async () => {
    const { id, paymentIntentId } = await givenHeldRequest()

    await decide(seller.client, 'accept_booking', id)
    expect(await readBooking(id)).toMatchObject({
      status: 'pending',
      availability_slots: { is_booked: false },
    })

    expect(await confirm(paymentIntentId)).toMatchObject({ outcome: 'confirmed' })
    expect(await readBooking(id)).toMatchObject({
      status: 'confirmed',
      confirmed_at: expect.any(String),
      availability_slots: { is_booked: true },
    })
  })

  it('a declined request frees its slot for a new request', async () => {
    const { id, request } = await givenHeldRequest()

    await decide(seller.client, 'decline_booking', id)

    const { error } = await buyer.client
      .from('bookings')
      .insert({ ...request, amount_cents: 5000 })
    expect(error).toBeNull()
  })

  it('a charge that lands after an accepted request is cancelled is refunded', async () => {
    const { id, paymentIntentId } = await givenHeldRequest()
    await decide(seller.client, 'accept_booking', id)
    await decide(buyer.client, 'cancel_booking', id)

    // This outcome makes the webhook service issue the refund.
    expect(await confirm(paymentIntentId)).toMatchObject({
      outcome: 'cancelled_before_payment',
    })
    expect(await readBooking(id)).toMatchObject({
      status: 'cancelled',
      cancel_reason: 'buyer_cancelled',
      availability_slots: { is_booked: false },
    })
  })
})
