import { randomUUID } from 'node:crypto'
import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import type { BookingStatus } from '@/features/bookings/types'

/**
 * Fixtures for integration tests against the local Supabase stack.
 *
 * `signUpUser` returns an RLS-scoped client; `adminClient` and `seedBooking`
 * bypass RLS and are only for putting the database in a given state.
 */

const SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321'
const SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0'
const SUPABASE_SERVICE_ROLE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6InNlcnZpY2Vfcm9sZSIsImV4cCI6MTk4MzgxMjk5Nn0.EGIM96RAZx35lJzdJsyH-qQwv8Hj04zWl196z2-SBc0'

const HOUR_MS = 60 * 60 * 1000

export function adminClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

/** A client that is not signed in. */
export function anonClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export async function signUpUser(
  tag: string,
): Promise<{ client: SupabaseClient; user: User }> {
  const client = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      storageKey: `test-${tag}-${randomUUID()}`,
      persistSession: false,
      autoRefreshToken: false,
    },
  })
  const { data, error } = await client.auth.signUp({
    email: `${tag}-${randomUUID()}@example.com`,
    password: 'Password123!',
    options: { data: { full_name: `User ${tag}` } },
  })
  if (error || !data.user) throw new Error(`signUp failed: ${error?.message}`)
  return { client, user: data.user }
}

export async function createListing(
  client: SupabaseClient,
  sellerId: string,
  overrides: Record<string, unknown> = {},
): Promise<{ id: string; price_cents: number }> {
  const { data, error } = await client
    .from('listings')
    .insert({
      seller_id: sellerId,
      title: 'Test Listing',
      category: 'photography-studio',
      price_cents: 5000,
      location: 'Test City',
      booking_mode: 'request',
      status: 'published',
      ...overrides,
    })
    .select('id, price_cents')
    .single()
  if (error) throw new Error(`createListing failed: ${error.message}`)
  return data
}

/** Defaults to a two-hour slot starting in an hour. */
export async function createSlot(
  client: SupabaseClient,
  listingId: string,
  start: Date = new Date(Date.now() + HOUR_MS),
  end: Date = new Date(start.getTime() + 2 * HOUR_MS),
): Promise<{ id: string }> {
  const { data, error } = await client
    .from('availability_slots')
    .insert({
      listing_id: listingId,
      start_time: start.toISOString(),
      end_time: end.toISOString(),
    })
    .select('id')
    .single()
  if (error) throw new Error(`createSlot failed: ${error.message}`)
  return data
}

/** Insert a booking in any state, bypassing RLS. Defaults: `pending`, 5000 cents. */
export async function seedBooking(fields: {
  listing_id: string
  buyer_id: string
  slot_id: string
  status?: BookingStatus
  amount_cents?: number
  stripe_payment_intent_id?: string
  created_at?: string
  confirmed_at?: string
  capture_method?: 'automatic' | 'manual'
  authorized_at?: string
  respond_by?: string
  accepted_at?: string
  cancel_reason?: 'buyer_cancelled' | 'seller_cancelled' | 'declined' | 'expired'
}): Promise<{ id: string }> {
  const { data, error } = await adminClient()
    .from('bookings')
    .insert({
      status: 'pending',
      amount_cents: 5000,
      stripe_payment_intent_id: `pi_test_${randomUUID()}`,
      ...fields,
    })
    .select('id')
    .single()
  if (error) throw new Error(`seedBooking failed: ${error.message}`)
  return data
}
