-- Migration: 20261223000001_booking_lifecycle.sql
-- Description: Make payment confirmation atomic, and expire and complete
--              bookings on a schedule.
--   - bookings.confirmed_at records that a payment was confirmed. A seller can
--     set status = 'confirmed' without one; only confirm_booking() sets this.
--   - confirm_booking() is called by the webhook service on a successful payment.
--   - run_booking_lifecycle() runs every five minutes through pg_cron.
--   - Buyers may no longer book a slot that has already started.
-- Depends on: 20260801000000_cancel_booking_function.sql (cancel_booking),
--             20261223000000_harden_write_policies.sql (bookings policies)

alter table public.bookings add column confirmed_at timestamptz;

comment on column public.bookings.confirmed_at is
  'When payment was confirmed. Null means no payment was ever recorded.';

-- Cancelled rows are included so that a redelivered payment event for a
-- historical cancellation cannot trigger a refund. The trigger is off so that
-- the backfill does not overwrite updated_at.
alter table public.bookings disable trigger trg_bookings_updated_at;
update public.bookings
set confirmed_at = updated_at
where status in ('confirmed', 'completed', 'cancelled');
alter table public.bookings enable trigger trg_bookings_updated_at;

-- Duplicates the index behind the unique constraint on the same column.
drop index public.idx_bookings_stripe_payment_intent_id;

-- Same policy as in 20261223000000, plus the start_time check.
drop policy "buyers create own bookings" on public.bookings;
create policy "buyers create own bookings" on public.bookings for insert to authenticated
  with check (
    buyer_id = (select auth.uid()) and status = 'pending'
    and exists (
      select 1 from public.availability_slots s join public.listings l on l.id = s.listing_id
      where s.id = bookings.slot_id and l.id = bookings.listing_id
        and l.status = 'published' and not s.is_booked
        and l.price_cents = bookings.amount_cents
        and s.start_time > now()));

-- Records a successful payment. The outcome tells the webhook service what to
-- do next; 'cancelled_before_payment' makes it issue a refund:
--   confirmed                 the booking was pending
--   already_confirmed         the booking was already confirmed or completed
--   cancelled_before_payment  cancelled, and no payment was ever recorded
--   cancelled_after_payment   cancelled after its payment was recorded
--   not_found                 no booking has this payment intent
-- Cancelled bookings and their slots are left alone: the slot may since have
-- been booked by someone else.
create function public.confirm_booking(p_payment_intent_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
begin
  -- The row lock serialises this with cancel_booking() and with other
  -- deliveries of the same event. Both functions lock the booking, then the slot.
  select * into v_booking
  from public.bookings
  where stripe_payment_intent_id = p_payment_intent_id
  for update;

  if not found then
    return jsonb_build_object('outcome', 'not_found', 'booking_id', null);
  end if;

  if v_booking.status = 'cancelled' then
    return jsonb_build_object(
      'outcome', case when v_booking.confirmed_at is null
        then 'cancelled_before_payment' else 'cancelled_after_payment' end,
      'booking_id', v_booking.id);
  end if;

  update public.bookings
  set status = case when status = 'pending' then 'confirmed' else status end,
      confirmed_at = coalesce(confirmed_at, now())
  where id = v_booking.id
    and (status = 'pending' or confirmed_at is null);

  update public.availability_slots
  set is_booked = true
  where id = v_booking.slot_id and not is_booked;

  return jsonb_build_object(
    'outcome', case when v_booking.status = 'pending'
      then 'confirmed' else 'already_confirmed' end,
    'booking_id', v_booking.id);
end;
$$;

-- Cancels unpaid bookings that can no longer go ahead, and completes paid
-- bookings whose slot has ended. Pending bookings never hold is_booked, so
-- there is no slot to release.
create function public.run_booking_lifecycle()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_expired integer;
  v_completed integer;
begin
  update public.bookings b
  set status = 'cancelled'
  from public.listings l, public.availability_slots s
  where l.id = b.listing_id
    and s.id = b.slot_id
    and b.status = 'pending'
    and ((l.booking_mode = 'instant' and b.created_at <= now() - interval '30 minutes')
      or (l.booking_mode = 'request' and s.start_time <= now()));
  get diagnostics v_expired = row_count;

  -- confirmed_at is required: a booking the seller accepted but nobody paid for
  -- must not become completed, because completed bookings can be reviewed.
  update public.bookings b
  set status = 'completed'
  from public.availability_slots s
  where s.id = b.slot_id
    and b.status = 'confirmed'
    and b.confirmed_at is not null
    and s.end_time <= now();
  get diagnostics v_completed = row_count;

  return jsonb_build_object('expired', v_expired, 'completed', v_completed);
end;
$$;

revoke execute on function public.confirm_booking(text) from public, anon, authenticated;
grant execute on function public.confirm_booking(text) to service_role;
revoke execute on function public.run_booking_lifecycle() from public, anon, authenticated;
grant execute on function public.run_booking_lifecycle() to service_role;

create extension if not exists pg_cron;
select cron.schedule('booking-lifecycle', '*/5 * * * *', 'select public.run_booking_lifecycle()');
