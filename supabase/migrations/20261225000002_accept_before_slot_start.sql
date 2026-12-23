-- Migration: 20261225000002_accept_before_slot_start.sql
-- Description: Stop accepting a request once its slot has started.
--   - accept_booking() raises BKC05 when the slot has started, including on a
--     repeat accept, so a failed charge can no longer be retried after the start.
--     A slot that starts exactly now counts as started.
--   - A first accept still gets BKC06 when respond_by has passed, and that check
--     comes first. respond_by is never later than the slot start, so BKC05 on a
--     first accept is only a safeguard.
--   - decline_booking() is unchanged, so the check lives here and not in
--     lock_request_for_seller().
--   - The slot needs no row lock: its times cannot be edited through the API.
-- Depends on: 20261224000001_seller_decisions.sql (accept_booking),
--             20261225000000_immutable_slots.sql (slot times are fixed)

-- Records that the host accepted, and returns the payment intent to charge. The
-- booking stays pending until confirm_booking() records the charge. Accepting
-- again while it is pending succeeds and changes nothing, even after
-- respond_by, so a failed charge can be retried, but not once the slot has
-- started. Raises the errors of lock_request_for_seller(), and:
--   BKC06  respond_by has passed (first accept only)
--   BKC05  the slot has started
create or replace function public.accept_booking(p_booking_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_slot_start timestamptz;
begin
  v_booking := public.lock_request_for_seller(p_booking_id);

  if v_booking.accepted_at is null and v_booking.respond_by <= now() then
    raise exception 'response_window_closed' using errcode = 'BKC06';
  end if;

  select start_time into v_slot_start
  from public.availability_slots
  where id = v_booking.slot_id;

  if v_slot_start <= now() then
    raise exception 'slot_started' using errcode = 'BKC05';
  end if;

  if v_booking.accepted_at is null then
    update public.bookings
    set accepted_at = now()
    where id = v_booking.id;
  end if;

  return jsonb_build_object(
    'stripe_payment_intent_id', v_booking.stripe_payment_intent_id);
end;
$$;

revoke execute on function public.accept_booking(uuid) from public, anon, service_role;
grant execute on function public.accept_booking(uuid) to authenticated;
