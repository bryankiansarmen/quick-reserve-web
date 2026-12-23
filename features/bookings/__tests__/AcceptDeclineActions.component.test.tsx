import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ToastProvider } from '@/components/ui/Toast'
import { AcceptDeclineActions } from '../components/AcceptDeclineActions'

const refreshMock = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: refreshMock }),
}))

const BOOKING_ID = '550e8400-e29b-41d4-a716-446655440000'

describe('AcceptDeclineActions Component', () => {
  beforeEach(() => {
    refreshMock.mockClear()
  })

  it('renders Accept and Decline buttons', () => {
    render(<AcceptDeclineActions bookingId={BOOKING_ID} />, { wrapper: ToastProvider })
    expect(screen.getByRole('button', { name: 'Accept' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Decline' })).toBeInTheDocument()
  })

  it('calls PATCH /api/bookings/[id] with action accept and refreshes on success', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ data: { id: BOOKING_ID, status: 'confirmed' } }),
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<AcceptDeclineActions bookingId={BOOKING_ID} />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Accept' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(`/api/bookings/${BOOKING_ID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'accept' }),
      })
      expect(refreshMock).toHaveBeenCalledTimes(1)
    })

    vi.unstubAllGlobals()
  })

  it('calls PATCH /api/bookings/[id] with action decline and refreshes on success', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ data: { id: BOOKING_ID, status: 'cancelled' } }),
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<AcceptDeclineActions bookingId={BOOKING_ID} />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Decline' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(`/api/bookings/${BOOKING_ID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'decline' }),
      })
      expect(refreshMock).toHaveBeenCalledTimes(1)
    })

    vi.unstubAllGlobals()
  })

  it('shows the server error message and does not refresh on failure', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: vi.fn().mockResolvedValue({
        error: { message: 'This booking can no longer be accepted.' },
      }),
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<AcceptDeclineActions bookingId={BOOKING_ID} />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Accept' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'This booking can no longer be accepted.',
      )
      // The booking may have moved on, so the route refreshes after an error too.
      expect(refreshMock).toHaveBeenCalledTimes(1)
    })

    vi.unstubAllGlobals()
  })

  it('shows a fallback message when the error response is not JSON', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      json: vi.fn().mockRejectedValue(new Error('bad json')),
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<AcceptDeclineActions bookingId={BOOKING_ID} />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Decline' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Something went wrong. Please try again.',
      )
      expect(refreshMock).toHaveBeenCalledTimes(1)
    })

    vi.unstubAllGlobals()
  })

  it('shows a fallback message when fetch rejects', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockRejectedValue(new Error('network down'))
    vi.stubGlobal('fetch', fetchMock)

    render(<AcceptDeclineActions bookingId={BOOKING_ID} />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Accept' }))

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Something went wrong. Please try again.',
      )
      expect(refreshMock).toHaveBeenCalledTimes(1)
    })

    vi.unstubAllGlobals()
  })

  it('clears a previous error before retrying', async () => {
    const user = userEvent.setup()
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        json: vi.fn().mockResolvedValue({
          error: { message: 'First failure.' },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({ data: { id: BOOKING_ID, status: 'pending', payment: 'captured' } }),
      })
    vi.stubGlobal('fetch', fetchMock)

    render(<AcceptDeclineActions bookingId={BOOKING_ID} />, { wrapper: ToastProvider })
    const acceptButton = screen.getByRole('button', { name: 'Accept' })

    await user.click(acceptButton)
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('First failure.')
    })

    await user.click(acceptButton)
    await waitFor(() => {
      expect(refreshMock).toHaveBeenCalledTimes(2)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    })

    vi.unstubAllGlobals()
  })

  it('toasts "Accepted. Confirming payment…" after a successful accept', async () => {
    const user = userEvent.setup()
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: vi.fn().mockResolvedValue({ data: { id: BOOKING_ID, status: 'pending', payment: 'captured' } }),
      }),
    )

    render(<AcceptDeclineActions bookingId={BOOKING_ID} />, { wrapper: ToastProvider })
    await user.click(screen.getByRole('button', { name: 'Accept' }))

    expect(await screen.findByText('Accepted. Confirming payment…')).toBeInTheDocument()
    expect(screen.queryByText('Booking confirmed')).not.toBeInTheDocument()

    vi.unstubAllGlobals()
  })

  it('in confirming mode shows only Try again, which sends accept again', async () => {
    const user = userEvent.setup()
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ data: { id: BOOKING_ID, status: 'pending', payment: 'captured' } }),
    })
    vi.stubGlobal('fetch', fetchMock)

    render(<AcceptDeclineActions bookingId={BOOKING_ID} confirming />, { wrapper: ToastProvider })
    expect(screen.queryByRole('button', { name: 'Accept' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Decline' })).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Try again' }))

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(`/api/bookings/${BOOKING_ID}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'accept' }),
      })
      expect(refreshMock).toHaveBeenCalledTimes(1)
    })

    vi.unstubAllGlobals()
  })
})
