-- Migration: 20261225000001_buyers_read_booked_listings.sql
-- Description: Buyers keep access to the listing and slot of every booking they
--              made, whatever the listing's status.
--   - booked_listing_ids() and booked_slot_ids() return the ids from the
--     caller's own bookings, in any status.
--   - Two extra select policies, for signed-in users, let a buyer read those
--     listings and slots. Nothing else is opened: the listing's other slots
--     and other people's bookings stay hidden, and an unpublished listing is
--     still not readable by anyone else.
--   - The existing select policies are unchanged, so signed-out visitors still
--     read published listings and their slots only.
-- Why functions: a policy on listings that queried bookings directly would fail
-- with "infinite recursion detected", because the bookings policies read
-- listings. The functions run as their owner, so they do not re-enter the
-- policies. Used as `id in (select public.booked_listing_ids())`, Postgres
-- evaluates each function once per query.
-- Depends on: 20260724000000_create_listings_table.sql,
--             20260725000001_create_availability_slots_table.sql,
--             20260730000000_create_bookings_table.sql

create function public.booked_listing_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.listing_id
  from public.bookings b
  where b.buyer_id = (select auth.uid());
$$;

create function public.booked_slot_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.slot_id
  from public.bookings b
  where b.buyer_id = (select auth.uid());
$$;

revoke execute on function public.booked_listing_ids()
  from public, anon, service_role;
revoke execute on function public.booked_slot_ids()
  from public, anon, service_role;
grant execute on function public.booked_listing_ids() to authenticated;
grant execute on function public.booked_slot_ids() to authenticated;

create policy "buyers read booked listings" on public.listings
  for select to authenticated
  using (id in (select public.booked_listing_ids()));

create policy "buyers read booked slots" on public.availability_slots
  for select to authenticated
  using (id in (select public.booked_slot_ids()));
