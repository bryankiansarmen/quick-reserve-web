'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import type { BookingStatus, UpdateBookingErrorResponse } from '../types'

interface CancelBookingButtonProps {
  bookingId: string
  /** The status shown to the user, so the server can refuse if it changed. */
  status: BookingStatus
}

/**
 * CancelBookingButton: the interactive cancel control shown on both the buyer
 * and seller booking cards while a booking is cancellable (pending/confirmed
 * and the slot has not started).
 *
 * Thin client island — asks for confirmation via the shared ConfirmDialog,
 * then calls PATCH /api/bookings/[id] with action `cancel` and refreshes the
 * route so the server components re-render with the booking cancelled. The
 * route is refreshed after an error too, since the booking may have changed;
 * the error message stays visible. A changed status is also shown as a toast,
 * because the seller page then moves the booking to its other list, which
 * remounts this button and drops the inline message.
 */
export function CancelBookingButton({ bookingId, status }: CancelBookingButtonProps) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const { show } = useToast()

  const handleCancel = () => {
    setErrorMessage(null)
    startTransition(async () => {
      try {
        const response = await fetch(`/api/bookings/${bookingId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'cancel', expected_status: status }),
        })

        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as
            | { error?: Partial<UpdateBookingErrorResponse> }
            | null
          const message = body?.error?.message ?? 'Something went wrong. Please try again.'
          setErrorMessage(message)
          setConfirmOpen(false)
          if (body?.error?.code === 'STATUS_CHANGED') show(message, 'info')
          router.refresh()
          return
        }

        setConfirmOpen(false)
        show('Booking cancelled')
        router.refresh()
      } catch {
        setErrorMessage('Something went wrong. Please try again.')
        setConfirmOpen(false)
        router.refresh()
      }
    })
  }

  return (
    <div className="flex flex-col items-end gap-1.5">
      <button
        type="button"
        onClick={() => setConfirmOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-red-600 shadow-sm hover:bg-red-50 focus:outline-none focus:ring-2 focus:ring-red-500 focus:ring-offset-2 dark:border-slate-800 dark:bg-slate-900 dark:text-red-400 dark:hover:bg-red-950/20 transition-colors"
      >
        Cancel booking
      </button>

      <ConfirmDialog
        isOpen={confirmOpen}
        title="Cancel this booking?"
        message={
          'Are you sure you want to cancel? The time slot will be released and made available to other guests.' +
          (status === 'confirmed'
            ? ' There is no automatic refund for a confirmed booking.'
            : '')
        }
        confirmLabel={isPending ? 'Cancelling…' : 'Yes, cancel booking'}
        cancelLabel="Keep booking"
        loading={isPending}
        onConfirm={handleCancel}
        onCancel={() => setConfirmOpen(false)}
        isDestructive
      />

      {errorMessage && (
        <span
          role="alert"
          aria-live="polite"
          className="max-w-[240px] text-right text-xs font-medium text-red-600 dark:text-red-400"
        >
          {errorMessage}
        </span>
      )}
    </div>
  )
}
