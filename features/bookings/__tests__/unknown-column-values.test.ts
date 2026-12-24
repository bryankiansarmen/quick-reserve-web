import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Database } from '@/lib/supabase/database.types'
import {
  getBuyerBookings,
  getCheckoutBooking,
  verifySlotAvailability,
} from '../queries'

// The database and the app are released separately, so a column can hold a
// value this build does not know. Display reads pass it through and log it;
// the read that gates a payment refuses it.

/** A query builder whose every filter returns itself and which resolves to `result`. */
function fakeClient(result: { data: unknown; error: unknown }) {
  const builder: Record<string, unknown> = {}
  const chain = () => builder
  for (const name of ['select', 'eq', 'gt', 'order']) builder[name] = chain
  builder.single = () => Promise.resolve(result)
  builder.then = (resolve: (value: unknown) => void) => resolve(result)
  return { from: () => builder } as unknown as SupabaseClient<Database>
}

const future = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString()
const later = new Date(Date.now() + 25 * 60 * 60 * 1000).toISOString()

function buyerRow(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    status: 'confirmed',
    amount_cents: 5000,
    created_at: '2026-01-01T00:00:00Z',
    capture_method: 'automatic',
    authorized_at: null,
    respond_by: null,
    accepted_at: null,
    slot: { start_time: future, end_time: later },
    listing: { id: 'l1', title: 'Studio', location: 'LA', images: [], time_zone: 'Asia/Manila' },
    reviews: null,
    ...overrides,
  }
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('getBuyerBookings with an unknown column value', () => {
  it('keeps the odd row, passes the value through and logs it, and leaves the other rows intact', async () => {
    const client = fakeClient({
      data: [
        buyerRow('ok-1'),
        buyerRow('odd', { status: 'disputed', capture_method: 'invoice' }),
        buyerRow('ok-2'),
      ],
      error: null,
    })

    const { upcoming, past } = await getBuyerBookings(client, 'buyer-1')
    const all = [...upcoming, ...past]

    expect(all.map((b) => b.id).sort()).toEqual(['odd', 'ok-1', 'ok-2'])
    const odd = all.find((b) => b.id === 'odd')!
    expect(odd.status).toBe('disputed')
    expect(odd.capture_method).toBe('invoice')
    expect(all.find((b) => b.id === 'ok-1')!.status).toBe('confirmed')
    expect(console.error).toHaveBeenCalledWith(
      expect.stringContaining('Unexpected column value'),
      { column: 'bookings.status', value: 'disputed' },
    )
  })
})

describe('getCheckoutBooking with an unknown column value', () => {
  it('returns the booking with an unknown cancel_reason and booking_mode unchanged', async () => {
    const client = fakeClient({
      data: {
        id: 'b1',
        status: 'cancelled',
        stripe_payment_intent_id: 'pi_1',
        amount_cents: 5000,
        created_at: '2026-01-01T00:00:00Z',
        confirmed_at: null,
        capture_method: 'manual',
        authorized_at: null,
        respond_by: null,
        accepted_at: null,
        cancel_reason: 'fraud_review',
        slot: { id: 's1', start_time: future, end_time: later },
        listing: {
          id: 'l1',
          title: 'Studio',
          images: [],
          booking_mode: 'hybrid',
          status: 'published',
          seller: { full_name: 'Sam' },
        },
      },
      error: null,
    })

    const checkout = await getCheckoutBooking(client, 'b1', 'buyer-1')

    expect(checkout?.booking.cancel_reason).toBe('fraud_review')
    expect(checkout?.listing.booking_mode).toBe('hybrid')
    expect(console.error).toHaveBeenCalledTimes(2)
  })
})

describe('verifySlotAvailability with an unknown booking mode', () => {
  const row = (booking_mode: string) => ({
    id: 's1',
    start_time: future,
    listing: {
      id: 'l1',
      title: 'Studio',
      price_cents: 5000,
      seller_id: 'seller-1',
      status: 'published',
      booking_mode,
    },
  })

  it('refuses an unknown mode', async () => {
    const client = fakeClient({ data: row('hybrid'), error: null })

    await expect(verifySlotAvailability(client, 'l1', 's1')).rejects.toThrow(
      'Unexpected value in listings.booking_mode',
    )
  })

  it('accepts a known mode', async () => {
    const client = fakeClient({ data: row('request'), error: null })

    await expect(verifySlotAvailability(client, 'l1', 's1')).resolves.toMatchObject({
      booking_mode: 'request',
    })
  })
})
