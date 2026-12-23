-- Migration: 20261226000000_search_performance.sql
-- Description: Make listing search cheaper.
--   - published_listings_with_rating is rebuilt with correlated subqueries
--     instead of a join and group by. Same columns and same types.
--     Because nothing is grouped, a filter or sort on a listing column is
--     applied to listings itself, and the rating subqueries run only for the
--     rows that are returned.
--   - A composite index on availability_slots (listing_id, start_time) serves
--     the "free slot on this day" filter; it replaces the single-column
--     listing_id index, which it covers. A partial index on listings serves
--     the default "newest" sort.
-- Security: the view runs with its owner's rights, as before, so signed-out
--   visitors see ratings. The view is read-only for API roles.
-- Depends on: 20260731000001_create_reviews_table.sql,
--             20260725000001_create_availability_slots_table.sql

revoke all on public.published_listings_with_rating from public, anon, authenticated;
grant select on public.published_listings_with_rating to anon, authenticated;

create or replace view public.published_listings_with_rating as
select l.*,
  coalesce((select avg(r.rating) from public.bookings b
            join public.reviews r on r.booking_id = b.id where b.listing_id = l.id), 0) as avg_rating,
  (select count(*) from public.bookings b
   join public.reviews r on r.booking_id = b.id where b.listing_id = l.id) as review_count
from public.listings l
where l.status = 'published';

create index idx_availability_slots_listing_start on public.availability_slots (listing_id, start_time);
drop index public.idx_availability_slots_listing_id;
create index idx_listings_published_newest on public.listings (created_at desc, id) where status = 'published';
