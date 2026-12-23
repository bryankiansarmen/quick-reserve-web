import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  adminClient,
  anonClient,
  createListing,
  createSlot,
  seedBooking,
  signUpUser,
} from '@/tests/helpers/supabase';

const supabase = createClient('http://127.0.0.1:54321', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0');

describe('availability_slots RLS', () => {
  let testUserId: string;
  let listingId: string;
  let testEmail: string;
  const testPassword = 'TestPassword123!';

  beforeEach(async () => {
    // Generate unique email for each test run
    testEmail = `availability-test-${Date.now()}-${Math.random().toString(36).slice(2, 9)}@example.com`;

    // Create a fresh user for this test
    const { data: authData, error: signUpError } = await supabase.auth.signUp({
      email: testEmail,
      password: testPassword,
    });

    if (signUpError) throw new Error(`Sign up failed: ${signUpError.message}`);
    testUserId = authData.user!.id;

    // Sign in
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: testEmail,
      password: testPassword,
    });
    if (signInError) throw new Error(`Sign in failed: ${signInError.message}`);

    // Create a test listing (as this user)
    const { data: listing, error: listingError } = await supabase
      .from('listings')
      .insert({
        seller_id: testUserId,
        title: 'Test Listing for Availability',
        category: 'photography-studio',
        price_cents: 5000,
        location: 'Test Location',
        booking_mode: 'instant',
        status: 'draft',
      })
      .select('id')
      .single();

    if (listingError) throw new Error(`Listing creation failed: ${listingError.message}`);
    listingId = listing.id;
  });

  afterEach(async () => {
    // Clean up: delete availability slots, then listing
    if (listingId) {
      await supabase.from('availability_slots').delete().eq('listing_id', listingId);
      await supabase.from('listings').delete().eq('id', listingId);
    }
  });

  it('allows owner to manage slots', async () => {
    const start = new Date().toISOString();
    const end = new Date(Date.now() + 3600000).toISOString();

    const { error: insertError } = await supabase
      .from('availability_slots')
      .insert({ listing_id: listingId, start_time: start, end_time: end });

    expect(insertError).toBeNull();
  });

  it('prevents overlapping slots (DB constraint)', async () => {
    const start = new Date().toISOString();
    const end = new Date(Date.now() + 3600000).toISOString();

    // First insert
    const { error: firstInsertError } = await supabase
      .from('availability_slots')
      .insert({ listing_id: listingId, start_time: start, end_time: end });

    expect(firstInsertError).toBeNull();

    // Overlapping insert
    const { error: insertError } = await supabase
      .from('availability_slots')
      .insert({ listing_id: listingId, start_time: start, end_time: end });

    expect(insertError).not.toBeNull();
    expect(insertError!.message).toContain('no_overlapping_slots');
  });
});

describe('availability_slots immutability for API users', () => {
  let seller: Awaited<ReturnType<typeof signUpUser>>;
  let buyer: Awaited<ReturnType<typeof signUpUser>>;
  let listingId: string;
  let slotId: string;
  const admin = adminClient();

  async function readSlot() {
    const { data, error } = await admin
      .from('availability_slots')
      .select('*')
      .eq('id', slotId)
      .single();
    if (error) throw new Error(`readSlot failed: ${error.message}`);
    return data;
  }

  beforeEach(async () => {
    seller = await signUpUser('slots-seller');
    buyer = await signUpUser('slots-buyer');
    listingId = (await createListing(seller.client, seller.user.id)).id;
    slotId = (await createSlot(seller.client, listingId)).id;
  });

  afterEach(async () => {
    await admin.from('bookings').delete().eq('listing_id', listingId);
    await admin.from('availability_slots').delete().eq('listing_id', listingId);
    await admin.from('listings').delete().eq('id', listingId);
  });

  const edits: Array<[string, () => Record<string, unknown>]> = [
    ['start_time', () => ({ start_time: new Date(Date.now() + 5 * 3600000).toISOString() })],
    ['end_time', () => ({ end_time: new Date(Date.now() + 9 * 3600000).toISOString() })],
    ['listing_id', () => ({ listing_id: randomUUID() })],
    ['is_booked', () => ({ is_booked: true })],
  ];

  describe.each([false, true])('when the slot has a booking: %s', (booked) => {
    beforeEach(async () => {
      if (booked) {
        await seedBooking({
          listing_id: listingId,
          buyer_id: buyer.user.id,
          slot_id: slotId,
        });
      }
    });

    it.each(edits)('refuses a seller update of %s', async (_column, change) => {
      const before = await readSlot();

      const { error } = await seller.client
        .from('availability_slots')
        .update(change())
        .eq('id', slotId);

      expect(error?.code).toBe('42501');
      expect(await readSlot()).toEqual(before);
    });
  });

  it('refuses an anonymous update', async () => {
    const { error } = await anonClient()
      .from('availability_slots')
      .update({ is_booked: true })
      .eq('id', slotId);
    expect(error?.code).toBe('42501');
  });

  it('still lets the seller add and delete an unbooked slot', async () => {
    const extra = await createSlot(
      seller.client,
      listingId,
      new Date(Date.now() + 24 * 3600000),
    );

    const { error } = await seller.client
      .from('availability_slots')
      .delete()
      .eq('id', extra.id);

    expect(error).toBeNull();
    const { data } = await admin.from('availability_slots').select('id').eq('id', extra.id);
    expect(data).toEqual([]);
  });

  it('refuses inserting a slot that is already booked', async () => {
    const start = new Date(Date.now() + 48 * 3600000);
    const { error } = await seller.client.from('availability_slots').insert({
      listing_id: listingId,
      start_time: start.toISOString(),
      end_time: new Date(start.getTime() + 3600000).toISOString(),
      is_booked: true,
    });
    expect(error?.code).toBe('42501');
  });

  it('refuses deleting a slot that has a booking', async () => {
    await seedBooking({ listing_id: listingId, buyer_id: buyer.user.id, slot_id: slotId });

    const { error } = await seller.client
      .from('availability_slots')
      .delete()
      .eq('id', slotId);

    expect(error?.code).toBe('23503');
    expect(await readSlot()).toMatchObject({ id: slotId });
  });

  it('still sets and clears is_booked through confirm_booking and cancel_booking', async () => {
    const paymentIntentId = `pi_test_${randomUUID()}`;
    const { id } = await seedBooking({
      listing_id: listingId,
      buyer_id: buyer.user.id,
      slot_id: slotId,
      stripe_payment_intent_id: paymentIntentId,
    });

    const confirmed = await admin.rpc('confirm_booking', {
      p_payment_intent_id: paymentIntentId,
    });
    expect(confirmed.error).toBeNull();
    expect((await readSlot()).is_booked).toBe(true);

    const cancelled = await buyer.client.rpc('cancel_booking', { p_booking_id: id });
    expect(cancelled.error).toBeNull();
    expect((await readSlot()).is_booked).toBe(false);
  });
});
