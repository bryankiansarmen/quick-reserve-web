import { describe, it, expect, beforeAll } from 'vitest'
import { randomUUID } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminClient, anonClient, createListing, signUpUser } from '@/tests/helpers/supabase'

const VIEW = 'published_listings_with_rating'

describe('published_listings_with_rating access', () => {
  let owner: { client: SupabaseClient; user: { id: string } }
  let otherSeller: { client: SupabaseClient; user: { id: string } }
  let listingId: string

  beforeAll(async () => {
    owner = await signUpUser('view-owner')
    otherSeller = await signUpUser('view-other')
    listingId = (await createListing(owner.client, owner.user.id)).id
  })

  async function storedListing() {
    const { data, error } = await adminClient()
      .from('listings')
      .select('*')
      .eq('id', listingId)
      .single()
    if (error) throw new Error(error.message)
    return data
  }

  describe.each([
    ['a signed-out visitor', () => anonClient()],
    ['the seller who owns the listing', () => owner.client],
    ['another signed-in seller', () => otherSeller.client],
  ])('for %s', (_name, client) => {
    it('can be read', async () => {
      const { data, error } = await client()
        .from(VIEW)
        .select('id, title, avg_rating, review_count')
        .eq('id', listingId)
        .single()
      expect(error).toBeNull()
      expect(data).toEqual({ id: listingId, title: 'Test Listing', avg_rating: 0, review_count: 0 })
    })

    it('is read-only', async () => {
      const before = await storedListing()
      const title = `via-view-${randomUUID()}`

      const inserted = await client().from(VIEW).insert({
        seller_id: owner.user.id,
        title,
        category: 'photography-studio',
        price_cents: 5000,
        location: 'Test City',
        booking_mode: 'request',
        status: 'published',
      })
      expect(inserted.error?.code).toBe('42501')

      const updated = await client().from(VIEW).update({ title }).eq('id', listingId)
      expect(updated.error?.code).toBe('42501')

      const deleted = await client().from(VIEW).delete().eq('id', listingId)
      expect(deleted.error?.code).toBe('42501')

      expect(await storedListing()).toEqual(before)
      const { count, error } = await adminClient()
        .from('listings')
        .select('id', { count: 'exact', head: true })
        .eq('title', title)
      expect(error).toBeNull()
      expect(count).toBe(0)
    })
  })

  it('can be read by the service role', async () => {
    const { data, error } = await adminClient().from(VIEW).select('id').eq('id', listingId)
    expect(error).toBeNull()
    expect(data).toEqual([{ id: listingId }])
  })
})
