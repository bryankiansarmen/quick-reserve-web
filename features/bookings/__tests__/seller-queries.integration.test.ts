import { randomUUID } from 'node:crypto'
import { describe, it, expect, afterAll } from 'vitest'
import { adminClient, seedBooking } from '@/tests/helpers/supabase'
import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { getSellerBookings } from '../queries'

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321'
const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hj04zWl196z2-SBc0'

function uniqueEmail(tag: string): string {
  return `${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}@example.com`
}

async function signUpUser(tag: string) {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      storageKey: `test-sb-${tag}-${Date.now()}`,
      persistSession: false,
      autoRefreshToken: false,
    },
  })
  const email = uniqueEmail(`sb-${tag}`)
  const password = 'Password123!'
  const { data, error } = await client.auth.signUp({
    email,
    password,
    options: { data: { full_name: `User ${tag}` } },
  })
  if (error || !data.user) throw new Error(`signUp failed: ${error?.message}`)
  return { client, user: data.user }
}

async function createListing(
  client: SupabaseClient,
  sellerId: string,
  overrides: Record<string, unknown> = {},
) {
  const { data, error } = await client
    .from('listings')
    .insert({
      seller_id: sellerId,
      title: 'Seller Booking Studio',
      category: 'photography-studio',
      price_cents: 7500,
      location: 'Test City',
      booking_mode: 'request',
      status: 'published',
      images: ['https://example.com/photo-1.jpg', 'https://example.com/photo-2.jpg'],
      ...overrides,
    })
    .select('id, title, booking_mode')
    .single()
  if (error) throw new Error(`createListing failed: ${error.message}`)
  return data as { id: string; title: string; booking_mode: 'instant' | 'request' }
}

async function createSlot(client: SupabaseClient, listingId: string, startTime?: string) {
  const start = startTime ?? new Date(Date.now() + 60 * 60 * 1000).toISOString()
  const end = new Date(new Date(start).getTime() + 2 * 60 * 60 * 1000).toISOString()
  const { data, error } = await client
    .from('availability_slots')
    .insert({ listing_id: listingId, start_time: start, end_time: end })
    .select('id, start_time, end_time')
    .single()
  if (error) throw new Error(`createSlot failed: ${error.message}`)
  return data as { id: string; start_time: string; end_time: string }
}

async function createBooking(booking: Parameters<typeof seedBooking>[0]) {
  return seedBooking({ amount_cents: 7500, ...booking })
}

function futureTime(days: number, hours = 0): string {
  const d = new Date(Date.now() + days * 24 * 60 * 60 * 1000)
  d.setUTCHours(10 + hours, 0, 0, 0)
  return d.toISOString()
}

const createdUserIds: string[] = []

afterAll(async () => {
  const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  for (const id of createdUserIds) {
    try {
      await adminClient.auth.admin.deleteUser(id)
    } catch {
      // Ignore cleanup errors
    }
  }
})

