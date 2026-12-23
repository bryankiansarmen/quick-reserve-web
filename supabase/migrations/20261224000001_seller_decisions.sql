-- Migration: 20261224000001_seller_decisions.sql
-- Description: Decide booking requests through functions instead of direct
--              updates.
--   - accept_booking() and decline_booking() are called by the listing's seller
--     on a request that has a card hold.
--   - cancel_booking() also records who cancelled, in cancel_reason, and only
--     signed-in users may call it. It takes the status the caller saw, and
--     refuses with BKC07 when a booking seen as pending is now confirmed.
--   - Signed-in users can no longer update bookings directly, so a booking is
--     only ever confirmed by confirm_booking(), once it is paid.
--   - A card hold can no longer be recorded without its respond_by deadline.
-- Depends on: 20260801000000_cancel_booking_function.sql (cancel_booking),
--             20261223000000_harden_write_policies.sql (bookings update policy),
--             20261224000000_request_payment_holds.sql (card hold columns)

drop policy "sellers update booking status on own listings" on public.bookings;
revoke update on public.bookings from authenticated;

-- Every card hold has a deadline, so every unanswered request expires.
alter table public.bookings
  add constraint bookings_hold_has_deadline
    check ((authorized_at is null) = (respond_by is null));

-- Locks and returns a request that its seller may decide, for accept_booking()
-- and decline_booking(). It is internal: no API role may execute it. Raises:
--   BKC01  the caller is not signed in
--   BKC02  no such booking
--   BKC03  the caller is not the seller of the booking's listing
--   BKC04  the booking is not a pending request with a card hold
-- Whether a booking is a request depends on its own capture_method, never on
-- the listing's current booking mode.
create function public.lock_request_for_seller(p_booking_id uuid)
returns public.bookings
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_seller_id uuid;
  v_caller uuid := auth.uid();
begin
  if v_caller is null then
    raise exception 'not_authenticated' using errcode = 'BKC01';
  end if;

  -- The row lock lasts until the calling transaction ends and serialises the
  -- decision with the other booking functions.
  select * into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'booking_not_found' using errcode = 'BKC02';
  end if;

  select seller_id into v_seller_id
  from public.listings
  where id = v_booking.listing_id;

  if v_caller is distinct from v_seller_id then
    raise exception 'not_authorized' using errcode = 'BKC03';
  end if;

  if v_booking.capture_method <> 'manual'
    or v_booking.status <> 'pending'
    or v_booking.authorized_at is null
  then
    raise exception 'invalid_booking_status' using errcode = 'BKC04';
  end if;

  return v_booking;
end;
$$;

-- Records that the host accepted, and returns the payment intent to charge. The
-- booking stays pending until confirm_booking() records the charge. Accepting
-- again while it is pending succeeds and changes nothing, even after
-- respond_by, so a failed charge can be retried. Raises the errors of
-- lock_request_for_seller(), and BKC06 when respond_by has passed.
create function public.accept_booking(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
begin
  v_booking := public.lock_request_for_seller(p_booking_id);

  if v_booking.accepted_at is null then
    if v_booking.respond_by <= now() then
      raise exception 'response_window_closed' using errcode = 'BKC06';
    end if;

    update public.bookings
    set accepted_at = now()
    where id = v_booking.id;
  end if;

  return jsonb_build_object(
    'stripe_payment_intent_id', v_booking.stripe_payment_intent_id);
end;
$$;

-- Cancels a request the host turned down, and returns the payment intent whose
-- hold must be released. Raises the errors of lock_request_for_seller(), and
-- BKC04 for an accepted request, because its charge may be under way. Pending
-- bookings never hold is_booked, so there is no slot to release.
create function public.decline_booking(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
begin
  v_booking := public.lock_request_for_seller(p_booking_id);

  if v_booking.accepted_at is not null then
    raise exception 'invalid_booking_status' using errcode = 'BKC04';
  end if;

  update public.bookings
  set status = 'cancelled',
      cancel_reason = 'declined'
  where id = v_booking.id;

  return jsonb_build_object(
    'stripe_payment_intent_id', v_booking.stripe_payment_intent_id);
end;
$$;

-- Same function as in 20260801000000, plus cancel_reason, an empty search_path
-- and p_expected_status, the status the caller saw. Raises:
--   BKC01  the caller is not signed in
--   BKC02  no such booking
--   BKC03  the caller is neither the buyer nor the listing's seller
--   BKC04  the booking is not pending or confirmed
--   BKC05  the slot has started
--   BKC07  the caller saw a pending booking, but it is confirmed: it is paid,
--          and cancelling it refunds nothing, so the caller must decide again
-- Without p_expected_status that last check is skipped. The one-argument
-- version is dropped, because a call without a status would match both.
-- A caller who is both buyer and seller counts as the buyer.
-- An accepted request can still be cancelled: if its charge lands afterwards,
-- confirm_booking() returns 'cancelled_before_payment' and it is refunded.
drop function public.cancel_booking(uuid);

create function public.cancel_booking(p_booking_id uuid, p_expected_status text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_seller_id uuid;
  v_slot_start timestamptz;
  v_caller uuid := auth.uid();
begin
  if v_caller is null then
    raise exception 'not_authenticated' using errcode = 'BKC01';
  end if;

  select * into v_booking
  from public.bookings
  where id = p_booking_id
  for update;

  if not found then
    raise exception 'booking_not_found' using errcode = 'BKC02';
  end if;

  select seller_id into v_seller_id
  from public.listings
  where id = v_booking.listing_id;

  if v_caller <> v_booking.buyer_id and v_caller <> v_seller_id then
    raise exception 'not_authorized' using errcode = 'BKC03';
  end if;

  if v_booking.status not in ('pending', 'confirmed') then
    raise exception 'invalid_booking_status' using errcode = 'BKC04';
  end if;

  select start_time into v_slot_start
  from public.availability_slots
  where id = v_booking.slot_id;

  if v_slot_start <= now() then
    raise exception 'cancellation_window_closed' using errcode = 'BKC05';
  end if;

  if p_expected_status = 'pending' and v_booking.status = 'confirmed' then
    raise exception 'booking_status_changed' using errcode = 'BKC07';
  end if;

  update public.bookings
  set status = 'cancelled',
      cancel_reason = case when v_caller = v_booking.buyer_id
        then 'buyer_cancelled' else 'seller_cancelled' end
  where id = p_booking_id;

  update public.availability_slots
  set is_booked = false
  where id = v_booking.slot_id;

  return to_jsonb(json_build_object(
    'previous_status', v_booking.status,
    'stripe_payment_intent_id', v_booking.stripe_payment_intent_id,
    'cancelled_by', case when v_caller = v_booking.buyer_id then 'buyer' else 'seller' end
  ));
end;
$$;

revoke execute on function public.lock_request_for_seller(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.accept_booking(uuid) from public, anon, service_role;
grant execute on function public.accept_booking(uuid) to authenticated;
revoke execute on function public.decline_booking(uuid) from public, anon, service_role;
grant execute on function public.decline_booking(uuid) to authenticated;
revoke execute on function public.cancel_booking(uuid, text) from public, anon, service_role;
grant execute on function public.cancel_booking(uuid, text) to authenticated;
