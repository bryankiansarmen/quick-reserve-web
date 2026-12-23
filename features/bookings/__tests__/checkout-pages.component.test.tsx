import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import CheckoutPage from '@/app/checkout/[bookingId]/page'
import SuccessPage from '@/app/checkout/[bookingId]/success/page'
import type { CheckoutBooking } from '../types'

const m = vi.hoisted(() => ({ getCheckoutBooking: vi.fn(), retrieve: vi.fn() }))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'buyer-1' } } }) },
  }),
}))
vi.mock('@/lib/stripe/server', () => ({
  getStripe: () => ({ paymentIntents: { retrieve: m.retrieve } }),
}))
vi.mock('@/features/bookings/queries', () => ({ getCheckoutBooking: m.getCheckoutBooking }))
vi.mock('@/features/bookings/components/CheckoutPageClient', () => ({
  CheckoutPageClient: () => <div data-testid="payment-form" />,
}))

const HOLD_NOTICE =
  'We hold this slot for 30 minutes. Complete your payment before then to keep it.'

function mockCheckout(
  booking: Partial<CheckoutBooking['booking']>,
  booking_mode: CheckoutBooking['listing']['booking_mode'] = 'instant',
) {
  const checkout: CheckoutBooking = {
    booking: {
      id: 'booking-1',
      status: 'pending',
      stripe_payment_intent_id: 'pi_1',
      amount_cents: 5000,
      created_at: '2099-01-01T09:00:00Z',
      confirmed_at: null,
      ...booking,
    },
    listing: { id: 'listing-1', title: 'Court', image: null, booking_mode },
    slot: { id: 'slot-1', start_time: '2099-01-01T10:00:00Z', end_time: '2099-01-01T12:00:00Z' },
    seller: { full_name: 'Sam Seller' },
  }
  m.getCheckoutBooking.mockResolvedValue(checkout)
}

beforeEach(() => {
  m.retrieve
    .mockReset()
    .mockResolvedValue({ status: 'requires_payment_method', client_secret: 'secret' })
})

describe.each([
  ['checkout page', CheckoutPage],
  ['success page', SuccessPage],
])('%s for a cancelled booking', (_name, Page) => {
  const renderPage = async () =>
    render(await Page({ params: Promise.resolve({ bookingId: 'booking-1' }) }))

  it('explains the automatic refund when no payment was recorded', async () => {
    mockCheckout({ status: 'cancelled' })
    await renderPage()
    expect(screen.getByText(/the full amount is refunded automatically/i)).toBeInTheDocument()
  })

  it('does not promise a refund for a paid booking', async () => {
    mockCheckout({ status: 'cancelled', confirmed_at: '2099-01-01T09:05:00Z' })
    await renderPage()
    expect(screen.getByText('This booking was cancelled.')).toBeInTheDocument()
    expect(screen.queryByText(/refund/i)).not.toBeInTheDocument()
  })
})

describe('checkout page hold notice', () => {
  const renderPage = async () =>
    render(await CheckoutPage({ params: Promise.resolve({ bookingId: 'booking-1' }) }))

  it('is shown for a pending instant booking', async () => {
    mockCheckout({}, 'instant')
    await renderPage()
    expect(screen.getByTestId('payment-form')).toBeInTheDocument()
    expect(screen.getByText(HOLD_NOTICE)).toBeInTheDocument()
  })

  it('is not shown for a pending request-to-book booking', async () => {
    mockCheckout({}, 'request')
    await renderPage()
    expect(screen.getByTestId('payment-form')).toBeInTheDocument()
    expect(screen.queryByText(HOLD_NOTICE)).not.toBeInTheDocument()
  })
})
