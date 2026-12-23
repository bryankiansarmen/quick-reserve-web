-- Migration: 20261223000002_expire_started_slots.sql
-- Description: Stop accepting a payment for a slot that is already over.
--   - run_booking_lifecycle() cancels any pending booking once its slot has
--     started, whatever the listing's booking mode.
--   - confirm_booking() cancels a pending booking whose slot has ended and
--     returns 'cancelled_before_payment', so the webhook service refunds it.
-- Both keep their signatures, so "create or replace" keeps the
-- service_role-only execute grants from 20261223000001.
-- Depends on: 20261223000001_booking_lifecycle.sql

-- Records a successful payment. The outcome tells the webhook service what to
-- do next; 'cancelled_before_payment' makes it issue a refund:
--   confirmed                 the booking was pending
--   already_confirmed         the booking was already confirmed or completed
--   cancelled_before_payment  cancelled, and no payment was ever recorded; this
--                             includes a pending booking whose slot has ended
--   cancelled_after_payment   cancelled after its payment was recorded
--   not_found                 no booking has this payment intent
-- The slot of a cancelled booking is left alone: it may since have been booked
-- by someone else.
create or replace function public.confirm_booking(p_payment_intent_id text)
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

  -- Too late to provide the service. confirmed_at stays null, so a repeat call
  -- returns the same outcome from the branch above.
  --
  -- Only pending bookings are cancelled here. A confirmed booking with a null
  -- confirmed_at may have been paid through the old webhook, which did not set
  -- that column, so it must stay confirmed and must not be refunded.
  if v_booking.status = 'pending' and exists (
    select 1 from public.availability_slots s
    where s.id = v_booking.slot_id and s.end_time <= now()
  ) then
    update public.bookings
    set status = 'cancelled'
    where id = v_booking.id;

    return jsonb_build_object(
      'outcome', 'cancelled_before_payment', 'booking_id', v_booking.id);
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
create or replace function public.run_booking_lifecycle()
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
    and (s.start_time <= now()
      or (l.booking_mode = 'instant' and b.created_at <= now() - interval '30 minutes'));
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
