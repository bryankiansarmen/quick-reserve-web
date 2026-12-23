import { describe, it, expect, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@/components/ui/Toast'
import { SellerBookingCard } from '../components/SellerBookingCard'
import type { SellerBookingListItem } from '../types'

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}))

function makeBooking(
  overrides: Partial<SellerBookingListItem> = {},
): SellerBookingListItem {
  const status = overrides.status ?? 'pending'
  return {
    id: '550e8400-e29b-41d4-a716-446655440000',
    status,
    amount_cents: 8500,
    created_at: '2026-07-20T12:00:00Z',
    request_state: status === 'pending' ? 'awaiting_host' : null,
    payment_incomplete: false,
    respond_by: status === 'pending' ? '2026-08-10T07:00:00Z' : null,
    // Default mirrors the data layer: pending/confirmed bookings with a
    // future slot are cancellable. Tests override it to model started slots.
    can_cancel: status === 'pending' || status === 'confirmed',
    can_retry_payment: true,
    listing: {
      id: '550e8400-e29b-41d4-a716-446655440001',
      title: 'Sunlit Photography Studio',
      location: 'Downtown',
      image: null,
    },
    slot: {
      start_time: '2026-08-10T09:00:00Z',
      end_time: '2026-08-10T11:00:00Z',
    },
    buyer: {
      full_name: 'Devon Renter',
    },
    ...overrides,
  }
}

