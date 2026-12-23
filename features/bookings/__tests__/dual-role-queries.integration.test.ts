import { describe, it, expect, afterAll } from 'vitest'
import {
  adminClient,
  createListing,
  createSlot,
  seedBooking,
  signUpUser,
} from '@/tests/helpers/supabase'
import { getBuyerBookings, getSellerBookings, getSellerEarnings } from '../queries'

const HOUR_MS = 60 * 60 * 1000

const createdUserIds: string[] = []

afterAll(async () => {
  for (const id of createdUserIds) {
    try {
      await adminClient().auth.admin.deleteUser(id)
    } catch {
      // Ignore cleanup errors
    }
  }
})

describe('dashboard queries for a user who is both buyer and seller', () => {
  it('keeps buyer bookings, seller bookings and earnings on their own side', async () => {
    const { client: clientA, user: userA } = await signUpUser('dual-a')
    const { client: clientB, user: userB } = await signUpUser('dual-b')
    createdUserIds.push(userA.id, userB.id)

    // A sells X; B sells Y. A buys on Y; B buys on X.
    const listingX = await createListing(clientA, userA.id, { title: 'Listing X' })
    const listingY = await createListing(clientB, userB.id, { title: 'Listing Y' })
    const slotX = await createSlot(clientA, listingX.id, new Date(Date.now() + 48 * HOUR_MS))
    const slotY = await createSlot(clientB, listingY.id, new Date(Date.now() + 72 * HOUR_MS))

    const sold = await seedBooking({
      listing_id: listingX.id,
      buyer_id: userB.id,
      slot_id: slotX.id,
      status: 'confirmed',
      amount_cents: 5000,
    })
    const bought = await seedBooking({
      listing_id: listingY.id,
      buyer_id: userA.id,
      slot_id: slotY.id,
      status: 'confirmed',
      amount_cents: 9000,
    })

    const buyerList = await getBuyerBookings(clientA, userA.id)
    const buyerIds = [...buyerList.upcoming, ...buyerList.past].map((b) => b.id)
    expect(buyerIds).toEqual([bought.id])

    const sellerList = await getSellerBookings(clientA, userA.id)
    const sellerIds = [...sellerList.pending, ...sellerList.other].map((b) => b.id)
    expect(sellerIds).toEqual([sold.id])

    const earnings = await getSellerEarnings(clientA, userA.id)
    expect(earnings.total_cents).toBe(5000)
    expect(earnings.bookings.map((b) => b.id)).toEqual([sold.id])
  })
})
