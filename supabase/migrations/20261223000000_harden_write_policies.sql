-- Migration: 20261223000000_harden_write_policies.sql
-- Description: Limit what signed-in users can write by calling the API directly.
--   - Buyers may only create pending bookings, at the listed price, on an open
--     slot of a published listing.
--   - Sellers may only accept or decline pending request-to-book bookings, and
--     may change no booking column other than status.
--   - Users may not grant themselves the admin role.
--   - Users may only upload listing images to their own folder.
-- The service role bypasses RLS and keeps its own grants, and cancel_booking()
-- is SECURITY DEFINER, so neither is affected.

-- Bookings
drop policy "buyers create own bookings" on public.bookings;
create policy "buyers create own bookings" on public.bookings for insert to authenticated
  with check (
    buyer_id = (select auth.uid()) and status = 'pending'
    and exists (
      select 1 from public.availability_slots s join public.listings l on l.id = s.listing_id
      where s.id = bookings.slot_id and l.id = bookings.listing_id
        and l.status = 'published' and not s.is_booked
        and l.price_cents = bookings.amount_cents));

drop policy "sellers update booking status on own listings" on public.bookings;
create policy "sellers update booking status on own listings" on public.bookings for update to authenticated
  using (status = 'pending' and exists (
    select 1 from public.listings l where l.id = bookings.listing_id
      and l.seller_id = (select auth.uid()) and l.booking_mode = 'request'))
  with check (status in ('confirmed', 'cancelled'));

revoke insert, update, delete, truncate on public.bookings from anon, authenticated;
grant insert (listing_id, buyer_id, slot_id, status, stripe_payment_intent_id, amount_cents)
  on public.bookings to authenticated;
grant update (status) on public.bookings to authenticated;

-- Profiles
drop policy "users insert own profile" on public.profiles;
create policy "users insert own profile" on public.profiles for insert
  with check ((select auth.uid()) = id and not ('admin' = any(roles)));

drop policy "users update own profile" on public.profiles;
create policy "users update own profile" on public.profiles for update
  using (auth.uid() = id)
  with check ((select auth.uid()) = id and not ('admin' = any(roles)));

-- Listing images: paths are {user_id}/{filename}
drop policy "Authenticated users can upload listing-images" on storage.objects;
create policy "Authenticated users can upload listing-images" on storage.objects for insert to authenticated
  with check (
    bucket_id = 'listing-images'
    and (select auth.uid())::text = (storage.foldername(name))[1]);