describe('getSellerBookings', () => {
  it('returns only bookings on the authenticated seller\'s own listings (RLS scoping)', async () => {
    const { client: sellerClient, user: seller } = await signUpUser('scoping-seller')
    const { user: buyer } = await signUpUser('scoping-buyer')
    createdUserIds.push(seller.id, buyer.id)

    const listing1 = await createListing(sellerClient, seller.id, { time_zone: 'America/New_York' })
    const listing2 = await createListing(sellerClient, seller.id, { title: 'Second Listing' })
    const slot1 = await createSlot(sellerClient, listing1.id, futureTime(1, 0))
    const slot2 = await createSlot(sellerClient, listing2.id, futureTime(1, 0))

    const ownBooking1 = await createBooking({
      listing_id: listing1.id,
      buyer_id: buyer.id,
      slot_id: slot1.id,
    })
    const ownBooking2 = await createBooking({
      listing_id: listing2.id,
      buyer_id: buyer.id,
      slot_id: slot2.id,
    })

    const result = await getSellerBookings(sellerClient, seller.id)

    const items = [...result.pending, ...result.other]
    expect(items.map((b) => b.listing.time_zone)).toContain('America/New_York')

    const allIds = [...result.pending, ...result.other].map((b) => b.id)
    expect(allIds).toHaveLength(2)
    expect(allIds).toContain(ownBooking1.id)
    expect(allIds).toContain(ownBooking2.id)
  })

  it('excludes bookings on another seller\'s listing (negative RLS)', async () => {
    const { client: seller1Client, user: seller1 } = await signUpUser('neg-seller1')
    const { client: seller2Client, user: seller2 } = await signUpUser('neg-seller2')
    const { user: buyer } = await signUpUser('neg-buyer')
    createdUserIds.push(seller1.id, seller2.id, buyer.id)

    const listing1 = await createListing(seller1Client, seller1.id)
    const listing2 = await createListing(seller2Client, seller2.id, { title: 'Other Seller Studio' })

    const slot1 = await createSlot(seller1Client, listing1.id, futureTime(1, 0))
    const slot2 = await createSlot(seller2Client, listing2.id, futureTime(1, 0))

    const ownBooking = await createBooking({
      listing_id: listing1.id,
      buyer_id: buyer.id,
      slot_id: slot1.id,
    })
    const otherBooking = await createBooking({
      listing_id: listing2.id,
      buyer_id: buyer.id,
      slot_id: slot2.id,
    })

    const result = await getSellerBookings(seller1Client, seller1.id)

    const allIds = [...result.pending, ...result.other].map((b) => b.id)
    expect(allIds).toContain(ownBooking.id)
    expect(allIds).not.toContain(otherBooking.id)
  })

  it('returns empty lists when the seller has no bookings', async () => {
    const { client: sellerClient, user: seller } = await signUpUser('empty-seller')
    createdUserIds.push(seller.id)

    const result = await getSellerBookings(sellerClient, seller.id)

    expect(result.pending).toHaveLength(0)
    expect(result.other).toHaveLength(0)
  })

  it('lists only requests awaiting the host or confirming as pending; the rest go to other', async () => {
    const { client: sellerClient, user: seller } = await signUpUser('split-seller')
    const { user: buyer } = await signUpUser('split-buyer')
    createdUserIds.push(seller.id, buyer.id)

    const listing = await createListing(sellerClient, seller.id)
    const slots = []
    for (let i = 0; i < 6; i++) slots.push(await createSlot(sellerClient, listing.id, futureTime(1, i * 3)))

    const respondBy = futureTime(2)
    const hold = { capture_method: 'manual' as const, authorized_at: new Date().toISOString(), respond_by: respondBy }
    const awaitingHost = await createBooking({
      listing_id: listing.id, buyer_id: buyer.id, slot_id: slots[0].id, ...hold,
    })
    const confirming = await createBooking({
      listing_id: listing.id, buyer_id: buyer.id, slot_id: slots[1].id, ...hold,
      accepted_at: new Date().toISOString(),
    })
    const awaitingPayment = await createBooking({
      listing_id: listing.id, buyer_id: buyer.id, slot_id: slots[2].id, capture_method: 'manual',
    })
    const instantPending = await createBooking({
      listing_id: listing.id, buyer_id: buyer.id, slot_id: slots[3].id,
    })
    const confirmed = await createBooking({
      listing_id: listing.id, buyer_id: buyer.id, slot_id: slots[4].id, status: 'confirmed',
    })
    const cancelled = await createBooking({
      listing_id: listing.id, buyer_id: buyer.id, slot_id: slots[5].id, status: 'cancelled',
    })

    const result = await getSellerBookings(sellerClient, seller.id)

    expect(result.pending.map((b) => b.id).sort()).toEqual([awaitingHost.id, confirming.id].sort())
    expect(result.other.map((b) => b.id).sort()).toEqual(
      [awaitingPayment.id, instantPending.id, confirmed.id, cancelled.id].sort(),
    )

    const byId = new Map([...result.pending, ...result.other].map((b) => [b.id, b]))
    expect(byId.get(awaitingHost.id)!.request_state).toBe('awaiting_host')
    expect(new Date(byId.get(awaitingHost.id)!.respond_by!).getTime()).toBe(new Date(respondBy).getTime())
    expect(byId.get(confirming.id)!.request_state).toBe('confirming')
    expect(byId.get(awaitingPayment.id)!.request_state).toBe('awaiting_payment')
    expect(byId.get(instantPending.id)!.request_state).toBeNull()
    expect(byId.get(confirmed.id)!.request_state).toBeNull()
    expect(byId.get(cancelled.id)!.request_state).toBeNull()
  })

  it('allows a payment retry only until the slot starts', async () => {
    const { client: sellerClient, user: seller } = await signUpUser('retry-seller')
    const { user: buyer } = await signUpUser('retry-buyer')
    createdUserIds.push(seller.id, buyer.id)

    const listing = await createListing(sellerClient, seller.id)
    const futureSlot = await createSlot(sellerClient, listing.id, futureTime(1))
    const startedSlot = await createSlot(sellerClient, listing.id, futureTime(2))
    const hold = {
      capture_method: 'manual' as const,
      authorized_at: new Date().toISOString(),
      respond_by: futureTime(3),
      accepted_at: new Date().toISOString(),
    }
    const before = await createBooking({ listing_id: listing.id, buyer_id: buyer.id, slot_id: futureSlot.id, ...hold })
    const after = await createBooking({ listing_id: listing.id, buyer_id: buyer.id, slot_id: startedSlot.id, ...hold })

    // Move the second slot into the past (it overlaps no other slot of the listing).
    const start = new Date(Date.now() - 60 * 60 * 1000)
    const { error } = await adminClient()
      .from('availability_slots')
      .update({
        start_time: start.toISOString(),
        end_time: new Date(start.getTime() + 30 * 60 * 1000).toISOString(),
      })
      .eq('id', startedSlot.id)
    if (error) throw new Error(error.message)

    const result = await getSellerBookings(sellerClient, seller.id)
    const byId = new Map([...result.pending, ...result.other].map((b) => [b.id, b]))
    expect(byId.get(before.id)!.request_state).toBe('confirming')
    expect(byId.get(before.id)!.can_retry_payment).toBe(true)
    expect(byId.get(after.id)!.request_state).toBe('confirming')
    expect(byId.get(after.id)!.can_retry_payment).toBe(false)
  })

  it('flags an accepted request whose payment arrived after the slot ended', async () => {
    const { client: sellerClient, user: seller } = await signUpUser('late-seller')
    const { user: buyer } = await signUpUser('late-buyer')
    createdUserIds.push(seller.id, buyer.id)

    const listing = await createListing(sellerClient, seller.id)
    const slot = await createSlot(sellerClient, listing.id, futureTime(1))
    const paymentIntentId = `pi_test_${randomUUID()}`
    const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60 * 1000).toISOString()
    const booking = await createBooking({
      listing_id: listing.id,
      buyer_id: buyer.id,
      slot_id: slot.id,
      stripe_payment_intent_id: paymentIntentId,
      capture_method: 'manual',
      authorized_at: minutesAgo(120),
      respond_by: minutesAgo(40),
      accepted_at: minutesAgo(45),
    })

    // The slot passes before the charge is recorded.
    const admin = adminClient()
    const { error: moveError } = await admin
      .from('availability_slots')
      .update({ start_time: minutesAgo(40), end_time: minutesAgo(10) })
      .eq('id', slot.id)
    if (moveError) throw new Error(moveError.message)
    const { error } = await admin.rpc('confirm_booking', { p_payment_intent_id: paymentIntentId })
    if (error) throw new Error(error.message)

    const result = await getSellerBookings(sellerClient, seller.id)

    const item = result.other.find((b) => b.id === booking.id)
    expect(item).toMatchObject({ status: 'cancelled', payment_incomplete: true })
  })

  it('flags only a cancelled, accepted, never-confirmed, expired request as payment_incomplete', async () => {
    const { client: sellerClient, user: seller } = await signUpUser('unpaid-seller')
    const { user: buyer } = await signUpUser('unpaid-buyer')
    createdUserIds.push(seller.id, buyer.id)

    const listing = await createListing(sellerClient, seller.id)
    const slots = []
    for (let i = 0; i < 6; i++) slots.push(await createSlot(sellerClient, listing.id, futureTime(1, i * 3)))

    const now = new Date().toISOString()
    const base = {
      listing_id: listing.id, buyer_id: buyer.id, capture_method: 'manual' as const, respond_by: futureTime(2),
    }
    const unpaid = await createBooking({
      ...base, slot_id: slots[0].id, status: 'cancelled', authorized_at: now, accepted_at: now, cancel_reason: 'expired',
    })
    const unanswered = await createBooking({
      ...base, slot_id: slots[1].id, status: 'cancelled', authorized_at: now, cancel_reason: 'expired',
    })
    const declined = await createBooking({
      ...base, slot_id: slots[2].id, status: 'cancelled', authorized_at: now, accepted_at: now, cancel_reason: 'declined',
    })
    const sellerCancelled = await createBooking({
      ...base, slot_id: slots[3].id, status: 'cancelled', authorized_at: now, accepted_at: now, cancel_reason: 'seller_cancelled',
    })
    const confirmedThenCancelled = await createBooking({
      ...base, slot_id: slots[4].id, status: 'cancelled', authorized_at: now, accepted_at: now, confirmed_at: now, cancel_reason: 'expired',
    })
    const stillConfirming = await createBooking({
      ...base, slot_id: slots[5].id, authorized_at: now, accepted_at: now,
    })

    const result = await getSellerBookings(sellerClient, seller.id)

    const byId = new Map([...result.pending, ...result.other].map((b) => [b.id, b]))
    expect(byId.get(unpaid.id)!.payment_incomplete).toBe(true)
    for (const other of [unanswered, declined, sellerCancelled, confirmedThenCancelled, stillConfirming]) {
      expect(byId.get(other.id)!.payment_incomplete).toBe(false)
    }
    // The reason itself stays on the server
    expect(byId.get(unpaid.id)).not.toHaveProperty('cancel_reason')
  })

  it('denormalizes listing, slot, and buyer fields into each list item', async () => {
    const { client: sellerClient, user: seller } = await signUpUser('denorm-seller')
    const { client: buyerClient, user: buyer } = await signUpUser('denorm-buyer')
    createdUserIds.push(seller.id, buyer.id)

    const listing = await createListing(sellerClient, seller.id, {
      title: 'Sunlit Studio',
      location: 'Downtown',
      booking_mode: 'request',
    })
    const slot = await createSlot(sellerClient, listing.id, futureTime(1))
    const booking = await createBooking({
      listing_id: listing.id,
      buyer_id: buyer.id,
      slot_id: slot.id,
      amount_cents: 9900,
    })

    const { data: profile } = await buyerClient
      .from('profiles')
      .select('full_name')
      .eq('id', buyer.id)
      .single()

    const result = await getSellerBookings(sellerClient, seller.id)

    const item = [...result.pending, ...result.other].find((b) => b.id === booking.id)
    expect(item).toBeDefined()
    expect(item!.status).toBe('pending')
    expect(item!.amount_cents).toBe(9900)
    expect(item!.request_state).toBeNull()
    expect(item!.respond_by).toBeNull()
    expect(item!.listing.id).toBe(listing.id)
    expect(item!.listing.title).toBe('Sunlit Studio')
    expect(item!.listing.location).toBe('Downtown')
    // First image from the array is selected for the thumbnail
    expect(item!.listing.image).toBe('https://example.com/photo-1.jpg')
    expect(item!.slot.start_time).toBe(slot.start_time)
    expect(item!.slot.end_time).toBe(slot.end_time)
    expect(item!.buyer.full_name).toBe(profile?.full_name)
  })
})
