import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react'
import { BookingSection } from '../components/BookingSection'
import type { AvailabilitySlot } from '../types'

const mockPush = vi.fn()

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: vi.fn(), prefetch: vi.fn() }),
}))

function createSlot(
  id: string,
  startTime: string,
  endTime: string,
  isBooked = false,
): AvailabilitySlot {
  return {
    id,
    listing_id: 'listing-1',
    start_time: startTime,
    end_time: endTime,
    is_booked: isBooked,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }
}

const availableSlots: AvailabilitySlot[] = [
  createSlot('slot-1', '2026-08-10T09:00:00Z', '2026-08-10T11:00:00Z'),
  createSlot('slot-2', '2026-08-10T14:00:00Z', '2026-08-10T16:00:00Z'),
]

function renderSection(overrides: Partial<Parameters<typeof BookingSection>[0]> = {}) {
  return render(
    <BookingSection
      listingId="listing-1"
      bookingMode="instant"
      slots={availableSlots}
      isAuthenticated={true}
      priceCents={8500}
      timeZone="Asia/Manila"
      {...overrides}
    />,
  )
}

// The CTA renders in both the sticky panel and the mobile bar; scope to the panel.
const panel = () => within(screen.getByTestId('booking-panel'))
const mobileBar = () => within(screen.getByTestId('mobile-booking-bar'))
// Slots are radio chips (one per slot, booked ones aria-disabled).
const freeSlotRadios = () =>
  screen.getAllByRole('radio').filter(r => r.getAttribute('aria-disabled') !== 'true')

