import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@/components/ui/Toast'
import { CancelBookingButton } from '../components/CancelBookingButton'

const refreshMock = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: refreshMock }),
}))

const BOOKING_ID = '550e8400-e29b-41d4-a716-446655440000'

describe('CancelBookingButton Component', () => {
  beforeEach(() => {
    refreshMock.mockClear()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('renders a Cancel booking button', () => {
    render(<CancelBookingButton bookingId={BOOKING_ID} status="pending" />, { wrapper: ToastProvider })
    expect(screen.getByRole('button', { name: 'Cancel booking' })).toBeInTheDocument()
  })

  it('asks for confirmation before sending the cancel request', async () => {
    const user = userEvent.setup()

    render(<CancelBookingButton bookingId={BOOKING_ID} status="pending" />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))

    expect(screen.getByRole('dialog')).toHaveTextContent('Cancel this booking?')
    expect(screen.getByRole('button', { name: 'Yes, cancel booking' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep booking' })).toBeInTheDocument()
  })

  it('calls PATCH /api/bookings/[id] with action cancel and refreshes on success', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ data: { id: BOOKING_ID, status: 'cancelled' } }),
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<CancelBookingButton bookingId={BOOKING_ID} status="pending" />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel booking' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(`/api/bookings/${BOOKING_ID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'cancel', expected_status: 'pending' }),
      })
      expect(refreshMock).toHaveBeenCalledTimes(1)
    })
  })

  it('sends the confirmed status it was shown with', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: vi.fn() })
    vi.stubGlobal('fetch', fetchMock)

    render(<CancelBookingButton bookingId={BOOKING_ID} status="confirmed" />, {
      wrapper: ToastProvider,
    })
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel booking' }))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({
      action: 'cancel',
      expected_status: 'confirmed',
    })
  })

  it('warns that a confirmed booking is not refunded, but not a pending one', async () => {
    const user = userEvent.setup()
    const warning = 'There is no automatic refund for a confirmed booking.'

    const { rerender } = render(<CancelBookingButton bookingId={BOOKING_ID} status="pending" />, {
      wrapper: ToastProvider,
    })
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    expect(screen.getByRole('dialog')).not.toHaveTextContent(warning)

    rerender(<CancelBookingButton bookingId={BOOKING_ID} status="confirmed" />)
    expect(screen.getByRole('dialog')).toHaveTextContent(warning)
  })

  it('also shows a changed status as a toast, which outlives the button', async () => {
    const user = userEvent.setup()
    const message = 'This booking was just confirmed and the card was charged.'
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: vi.fn().mockResolvedValue({ error: { code: 'STATUS_CHANGED', message } }),
      }),
    )

    const { rerender } = render(
      <ul key="requests">
        <CancelBookingButton bookingId={BOOKING_ID} status="pending" />
      </ul>,
      { wrapper: ToastProvider },
    )
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel booking' }))
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent(message))
    expect(refreshMock).toHaveBeenCalledTimes(1)

    // The seller page moves the booking to another list, which remounts it.
    rerender(
      <ul key="other">
        <CancelBookingButton bookingId={BOOKING_ID} status="confirmed" />
      </ul>,
    )

    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(message)
  })

  it('closes the confirmation without fetching when Keep booking is chosen', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    render(<CancelBookingButton bookingId={BOOKING_ID} status="pending" />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await user.click(screen.getByRole('button', { name: 'Keep booking' }))

    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('shows the server error message inline and refreshes on failure', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: vi.fn().mockResolvedValue({
        error: { message: 'This booking can no longer be cancelled.' },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<CancelBookingButton bookingId={BOOKING_ID} status="pending" />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel booking' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'This booking can no longer be cancelled.',
      )
      expect(refreshMock).toHaveBeenCalledTimes(1)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    })
    // The toast is only for a changed status.
    expect(screen.getAllByText('This booking can no longer be cancelled.')).toHaveLength(1)
  })

  it('shows a fallback message when the error response is not JSON', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: vi.fn().mockRejectedValue(new Error('bad json')),
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<CancelBookingButton bookingId={BOOKING_ID} status="pending" />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel booking' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Something went wrong. Please try again.',
      )
    })
  })

  it('shows a fallback message when fetch rejects', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockRejectedValue(new Error('network down'))
    vi.stubGlobal('fetch', fetchMock)

    render(<CancelBookingButton bookingId={BOOKING_ID} status="pending" />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel booking' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Something went wrong. Please try again.',
      )
      expect(refreshMock).toHaveBeenCalledTimes(1)
    })
  })

  it('clears a previous error before retrying', async () => {
    const user = userEvent.setup()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        json: vi.fn().mockResolvedValue({ error: { message: 'First failure.' } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({ data: { id: BOOKING_ID, status: 'cancelled' } }),
      })
    vi.stubGlobal('fetch', fetchMock)

    render(<CancelBookingButton bookingId={BOOKING_ID} status="pending" />, { wrapper: ToastProvider })

    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel booking' }))
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('First failure.')
    })

    // The button is re-created each time the confirm dialog closes, so
    // re-query it instead of reusing a stale reference.
    await user.click(screen.getByRole('button', { name: 'Cancel booking' }))
    await user.click(screen.getByRole('button', { name: 'Yes, cancel booking' }))
    await waitFor(() => {
      expect(refreshMock).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })
  })
})
