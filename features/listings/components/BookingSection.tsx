'use client'

import { useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { CircleAlert, Clock, Zap } from 'lucide-react'
import { AvailabilityCalendar } from './AvailabilityCalendar'
import { Button } from '@/components/ui/Button'
import { formatPrice } from '@/lib/utils/currency'
import type { AvailabilitySlot } from '../types'

interface BookingSectionProps {
  listingId: string
  bookingMode: 'instant' | 'request'
  slots: AvailabilitySlot[]
  isAuthenticated: boolean
  priceCents: number
  /** Server-rendered content (gallery, description) placed above the picker in the left columns. */
  main?: ReactNode
  /** Server-rendered content (SellerInfoCard) placed under the booking panel in the right column. */
  aside?: ReactNode
}

type BookingState = {
  status: 'idle' | 'submitting'
  error: string | null
}

const EMPTY_COPY = 'No available time slots for this listing right now.'

/**
 * BookingSection: the listing detail page's `lg:grid-cols-3` body.
 *
 * The slot picker and the booking panel share selection state, so this one
 * client component owns the whole grid:
 * - Left (2 cols): `main` (gallery + description), then the Availability picker
 * - Right (1 col, sticky at lg): booking panel (price, mode badge, selection
 *   summary, CTA, inline error, terms), then `aside` (SellerInfoCard)
 * - Below lg: a fixed bottom bar with price, a short summary and the CTA
 *
 * Booking: "Book Now" / "Request to Book" creates a booking via `POST /api/bookings`.
 * Handles unauthenticated users (redirect to login), slot-unavailable (409) and
 * generic errors inline. On success, navigates to the checkout page.
 */
export function BookingSection({
  listingId,
  bookingMode,
  slots,
  isAuthenticated,
  priceCents,
  main,
  aside,
}: BookingSectionProps) {
  const router = useRouter()
  const [selectedSlotId, setSelectedSlotId] = useState<string | null>(null)
  const [state, setState] = useState<BookingState>({ status: 'idle', error: null })

  const selectedSlot = slots.find(slot => slot.id === selectedSlotId) ?? null
  const hasAvailableSlots = slots.some(slot => !slot.is_booked)
  const isInstant = bookingMode === 'instant'
  const ctaLabel = isInstant ? 'Book Now' : 'Request to Book'
  const price = formatPrice(priceCents)

  async function handleBook() {
    if (!selectedSlotId) {
      setState({ status: 'idle', error: 'Please select a time slot first.' })
      return
    }

    if (!isAuthenticated) {
      const redirectTo = `/listings/${listingId}`
      router.push(`/login?redirectTo=${encodeURIComponent(redirectTo)}`)
      return
    }

    setState({ status: 'submitting', error: null })

    try {
      const response = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listing_id: listingId, slot_id: selectedSlotId }),
      })

      const data = await response.json()

      if (response.ok && data.booking_id) {
        router.push(`/checkout/${data.booking_id}`)
        return
      }

      if (response.status === 409 && data.error?.code === 'SLOT_UNAVAILABLE') {
        setState({
          status: 'idle',
          error:
            data.error.message ||
            'This slot is no longer available. Please choose a different time slot.',
        })
        return
      }

      if (response.status === 401) {
        const redirectTo = `/listings/${listingId}`
        router.push(`/login?redirectTo=${encodeURIComponent(redirectTo)}`)
        return
      }

      setState({
        status: 'idle',
        error:
          data.error?.message ||
          'Something went wrong creating your booking. Please try again.',
      })
    } catch {
      setState({
        status: 'idle',
        error: 'Network error. Please check your connection and try again.',
      })
    }
  }

  const cta = (
    <Button
      type="button"
      onClick={handleBook}
      disabled={!selectedSlotId}
      loading={state.status === 'submitting'}
      loadingLabel={isInstant ? 'Booking…' : 'Sending request…'}
      size="lg"
      fullWidth
    >
      {ctaLabel}
    </Button>
  )

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
      {/* Left: server-rendered content, then the picker */}
      <div className="space-y-8 lg:col-span-2">
        {main}
        <section className={main ? 'border-t border-default pt-8' : undefined}>
          <AvailabilityCalendar
            slots={slots}
            selectedSlotId={selectedSlotId}
            onSlotSelect={id => {
              setSelectedSlotId(id)
              setState(prev => (prev.error ? { status: 'idle', error: null } : prev))
            }}
          />
        </section>
      </div>

      {/* Right: booking panel (sticky at lg) with the host card under it.
          The wrapper is what sticks, so the host card never scrolls beneath the panel. */}
      <div className="lg:col-span-1">
        <div className="space-y-6 lg:sticky lg:top-20">
          <section
            data-testid="booking-panel"
            aria-label="Booking"
            className="space-y-5 rounded-2xl border border-default bg-surface p-6 shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-fg">
                <span className="text-3xl font-bold">{price}</span>
                <span className="ml-1 text-base text-fg-muted">/hour</span>
              </p>
              <BookingModeBadge isInstant={isInstant} />
            </div>

            <p className="text-sm text-fg-muted" aria-live="polite">
              {selectedSlot ? (
                <span className="font-medium text-fg">
                  Selected: {formatSlotSummary(selectedSlot)}
                </span>
              ) : hasAvailableSlots ? (
                'Select a time slot to continue.'
              ) : (
                EMPTY_COPY
              )}
            </p>

            {/* Below lg the mobile bar carries the only CTA (one primary action per screen). */}
            <div className="hidden lg:block">{cta}</div>

            {state.error && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-fg dark:bg-danger/20"
              >
                <CircleAlert className="mt-0.5 h-4 w-4 flex-shrink-0 text-danger" aria-hidden="true" />
                <span>{state.error}</span>
              </div>
            )}

            <div className="space-y-1 border-t border-default pt-4 text-sm text-fg-muted">
              <p>
                {isInstant
                  ? "You'll be charged after confirming on the next page."
                  : "You won't be charged until the host accepts."}
              </p>
              <p>You can cancel any time before your booking starts.</p>
            </div>
          </section>

          {aside}
        </div>
      </div>

      {/* Mobile: fixed bottom bar. No live region here; the panel's summary is the only one. */}
      <div
        data-testid="mobile-booking-bar"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-default bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_12px_rgb(15_23_42/0.08)] lg:hidden"
      >
        <div className="mx-auto flex max-w-7xl items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-fg">
              <span className="text-lg font-bold">{price}</span>
              <span className="ml-1 text-sm text-fg-muted">/hour</span>
            </p>
            {state.error ? (
              <p className="flex items-start gap-1 text-sm text-fg">
                <CircleAlert className="mt-0.5 h-4 w-4 flex-shrink-0 text-danger" aria-hidden="true" />
                <span className="line-clamp-2">{state.error}</span>
              </p>
            ) : (
              <p className="line-clamp-2 text-sm text-fg-muted">
                {selectedSlot
                  ? formatSlotSummary(selectedSlot)
                  : hasAvailableSlots
                    ? 'Select a time'
                    : EMPTY_COPY}
              </p>
            )}
          </div>
          <div className="flex-shrink-0">{cta}</div>
        </div>
      </div>
    </div>
  )
}

function BookingModeBadge({ isInstant }: { isInstant: boolean }) {
  const Icon = isInstant ? Zap : Clock
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium text-fg ${
        isInstant ? 'bg-success/10 dark:bg-success/20' : 'bg-warning/10 dark:bg-warning/20'
      }`}
    >
      <Icon className={`h-3.5 w-3.5 ${isInstant ? 'text-success' : 'text-warning'}`} aria-hidden="true" />
      {isInstant ? 'Instant Book' : 'Request to Book'}
    </span>
  )
}

function formatSlotSummary(slot: AvailabilitySlot): string {
  const start = new Date(slot.start_time)
  const end = new Date(slot.end_time)
  const date = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(start)
  const time = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(start)
  const endTime = new Intl.DateTimeFormat(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  }).format(end)
  return `${date} · ${time} – ${endTime}`
}