describe('BookingSection Component', () => {
  beforeEach(() => {
    mockPush.mockReset()
  })

  it('renders "Book Now" CTA for instant listings', () => {
    renderSection()
    expect(panel().getByRole('button', { name: /Book Now/i })).toBeInTheDocument()
  })

  it('renders "Request to Book" CTA for request listings', () => {
    renderSection({ bookingMode: 'request' })
    expect(panel().getByRole('button', { name: /Request to Book/i })).toBeInTheDocument()
  })

  it('shows the panel CTA only at lg so the mobile bar holds the single CTA', () => {
    renderSection()
    const panelCta = panel().getByRole('button', { name: /Book Now/i })
    expect(panelCta.parentElement).toHaveClass('hidden', 'lg:block')
    expect(screen.getByTestId('mobile-booking-bar')).toHaveClass('lg:hidden')
  })

  it('disables Book button until a slot is selected', () => {
    renderSection()
    expect(panel().getByRole('button', { name: /Book Now/i })).toBeDisabled()
    expect(mobileBar().getByRole('button', { name: /Book Now/i })).toBeDisabled()
  })

  it('enables Book button after selecting an available slot', () => {
    renderSection()
    fireEvent.click(freeSlotRadios()[0])

    expect(panel().getByRole('button', { name: /Book Now/i })).toBeEnabled()
    expect(mobileBar().getByRole('button', { name: /Book Now/i })).toBeEnabled()
  })

  it('shows selected slot summary after selection', () => {
    renderSection()
    fireEvent.click(freeSlotRadios()[0])

    const summary = 'Mon, Aug 10 · 5:00 PM – 7:00 PM GMT+8'
    expect(panel().getByText(`Selected: ${summary}`)).toBeInTheDocument()
    expect(mobileBar().getByText(summary)).toBeInTheDocument()
  })

  it('does not allow selecting booked slots', () => {
    renderSection({ slots: [...availableSlots, createSlot('slot-3', '2026-08-11T09:00:00Z', '2026-08-11T10:00:00Z', true)] })

    // Booked slots render as aria-disabled chips
    const bookedRow = screen.getByText('Booked')
    expect(bookedRow).toBeInTheDocument()

    // Only the 2 available slots are selectable
    expect(freeSlotRadios()).toHaveLength(2)
    const booked = screen.getAllByRole('radio').find(r => r.getAttribute('aria-disabled') === 'true')!
    fireEvent.click(booked)
    expect(panel().getByRole('button', { name: /Book Now/i })).toBeDisabled()
  })

  it('redirects to login when not authenticated', () => {
    renderSection({ isAuthenticated: false })
    fireEvent.click(freeSlotRadios()[0])
    fireEvent.click(panel().getByRole('button', { name: /Book Now/i }))

    expect(mockPush).toHaveBeenCalledWith(
      '/login?redirectTo=%2Flistings%2Flisting-1',
    )
  })

  it('calls POST /api/bookings and navigates to checkout on success', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ booking_id: 'booking-123' }),
    }) as unknown as typeof fetch

    renderSection()
    fireEvent.click(freeSlotRadios()[0])
    fireEvent.click(panel().getByRole('button', { name: /Book Now/i }))

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/bookings',
        expect.objectContaining({
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ listing_id: 'listing-1', slot_id: 'slot-1' }),
        }),
      )
      expect(mockPush).toHaveBeenCalledWith('/checkout/booking-123')
    })

    vi.restoreAllMocks()
  })

  it('mobile bar CTA books the same selected slot', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({ booking_id: 'booking-456' }),
    }) as unknown as typeof fetch

    renderSection()
    fireEvent.click(freeSlotRadios()[1])
    fireEvent.click(mobileBar().getByRole('button', { name: /Book Now/i }))

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        '/api/bookings',
        expect.objectContaining({
          body: JSON.stringify({ listing_id: 'listing-1', slot_id: 'slot-2' }),
        }),
      )
      expect(mockPush).toHaveBeenCalledWith('/checkout/booking-456')
    })

    vi.restoreAllMocks()
  })

  it('shows SLOT_UNAVAILABLE error message on 409', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({
        error: {
          code: 'SLOT_UNAVAILABLE',
          message: 'This slot is no longer available.',
        },
      }),
    }) as unknown as typeof fetch

    renderSection()
    fireEvent.click(freeSlotRadios()[0])
    fireEvent.click(panel().getByRole('button', { name: /Book Now/i }))

    await waitFor(() => {
      expect(
        panel().getByText(/This slot is no longer available/i),
      ).toBeInTheDocument()
    })
    expect(panel().getByRole('alert')).toHaveTextContent(/This slot is no longer available/i)

    vi.restoreAllMocks()
  })

  it('shows generic error message on unexpected API failure', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => ({ error: { message: 'Internal error.' } }),
    }) as unknown as typeof fetch

    renderSection()
    fireEvent.click(freeSlotRadios()[0])
    fireEvent.click(panel().getByRole('button', { name: /Book Now/i }))

    await waitFor(() => {
      expect(panel().getByText(/Internal error/i)).toBeInTheDocument()
    })

    vi.restoreAllMocks()
  })

  it('clears the error when selecting a new slot', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: { code: 'SLOT_UNAVAILABLE', message: 'Unavailable.' } }),
    }) as unknown as typeof fetch

    renderSection()
    const slotRadios = freeSlotRadios()
    fireEvent.click(slotRadios[0])
    fireEvent.click(panel().getByRole('button', { name: /Book Now/i }))

    await waitFor(() => {
      expect(panel().getByText(/Unavailable/i)).toBeInTheDocument()
    })

    fireEvent.click(slotRadios[1])
    expect(screen.queryByText(/Unavailable/i)).not.toBeInTheDocument()

    vi.restoreAllMocks()
  })

  it('shows price and request-mode terms', () => {
    renderSection({ bookingMode: 'request' })

    expect(panel().getByText('$85.00')).toBeInTheDocument()
    expect(panel().getByText(/\/hour/)).toBeInTheDocument()
    expect(panel().getByText("You won't be charged until the host accepts.")).toBeInTheDocument()
    expect(panel().getByText('You can cancel any time before your booking starts.')).toBeInTheDocument()
    expect(mobileBar().getByText('$85.00')).toBeInTheDocument()
  })

  it('shows instant-mode badge and terms', () => {
    renderSection()

    expect(panel().getByText('Instant Book')).toBeInTheDocument()
    expect(panel().getByText("You'll be charged after confirming on the next page.")).toBeInTheDocument()
  })

  it('prompts to select a slot and has exactly one live region', () => {
    const { container } = renderSection()

    expect(panel().getByText('Select a time slot to continue.')).toBeInTheDocument()
    expect(mobileBar().getByText('Select a time')).toBeInTheDocument()
    expect(container.querySelectorAll('[aria-live]')).toHaveLength(1)
    expect(screen.queryByText(/above/i)).not.toBeInTheDocument()
  })

  it('disables CTA and shows empty copy when no slot is available', () => {
    const empty = 'No available time slots for this listing right now.'

    const { unmount } = renderSection({
      slots: [createSlot('slot-9', '2026-08-12T09:00:00Z', '2026-08-12T10:00:00Z', true)],
    })
    expect(panel().getByRole('button', { name: /Book Now/i })).toBeDisabled()
    expect(mobileBar().getByRole('button', { name: /Book Now/i })).toBeDisabled()
    expect(panel().getByText(empty)).toBeInTheDocument()
    expect(mobileBar().getByText(empty)).toBeInTheDocument()
    unmount()

    renderSection({ slots: [] })
    expect(panel().getByRole('button', { name: /Book Now/i })).toBeDisabled()
    expect(mobileBar().getByRole('button', { name: /Book Now/i })).toBeDisabled()
    expect(panel().getByText(empty)).toBeInTheDocument()
    expect(mobileBar().getByText(empty)).toBeInTheDocument()
  })

  it('renders main above the picker and aside under the panel', () => {
    renderSection({
      main: <p>Gallery and description</p>,
      aside: <p>Hosted by someone</p>,
    })

    const mainNode = screen.getByText('Gallery and description')
    const availability = screen.getByRole('heading', { level: 2, name: 'Availability' })
    expect(mainNode.compareDocumentPosition(availability) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    const asideNode = screen.getByText('Hosted by someone')
    const panelNode = screen.getByTestId('booking-panel')
    expect(panelNode.compareDocumentPosition(asideNode) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })
})
