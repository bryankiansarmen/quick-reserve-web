-- Migration: 20261228000000_record_late_payment_reason.sql
-- Description: Record why a late payment cancelled a booking.
--   - confirm_booking() sets cancel_reason = 'expired' when it cancels a
--     pending booking whose slot has ended, so the host's booking card can say
--     that the payment wasn't completed in time.
--   - Fills the reason in for accepted requests it had already cancelled.
--   - The signature is unchanged, so "create or replace" keeps the
--     service_role-only execute grant from 20261223000001.
-- Depends on: 20261223000002_expire_started_slots.sql (confirm_booking),
--             20261224000000_request_payment_holds.sql (accepted_at, cancel_reason),
--             20261224000001_seller_decisions.sql (the functions that set them)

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
    set status = 'cancelled', cancel_reason = 'expired'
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

-- accepted_at and cancel_reason were added together, and every other function
-- that cancels an accepted request records a reason, so these rows can only
-- come from the late-payment branch above.
update public.bookings
set cancel_reason = 'expired'
where status = 'cancelled'
  and cancel_reason is null
  and accepted_at is not null
  and confirmed_at is null;
