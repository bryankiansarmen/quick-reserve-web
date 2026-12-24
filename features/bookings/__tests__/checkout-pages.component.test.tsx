import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import CheckoutPage from '@/app/checkout/[bookingId]/page'
import SuccessPage from '@/app/checkout/[bookingId]/success/page'
import type { CheckoutBooking } from '../types'

const m = vi.hoisted(() => ({
  getCheckoutBooking: vi.fn(),
  retrieve: vi.fn(),
  getStripe: vi.fn(),
}))

// Like the real functions, the mocked ones stop rendering by throwing.
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`)
  },
  notFound: () => {
    throw new Error('notFound')
  },
  useRouter: () => ({ refresh: vi.fn() }),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn().mockResolvedValue({
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: { id: 'buyer-1' } } }) },
  }),
}))
vi.mock('@/lib/stripe/server', () => ({ getStripe: m.getStripe }))
vi.mock('@/components/ui/BackButton', () => ({
  BackButton: ({ fallbackHref, label }: { fallbackHref: string; label?: string }) => (
    <div data-testid="back-button" data-fallback={fallbackHref} data-label={label} />
  ),
}))
vi.mock('@/features/bookings/queries', () => ({ getCheckoutBooking: m.getCheckoutBooking }))
vi.mock('@/features/bookings/components/CheckoutPageClient', () => ({
  CheckoutPageClient: ({ captureMethod }: { captureMethod: string }) => (
    <div data-testid="payment-form" data-capture-method={captureMethod} />
  ),
}))

const HOLD_NOTICE =
  'We hold this slot for 30 minutes. Complete your payment before then to keep it.'
const REQUEST_NOTICE =
  'Enter your card within 30 minutes to send your request. We place a hold now and charge you only if the host accepts.'
const RESPOND_BY = '2099-01-01T08:00:00Z'
const HELD = {
  capture_method: 'manual',
  authorized_at: '2098-12-30T09:05:00Z',
  respond_by: RESPOND_BY,
} as const

function mockCheckout(
  booking: Partial<CheckoutBooking['booking']>,
  booking_mode: CheckoutBooking['listing']['booking_mode'] = 'instant',
  listingStatus: CheckoutBooking['listing']['status'] = 'published',
) {
  const checkout: CheckoutBooking = {
    booking: {
      id: 'booking-1',
      status: 'pending',
      stripe_payment_intent_id: 'pi_1',
      amount_cents: 5000,
      created_at: '2099-01-01T09:00:00Z',
      confirmed_at: null,
      capture_method: 'automatic',
      authorized_at: null,
      respond_by: null,
      accepted_at: null,
      cancel_reason: null,
      ...booking,
    },
    listing: {
      id: 'listing-1',
      title: 'Court',
      image: null,
      booking_mode,
      status: listingStatus,
      time_zone: 'Asia/Manila',
    },
    slot: { id: 'slot-1', start_time: '2099-01-01T10:00:00Z', end_time: '2099-01-01T12:00:00Z' },
    seller: { full_name: 'Sam Seller' },
  }
  m.getCheckoutBooking.mockResolvedValue(checkout)
}

beforeEach(() => {
  m.getStripe.mockReset().mockReturnValue({ paymentIntents: { retrieve: m.retrieve } })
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

  it('says a declined request was not charged', async () => {
    mockCheckout({ ...HELD, status: 'cancelled', cancel_reason: 'declined' })
    await renderPage()
    expect(
      screen.getByText(
        "The host couldn't accept this request. Your card was not charged and the hold will be released.",
      ),
    ).toBeInTheDocument()
  })
})

const openCheckout = () => CheckoutPage({ params: Promise.resolve({ bookingId: 'booking-1' }) })
const openSuccess = () => SuccessPage({ params: Promise.resolve({ bookingId: 'booking-1' }) })
const TO_CHECKOUT = 'redirect:/checkout/booking-1'
const TO_SUCCESS = 'redirect:/checkout/booking-1/success'

describe('checkout page hold notice', () => {
  const renderPage = async () => render(await openCheckout())

  it('is shown for a pending instant booking', async () => {
    mockCheckout({}, 'instant')
    await renderPage()
    expect(screen.getByTestId('payment-form')).toBeInTheDocument()
    expect(screen.getByText(HOLD_NOTICE)).toBeInTheDocument()
    expect(screen.queryByText(REQUEST_NOTICE)).not.toBeInTheDocument()
    expect(screen.getByTestId('payment-form')).toHaveAttribute('data-capture-method', 'automatic')
  })

  it('explains the card hold for a pending request-to-book booking', async () => {
    mockCheckout({ capture_method: 'manual' }, 'request')
    await renderPage()
    expect(screen.getByText(REQUEST_NOTICE)).toBeInTheDocument()
    expect(screen.queryByText(HOLD_NOTICE)).not.toBeInTheDocument()
    expect(screen.getByTestId('payment-form')).toHaveAttribute('data-capture-method', 'manual')
  })

  it("follows the booking when the listing's mode has changed since", async () => {
    mockCheckout({ capture_method: 'manual' }, 'instant')
    await renderPage()
    expect(screen.getByText(REQUEST_NOTICE)).toBeInTheDocument()
    expect(screen.queryByText(HOLD_NOTICE)).not.toBeInTheDocument()
  })
})

describe('checkout page once a card is held', () => {
  it('redirects to the success page when the hold is recorded, without asking Stripe', async () => {
    mockCheckout(HELD, 'request')
    m.getStripe.mockReturnValue(null)
    await expect(openCheckout()).rejects.toThrow(TO_SUCCESS)
  })

  it.each(['requires_capture', 'succeeded'])(
    'redirects to the success page when the intent is %s',
    async (status) => {
      mockCheckout({ capture_method: 'manual' }, 'request')
      m.retrieve.mockResolvedValue({ status, client_secret: 'secret' })
      await expect(openCheckout()).rejects.toThrow(TO_SUCCESS)
    },
  )
})

describe('checkout page order summary', () => {
  it('shows the slot in venue time', async () => {
    mockCheckout({})
    render(await openCheckout())

    expect(screen.getByText('Thursday, January 1')).toBeInTheDocument()
    expect(screen.getByText('6:00 PM - 8:00 PM GMT+8')).toBeInTheDocument()
  })
})

describe('success page for a pending instant booking', () => {
  it('shows the payment as received and polls, without asking Stripe', async () => {
    mockCheckout({})
    render(await openSuccess())
    expect(screen.getByRole('heading', { name: 'Payment received' })).toBeInTheDocument()
    expect(screen.getByText(/We're finalizing your booking/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Check booking status' })).toBeInTheDocument()
    expect(m.retrieve).not.toHaveBeenCalled()
  })
})

describe.each(['automatic', 'manual'] as const)(
  'success page for a confirmed booking (%s capture)',
  (capture_method) => {
    it('shows the confirmation without polling', async () => {
      mockCheckout({ capture_method, status: 'confirmed', confirmed_at: '2099-01-01T09:05:00Z' })
      render(await openSuccess())
      expect(screen.getByRole('heading', { name: 'Booking confirmed!' })).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: 'Check booking status' })).not.toBeInTheDocument()
    })
  },
)

describe('success page for a pending request', () => {
  const poller = () => screen.queryByRole('button', { name: 'Check booking status' })

  it('shows the hold and the deadline once the hold is recorded', async () => {
    mockCheckout(HELD, 'request')
    render(await openSuccess())
    expect(screen.getByRole('heading', { name: 'Request sent' })).toBeInTheDocument()
    expect(
      screen.getByText(
        `Your card has a hold for $50.00. You'll be charged only if the host accepts by Thursday, January 1 at 4:00 PM GMT+8.`,
      ),
    ).toBeInTheDocument()
    expect(poller()).not.toBeInTheDocument()
    expect(m.retrieve).not.toHaveBeenCalled()
  })

  it('says the payment is being confirmed once the host accepted', async () => {
    mockCheckout({ ...HELD, accepted_at: '2098-12-30T10:00:00Z' }, 'request')
    render(await openSuccess())
    expect(screen.getByText('Host accepted. Confirming your payment…')).toBeInTheDocument()
    expect(screen.queryByText('Request sent')).not.toBeInTheDocument()
    expect(poller()).toBeInTheDocument()
  })

  it.each(['requires_capture', 'succeeded'])(
    'polls while the hold is not recorded and the intent is %s',
    async (status) => {
      mockCheckout({ capture_method: 'manual' }, 'request')
      m.retrieve.mockResolvedValue({ status })
      render(await openSuccess())
      expect(screen.getByRole('heading', { name: 'Request sent' })).toBeInTheDocument()
      expect(poller()).toBeInTheDocument()
    },
  )

  it.each(['requires_payment_method', 'requires_action', 'canceled'])(
    'returns to checkout when the intent is %s, and checkout does not send it back',
    async (status) => {
      mockCheckout({ capture_method: 'manual' }, 'request')
      m.retrieve.mockResolvedValue({ status, client_secret: 'secret' })
      await expect(openSuccess()).rejects.toThrow(new Error(TO_CHECKOUT))
      await expect(openCheckout()).resolves.toBeDefined()
    },
  )

  it('returns to checkout when the booking has no payment intent', async () => {
    mockCheckout({ capture_method: 'manual', stripe_payment_intent_id: null }, 'request')
    await expect(openSuccess()).rejects.toThrow(new Error(TO_CHECKOUT))
    await expect(openCheckout()).resolves.toBeDefined()
  })

  it.each([
    ['is not configured', () => m.getStripe.mockReturnValue(null)],
    ['cannot be reached', () => m.retrieve.mockRejectedValue(new Error('network down'))],
  ])('does not claim the request was sent when Stripe %s', async (_case, breakStripe) => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {})
    mockCheckout({ capture_method: 'manual' }, 'request')
    breakStripe()
    render(await openSuccess())
    expect(screen.getByRole('heading', { name: 'Checking your request' })).toBeInTheDocument()
    expect(screen.queryByText('Request sent')).not.toBeInTheDocument()
    expect(poller()).toBeInTheDocument()
    expect(consoleError).toHaveBeenCalledOnce()
    consoleError.mockRestore()
  })
})

