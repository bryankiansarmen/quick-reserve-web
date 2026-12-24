-- Migration: 20261229000000_least_privilege_grants.sql
-- Description: Give API users only the table privileges the app uses.
--   - Visitors who are not signed in can only read profiles, listings and
--     reviews.
--   - Signed-in users keep the writes that row policies allow. They can no
--     longer attempt to delete profiles, or to change or delete reviews; no
--     policy allowed either.
--   - Row policies, functions and service_role are unchanged.
-- Depends on: 20260723000000_create_profiles_table.sql,
--             20260724000000_create_listings_table.sql,
--             20260731000001_create_reviews_table.sql

revoke all on public.profiles, public.listings, public.reviews
  from public, anon, authenticated;

grant select on public.profiles, public.listings, public.reviews to anon;
grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.listings to authenticated;
grant select, insert on public.reviews to authenticated;

-- These two have column-level insert grants, which "revoke all" would remove.
revoke references, trigger on public.bookings, public.availability_slots
  from public, anon, authenticated;
