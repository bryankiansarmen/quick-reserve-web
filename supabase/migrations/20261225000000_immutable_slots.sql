-- Migration: 20261225000000_immutable_slots.sql
-- Description: Make availability slots immutable for API users.
--   - A slot's time, listing and booked flag can no longer be edited through
--     the API. To change a time, the seller deletes the slot and adds a new one.
--   - A new slot can only be created with its listing and times, so it always
--     starts unbooked.
--   - Only confirm_booking() and cancel_booking() change is_booked; they run as
--     their owner and are unaffected.
--   - Anonymous users can no longer delete slots (row policies already refused
--     it). Reading slots is unchanged, and so is deleting an unbooked slot.
-- Depends on: 20260725000001_create_availability_slots_table.sql,
--             20260731000000_grant_availability_slots_privileges.sql

-- Revoking at table level also removes column privileges, so the insert is
-- granted again, by column, afterwards.
revoke insert, update, truncate on public.availability_slots
  from public, anon, authenticated;
revoke delete on public.availability_slots from public, anon;

grant insert (listing_id, start_time, end_time)
  on public.availability_slots to authenticated;