describe('pages for a booking whose listing is no longer published', () => {
  it('checkout sends the back button to the buyer\'s bookings', async () => {
    mockCheckout({}, 'instant', 'archived')
    render(await openCheckout())
    expect(screen.getByTestId('back-button')).toHaveAttribute('data-fallback', '/dashboard/bookings')
    expect(screen.getByTestId('back-button')).toHaveAttribute('data-label', 'Back')
  })

  it('checkout still sends the back button to a published listing', async () => {
    mockCheckout({}, 'instant', 'published')
    render(await openCheckout())
    expect(screen.getByTestId('back-button')).toHaveAttribute('data-fallback', '/listings/listing-1')
    expect(screen.getByTestId('back-button')).toHaveAttribute('data-label', 'Back to Listing')
  })

  it('success page has no link to the listing', async () => {
    mockCheckout({ status: 'confirmed', confirmed_at: '2099-01-01T09:05:00Z' }, 'instant', 'draft')
    render(await openSuccess())
    expect(screen.getByText('Booking confirmed!')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Back to Listing' })).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'View My Bookings' })).toBeInTheDocument()
  })

  it('success page links to a published listing', async () => {
    mockCheckout({ status: 'confirmed', confirmed_at: '2099-01-01T09:05:00Z' }, 'instant', 'published')
    render(await openSuccess())
    expect(screen.getByRole('link', { name: 'Back to Listing' })).toHaveAttribute(
      'href',
      '/listings/listing-1',
    )
  })
})