describe('SellerBookingCard Component', () => {
  it('renders listing title, location, status badge, and buyer name', () => {
    render(<SellerBookingCard booking={makeBooking({ status: 'confirmed' })} />, { wrapper: ToastProvider })

    expect(screen.getByText('Sunlit Photography Studio')).toBeInTheDocument()
    expect(screen.getByText('Downtown')).toBeInTheDocument()
    expect(screen.getByText('Confirmed')).toBeInTheDocument()
    expect(screen.getByText(/Booked by/)).toBeInTheDocument()
    expect(screen.getByText('Devon Renter')).toBeInTheDocument()
  })

  it('renders the formatted amount', () => {
    render(<SellerBookingCard booking={makeBooking({ amount_cents: 9900 })} />, { wrapper: ToastProvider })
    expect(screen.getByText('$99.00')).toBeInTheDocument()
  })

  it('renders the slot date and time range', () => {
    render(<SellerBookingCard booking={makeBooking()} />, { wrapper: ToastProvider })

    // formatAvailabilityDate produces e.g. "Monday, August 10" (no year)
    expect(screen.getByText(/^\w+day, \w+ \d+$/i)).toBeInTheDocument()
    // formatTimeRange produces e.g. "9:00 AM - 11:00 AM"
    expect(
      screen.getByText(/\d{1,2}:\d{2} (AM|PM) - \d{1,2}:\d{2} (AM|PM)/),
    ).toBeInTheDocument()
  })

  it('renders a fallback initials block when there is no image', () => {
    render(<SellerBookingCard booking={makeBooking()} />, { wrapper: ToastProvider })
    expect(screen.getByText('S')).toBeInTheDocument()
  })

  it('shows Accept, Decline and the deadline when the host can answer', () => {
    render(<SellerBookingCard booking={makeBooking({ request_state: 'awaiting_host' })} />, { wrapper: ToastProvider })

    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument()
    expect(screen.getByText(/^Answer by /)).toBeInTheDocument()
  })

  it('shows the buyer-card wait and no Accept while awaiting payment', () => {
    render(
      <SellerBookingCard booking={makeBooking({ request_state: 'awaiting_payment', respond_by: null })} />,
      { wrapper: ToastProvider },
    )

    expect(screen.getByText("Waiting for the buyer's card")).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument()
  })

  it('shows "Confirming payment" with Try again and no Decline while confirming', () => {
    render(<SellerBookingCard booking={makeBooking({ request_state: 'confirming' })} />, { wrapper: ToastProvider })

    expect(screen.getByText('Confirming payment')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument()
    // Cancel is unchanged
    expect(screen.getByRole('button', { name: 'Cancel booking' })).toBeInTheDocument()
  })

  it('keeps "Confirming payment" but offers no Try again once the slot has started', () => {
    render(
      <SellerBookingCard
        booking={makeBooking({ request_state: 'confirming', can_retry_payment: false, can_cancel: false })}
      />,
      { wrapper: ToastProvider },
    )

    expect(screen.getByText('Confirming payment')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
  })

  it('keeps a failed retry error visible after the slot start removes Try again', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: vi.fn().mockResolvedValue({
          error: { code: 'SLOT_STARTED', message: 'This slot has already started, so the request can no longer be accepted.' },
        }),
      }),
    )
    const { rerender } = render(
      <SellerBookingCard booking={makeBooking({ request_state: 'confirming' })} />,
      { wrapper: ToastProvider },
    )
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())

    rerender(<SellerBookingCard booking={makeBooking({ request_state: 'confirming', can_retry_payment: false })} />)

    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('already started')
    vi.unstubAllGlobals()
  })

  it('still shows Accept and Decline to a host who can answer, whatever can_retry_payment says', () => {
    render(
      <SellerBookingCard booking={makeBooking({ request_state: 'awaiting_host', can_retry_payment: false })} />,
      { wrapper: ToastProvider },
    )
    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument()
  })

  it('hides Accept/Decline when the booking is not a pending request', () => {
    for (const status of ['pending', 'confirmed', 'cancelled'] as const) {
      const { unmount } = render(
        <SellerBookingCard booking={makeBooking({ status, request_state: null })} />,
        { wrapper: ToastProvider },
      )
      expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument()
      unmount()
    }
  })

  it('says the payment was not completed for an accepted request that ended unpaid', () => {
    render(
      <SellerBookingCard
        booking={makeBooking({ status: 'cancelled', request_state: null, payment_incomplete: true, can_cancel: false })}
      />,
      { wrapper: ToastProvider },
    )

    const note = screen.getByText("You accepted this request, but the payment wasn't completed in time.")
    expect(note).toHaveClass('text-sm', 'text-fg-muted')
    // The card must not claim whether the buyer was charged
    expect(screen.queryByText(/charged|refund/i)).not.toBeInTheDocument()
  })

  it('shows no payment note on other bookings', () => {
    for (const status of ['pending', 'confirmed', 'cancelled'] as const) {
      const { unmount } = render(
        <SellerBookingCard booking={makeBooking({ status, request_state: null })} />,
        { wrapper: ToastProvider },
      )
      expect(screen.queryByText(/payment wasn't completed/)).not.toBeInTheDocument()
      unmount()
    }
  })

  it('shows a "Cancel booking" button for a cancellable confirmed booking', () => {
    render(<SellerBookingCard booking={makeBooking({ status: 'confirmed' })} />, { wrapper: ToastProvider })

    expect(screen.getByRole('button', { name: 'Cancel booking' })).toBeInTheDocument()
  })

  it('hides the "Cancel booking" button once the slot has started (can_cancel false)', () => {
    render(<SellerBookingCard booking={makeBooking({ status: 'confirmed', can_cancel: false })} />, { wrapper: ToastProvider })

    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument()
  })

  it('hides the "Cancel booking" button for a cancelled booking', () => {
    render(<SellerBookingCard booking={makeBooking({ status: 'cancelled' })} />, { wrapper: ToastProvider })

    expect(screen.queryByRole('button', { name: 'Cancel booking' })).not.toBeInTheDocument()
  })

  it('keeps the inline error when a failed accept moves the booking to confirming', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: vi.fn().mockResolvedValue({
          error: { code: 'PAYMENT_FAILED', message: 'The payment could not be completed.' },
        }),
      }),
    )

    const { rerender } = render(
      <SellerBookingCard booking={makeBooking({ request_state: 'awaiting_host' })} />,
      { wrapper: ToastProvider },
    )
    await user.click(screen.getByRole('button', { name: 'Accept' }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('The payment could not be completed.')
    })

    // The refreshed route now reports the booking as confirming.
    rerender(<SellerBookingCard booking={makeBooking({ request_state: 'confirming' })} />)

    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('The payment could not be completed.')

    vi.unstubAllGlobals()
  })
  it('keeps the inline cancel error when the refreshed booking is confirmed', async () => {
    const user = userEvent.setup()
    const message = 'This booking was just confirmed and the card was charged.'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: () => Promise.resolve({ error: { code: 'STATUS_CHANGED', message } }),
      }),
    )

    const { rerender } = render(<SellerBookingCard booking={makeBooking()} />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel booking' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(message))

    rerender(<SellerBookingCard booking={makeBooking({ status: 'confirmed' })} />)

    expect(screen.getByText('Confirmed')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent(message)
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    expect(screen.getByRole('dialog')).toHaveTextContent('There is no automatic refund')

    vi.unstubAllGlobals()
  })
})
