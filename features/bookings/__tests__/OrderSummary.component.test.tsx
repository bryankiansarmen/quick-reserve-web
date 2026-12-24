import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { OrderSummary } from '../components/OrderSummary'

const mockSummary = {
  listing: {
    title: 'Sunlit Photography Studio',
    image: '/studio.jpg',
    time_zone: 'Asia/Manila',
  },
  slot: {
    start_time: '2026-08-10T09:00:00Z',
    end_time: '2026-08-10T11:00:00Z',
  },
  seller: {
    full_name: 'Alex Rivera',
  },
  amountCents: 8500,
}

describe('OrderSummary Component', () => {
  it('renders listing title and host name', () => {
    render(<OrderSummary {...mockSummary} />)

    expect(screen.getByText('Sunlit Photography Studio')).toBeInTheDocument()
    expect(screen.getByText(/Hosted by Alex Rivera/i)).toBeInTheDocument()
  })

  it('renders the total price', () => {
    render(<OrderSummary {...mockSummary} />)
    expect(screen.getByText('$85.00')).toBeInTheDocument()
  })

  it('renders the booking date and time at the venue', () => {
    render(<OrderSummary {...mockSummary} />)

    expect(screen.getByText('Monday, August 10')).toBeInTheDocument()
    expect(screen.getByText('5:00 PM - 7:00 PM GMT+8')).toBeInTheDocument()
  })

  it('renders a fallback initials block when there is no image', () => {
    render(<OrderSummary {...mockSummary} listing={{ title: 'Test', image: null, time_zone: 'Asia/Manila' }} />)
    expect(screen.getByText('T')).toBeInTheDocument()
  })
})
