-- Migration: 20261226000000_search_performance.sql
-- Description: Let Postgres do the work of listing search.
--   - published_listings_with_rating is rebuilt with correlated subqueries
--     instead of a join and group by. Same columns, same types, same grants.
--     Because nothing is grouped, a filter or sort on a listing column is
--     applied to listings itself, and the rating subqueries run only for the
--     rows that are returned.
--   - search_published_listings(p_day) returns the view's rows, limited to
--     listings with a free slot starting on that UTC day when p_day is given.
--     The date filter is one EXISTS in SQL, so the app no longer fetches slot
--     rows and sends a long list of ids back.
--   - A composite index on availability_slots (listing_id, start_time) serves
--     that EXISTS; it replaces the single-column listing_id index, which it
--     covers. A partial index on listings serves the default "newest" sort.
-- Security: the view runs with its owner's rights, as before, so signed-out
--   visitors see ratings. The function is security invoker, so
--   availability_slots row-level security applies to the caller. Published
--   listings and their slots are readable by everyone, and the extra slots a
--   signed-in buyer or seller can read belong to unpublished listings or are
--   booked, so search returns the same rows to every caller.
-- No `set search_path` on the function, on purpose: a function with a
--   search_path setting cannot be inlined into the calling query, so the
--   filters on its result would run after a full scan. Every name in it is
--   schema-qualified instead.
-- Note: the function's row type follows the view. Changing the view's columns
--   later means dropping and recreating the function.
-- Depends on: 20260731000001_create_reviews_table.sql,
--             20260725000001_create_availability_slots_table.sql

create or replace view public.published_listings_with_rating as
select l.*,
  coalesce((select avg(r.rating) from public.bookings b
            join public.reviews r on r.booking_id = b.id where b.listing_id = l.id), 0) as avg_rating,
  (select count(*) from public.bookings b
   join public.reviews r on r.booking_id = b.id where b.listing_id = l.id) as review_count
from public.listings l
where l.status = 'published';

create function public.search_published_listings(p_day date default null)
returns setof public.published_listings_with_rating
language sql stable as $$
  select v.* from public.published_listings_with_rating v
  where p_day is null or exists (
    select 1 from public.availability_slots s
    where s.listing_id = v.id and not s.is_booked
      and s.start_time >= (p_day::timestamp at time zone 'UTC')
      and s.start_time < ((p_day + 1)::timestamp at time zone 'UTC'))
$$;
grant execute on function public.search_published_listings(date) to anon, authenticated;

create index idx_availability_slots_listing_start on public.availability_slots (listing_id, start_time);
drop index public.idx_availability_slots_listing_id;
create index idx_listings_published_newest on public.listings (created_at desc, id) where status = 'published';
