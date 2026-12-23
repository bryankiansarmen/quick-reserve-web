-- Migration: 20261224000000_request_payment_holds.sql
-- Description: Record card holds for request-to-book bookings, and expire
--              requests the host does not answer.
--   - bookings.capture_method says how the booking is charged: 'automatic' at
--     checkout, 'manual' when the host accepts. It is set at creation, so
--     changing a listing's booking mode never affects existing bookings.
--   - authorize_booking() and release_booking() are called by the webhook
--     service when a card hold is placed and when it is released.
--   - run_booking_lifecycle() expires pending bookings by their hold and
--     deadline and no longer reads the listing's booking mode.
-- Existing rows keep capture_method = 'automatic', which is how their payment
-- intents were created.
-- Depends on: 20261223000001_booking_lifecycle.sql (bookings insert policy),
--             20261223000002_expire_started_slots.sql (run_booking_lifecycle)

alter table public.bookings
  add column capture_method text not null default 'automatic'
    check (capture_method in ('automatic', 'manual')),
  add column authorized_at timestamptz,
  add column respond_by timestamptz,
  add column accepted_at timestamptz,
  add column hold_released_at timestamptz,
  add column cancel_reason text
    check (cancel_reason in ('buyer_cancelled', 'seller_cancelled', 'declined', 'expired'));

comment on column public.bookings.capture_method is
  'automatic: charged at checkout. manual: held at checkout, charged when the host accepts.';
comment on column public.bookings.authorized_at is
  'When the card hold was recorded. Null means no hold was ever recorded.';
comment on column public.bookings.respond_by is
  'When an unanswered request expires. Set together with authorized_at.';
comment on column public.bookings.accepted_at is
  'When the host accepted the request. The booking is confirmed once the charge succeeds.';
comment on column public.bookings.hold_released_at is
  'When the release of the payment intent was recorded.';
comment on column public.bookings.cancel_reason is
  'Why the booking was cancelled. Null on cancellations that predate this column.';

-- Same policy as in 20261223000001, plus the capture_method check.
drop policy "buyers create own bookings" on public.bookings;
create policy "buyers create own bookings" on public.bookings for insert to authenticated
  with check (
    buyer_id = (select auth.uid()) and status = 'pending'
    and exists (
      select 1 from public.availability_slots s join public.listings l on l.id = s.listing_id
      where s.id = bookings.slot_id and l.id = bookings.listing_id
        and l.status = 'published' and not s.is_booked
        and l.price_cents = bookings.amount_cents
        and s.start_time > now()
        and (bookings.capture_method = 'manual') = (l.booking_mode = 'request')));

grant insert (capture_method) on public.bookings to authenticated;

-- Records a card hold and sets the host's deadline: the slot start, or two
-- hours before the hold expires, whichever is earlier. p_capture_before is when
-- the hold expires; when it is null the host gets four days. The outcome tells
-- the webhook service what to do next; 'cancelled' makes it release the hold:
--   authorized          the booking was pending and the hold is now recorded
--   already_authorized  the hold was already recorded; the deadline is unchanged
--   already_confirmed   the booking is confirmed or completed
--   cancelled           cancelled already, or cancelled now because the
--                       deadline had passed
--   not_found           no booking has this payment intent
create function public.authorize_booking(
  p_payment_intent_id text,
  p_capture_before timestamptz
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
  v_respond_by timestamptz;
  v_outcome text;
begin
  -- The row lock serialises this with the other booking functions and with
  -- other deliveries of the same event. The slot is only read, never locked.
  select * into v_booking
  from public.bookings
  where stripe_payment_intent_id = p_payment_intent_id
  for update;

  if not found then
    return jsonb_build_object(
      'outcome', 'not_found', 'booking_id', null, 'respond_by', null);
  end if;

  if v_booking.status <> 'pending' or v_booking.authorized_at is not null then
    return jsonb_build_object(
      'outcome', case
        when v_booking.status = 'cancelled' then 'cancelled'
        when v_booking.status = 'pending' then 'already_authorized'
        else 'already_confirmed' end,
      'booking_id', v_booking.id,
      'respond_by', v_booking.respond_by);
  end if;

  select least(
    s.start_time,
    coalesce(p_capture_before - interval '2 hours', now() + interval '4 days'))
  into v_respond_by
  from public.availability_slots s
  where s.id = v_booking.slot_id;

  -- authorized_at is set even when the deadline has passed: the hold exists on
  -- the buyer's card and still has to be released.
  if v_respond_by <= now() then
    v_outcome := 'cancelled';
    update public.bookings
    set status = 'cancelled',
        cancel_reason = 'expired',
        authorized_at = now(),
        respond_by = v_respond_by
    where id = v_booking.id;
  else
    v_outcome := 'authorized';
    update public.bookings
    set authorized_at = now(),
        respond_by = v_respond_by
    where id = v_booking.id;
  end if;

  return jsonb_build_object(
    'outcome', v_outcome, 'booking_id', v_booking.id, 'respond_by', v_respond_by);
end;
$$;

-- Records that a payment intent was cancelled, so nothing is held or charged:
--   released           the booking is cancelled; a pending one is cancelled now
--                      with reason 'expired', others keep the reason they had
--   already_confirmed  the booking is confirmed or completed and is unchanged
--   not_found          no booking has this payment intent
-- Pending bookings never hold is_booked, so there is no slot to release.
create function public.release_booking(p_payment_intent_id text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_booking public.bookings%rowtype;
begin
  -- See authorize_booking() for the lock.
  select * into v_booking
  from public.bookings
  where stripe_payment_intent_id = p_payment_intent_id
  for update;

  if not found then
    return jsonb_build_object(
      'outcome', 'not_found', 'booking_id', null,
      'capture_method', null, 'cancel_reason', null);
  end if;

  if v_booking.status in ('pending', 'cancelled') and v_booking.hold_released_at is null then
    update public.bookings
    set status = 'cancelled',
        cancel_reason = case when status = 'pending' then 'expired' else cancel_reason end,
        hold_released_at = now()
    where id = v_booking.id
    returning * into v_booking;
  end if;

  return jsonb_build_object(
    'outcome', case when v_booking.status = 'cancelled'
      then 'released' else 'already_confirmed' end,
    'booking_id', v_booking.id,
    'capture_method', v_booking.capture_method,
    'cancel_reason', v_booking.cancel_reason);
end;
$$;

revoke execute on function public.authorize_booking(text, timestamptz) from public, anon, authenticated;
grant execute on function public.authorize_booking(text, timestamptz) to service_role;
revoke execute on function public.release_booking(text) from public, anon, authenticated;
grant execute on function public.release_booking(text) to service_role;

-- Cancels pending bookings that can no longer go ahead, and completes paid
-- bookings whose slot has ended. Pending bookings never hold is_booked, so
-- there is no slot to release. "create or replace" keeps the service_role-only
-- execute grant from 20261223000001.
--
-- Without a card hold, a booking expires after 30 minutes or when its slot
-- starts. With one, it expires at respond_by. An accepted request gets an hour
-- from acceptance for its charge to be recorded.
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
  set status = 'cancelled',
      cancel_reason = 'expired'
  from public.availability_slots s
  where s.id = b.slot_id
    and b.status = 'pending'
    and ((b.authorized_at is null
        and (b.created_at <= now() - interval '30 minutes' or s.start_time <= now()))
      or (b.authorized_at is not null
        and b.respond_by <= now()
        and (b.accepted_at is null or b.accepted_at <= now() - interval '1 hour')));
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
