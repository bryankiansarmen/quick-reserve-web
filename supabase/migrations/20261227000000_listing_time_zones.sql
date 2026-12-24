-- Migration: 20261227000000_listing_time_zones.sql
-- Description: Give each listing a time zone, and correct the stored slot times.
--   - listings.time_zone is an IANA zone name. The default keeps clients that do
--     not send a zone working. It must be a known zone, and it cannot change
--     while the listing has slots, because that would relabel them.
--   - Slot times were stored as if the venue's local time were UTC. They are
--     read back as local times in the listing's zone, once, past slots included.
--     Deadlines of open requests are capped at the corrected slot start.
--   - availability_slots.local_date is the date of the slot start at the venue,
--     for searching by date. A trigger fills it; API roles cannot write it.
-- Run once only: a second correction would move every slot again.
-- published_listings_with_rating is unchanged: search does not need the zone.
-- Depends on: 20260725000001_create_availability_slots_table.sql,
--             20261224000000_request_payment_holds.sql (respond_by),
--             20261225000000_immutable_slots.sql (column privileges)

alter table public.listings
  add column time_zone text not null default 'Asia/Manila';
alter table public.availability_slots
  add column local_date date;

comment on column public.listings.time_zone is
  'IANA time zone of the venue. Fixed while the listing has slots.';
comment on column public.availability_slots.local_date is
  'Date of start_time in the listing''s time zone. Set by a trigger.';

-- One block, so the correction applies completely or not at all. The constraint
-- is dropped first because it is checked row by row: a slot may move onto the
-- old time of another slot that has not moved yet.
do $$
begin
  alter table public.availability_slots drop constraint no_overlapping_slots;

  update public.availability_slots s
  set start_time = (s.start_time at time zone 'UTC') at time zone l.time_zone,
      end_time   = (s.end_time   at time zone 'UTC') at time zone l.time_zone
  from public.listings l
  where l.id = s.listing_id;

  alter table public.availability_slots
    add constraint no_overlapping_slots exclude using gist (
      listing_id with =, tstzrange(start_time, end_time) with &&);

  update public.availability_slots s
  set local_date = (s.start_time at time zone l.time_zone)::date
  from public.listings l
  where l.id = s.listing_id;

  update public.bookings b
  set respond_by = least(b.respond_by, s.start_time)
  from public.availability_slots s
  where s.id = b.slot_id and b.status = 'pending' and b.respond_by is not null;
end $$;

-- A check instead of "not null", so that generated insert types leave the column
-- optional: the trigger below fills it.
alter table public.availability_slots
  add constraint availability_slots_local_date_set check (local_date is not null);

create index idx_availability_slots_local_date
  on public.availability_slots (local_date, listing_id);

-- The share lock makes a zone change wait for this insert, and this insert wait
-- for a zone change, so local_date always matches the listing's zone.
create function public.set_slot_local_date()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_time_zone text;
begin
  select l.time_zone into v_time_zone
  from public.listings l
  where l.id = new.listing_id
  for share;

  new.local_date := (new.start_time at time zone v_time_zone)::date;
  return new;
end;
$$;

create trigger trg_availability_slots_local_date
  before insert or update of start_time, listing_id on public.availability_slots
  for each row execute function public.set_slot_local_date();

-- Raises:
--   22023  the zone is not a known zone name
--   LST01  the listing has slots, so its zone cannot change
create function public.check_listing_time_zone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.time_zone is not distinct from old.time_zone then
    return new;
  end if;

  if not exists (
    select 1 from pg_catalog.pg_timezone_names z where z.name = new.time_zone
  ) then
    raise exception 'unknown_time_zone' using errcode = '22023';
  end if;

  if tg_op = 'UPDATE' and exists (
    select 1 from public.availability_slots s where s.listing_id = new.id
  ) then
    raise exception 'time_zone_locked' using errcode = 'LST01';
  end if;

  return new;
end;
$$;

create trigger trg_listings_time_zone
  before insert or update of time_zone on public.listings
  for each row execute function public.check_listing_time_zone();

revoke execute on function public.set_slot_local_date() from public, anon, authenticated;
revoke execute on function public.check_listing_time_zone() from public, anon, authenticated;
