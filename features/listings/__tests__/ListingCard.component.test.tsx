import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { ListingCard } from '../components/ListingCard'
import type { ListingSearchResult } from '../types'

const mockListing: ListingSearchResult = {
  id: '123-abc',
  title: 'Modern Photography Studio',
  price_cents: 8500,
  location: 'Downtown Los Angeles',
  images: ['/image1.jpg'],
  avg_rating: 4.8,
  review_count: 12,
}

describe('ListingCard', () => {
  it('renders listing information correctly', () => {
    render(<ListingCard listing={mockListing} />)

    expect(screen.getByText('Modern Photography Studio')).toBeInTheDocument()
    expect(screen.getByText('Downtown Los Angeles')).toBeInTheDocument()
    expect(screen.getByText('$85')).toBeInTheDocument()
  })

  it('displays price correctly formatted', () => {
    render(<ListingCard listing={mockListing} />)

    expect(screen.getByText('$85')).toBeInTheDocument()
    expect(screen.getByText('/ slot')).toBeInTheDocument()
  })

  it('shows rating when reviews exist', () => {
    render(<ListingCard listing={mockListing} />)

    expect(screen.getByText('4.8')).toBeInTheDocument()
    expect(screen.getByText('(12)')).toBeInTheDocument()
  })

  it('link accessible name includes price, mode and rating', () => {
    render(
      <ListingCard
        listing={{ ...mockListing, avg_rating: 4.5, review_count: 12, booking_mode: 'instant' }}
      />,
    )

    expect(
      screen.getByRole('link', {
        name: 'View details for Modern Photography Studio, $85 / slot, Instant Book, rated 4.5 out of 5 from 12 reviews',
      }),
    ).toBeInTheDocument()
  })

  it('uses the singular "review" for a single review', () => {
    render(
      <ListingCard
        listing={{ ...mockListing, avg_rating: 5, review_count: 1, booking_mode: 'request' }}
      />,
    )

    expect(
      screen.getByRole('link', {
        name: 'View details for Modern Photography Studio, $85 / slot, rated 5.0 out of 5 from 1 review',
      }),
    ).toBeInTheDocument()
  })

  it('request listing with no reviews ends in new listing and has no Instant Book', () => {
    render(
      <ListingCard
        listing={{ ...mockListing, avg_rating: 0, review_count: 0, booking_mode: 'request' }}
      />,
    )

    expect(
      screen.getByRole('link', {
        name: 'View details for Modern Photography Studio, $85 / slot, new listing',
      }),
    ).toBeInTheDocument()
    expect(screen.queryByText('Instant Book')).not.toBeInTheDocument()
  })

  it('shows New when there are no reviews', () => {
    const noReviewsListing: ListingSearchResult = {
      ...mockListing,
      review_count: 0,
      avg_rating: 0,
    }

    render(<ListingCard listing={noReviewsListing} />)

    expect(screen.getByText('New')).toBeInTheDocument()
    expect(screen.queryByText('(0)')).not.toBeInTheDocument()
  })

  it('shows Instant Book chip for instant listings', () => {
    render(<ListingCard listing={{ ...mockListing, booking_mode: 'instant' }} />)

    expect(screen.getByText('Instant Book')).toBeInTheDocument()
  })

  it('no chip for request listings', () => {
    render(<ListingCard listing={{ ...mockListing, booking_mode: 'request' }} />)

    expect(screen.queryByText('Instant Book')).not.toBeInTheDocument()
  })

  it('links to listing detail page', () => {
    render(<ListingCard listing={mockListing} />)

    const link = screen.getByRole('link')
    expect(link).toHaveAttribute('href', '/listings/123-abc')
  })

  it('uses placeholder image when no images provided', () => {
    const noImageListing: ListingSearchResult = {
      ...mockListing,
      images: [],
    }

    render(<ListingCard listing={noImageListing} />)

    expect(screen.queryByAltText('Modern Photography Studio')).not.toBeInTheDocument()
    const placeholder = screen.getByTestId('image-placeholder')
    expect(placeholder).toHaveTextContent('No image available')
    expect(placeholder.className).toContain('bg-surface-muted')
  })

  it('uses first image when multiple images provided', () => {
    const multiImageListing: ListingSearchResult = {
      ...mockListing,
      images: [
        '/image1.jpg',
        '/image2.jpg',
      ],
    }

    render(<ListingCard listing={multiImageListing} />)

    const img = screen.getByAltText('Modern Photography Studio')
    expect(img).toHaveAttribute('src', expect.stringContaining('image1.jpg'))
  })

  it('has accessible aria label', () => {
    render(<ListingCard listing={mockListing} />)

    const link = screen.getByRole('link')
    expect(link.getAttribute('aria-label')).toMatch(/^View details for Modern Photography Studio/)
  })

  it('displays price as short format (no decimals for whole dollars)', () => {
    const wholePrice: ListingSearchResult = {
      ...mockListing,
      price_cents: 10000, // $100.00
    }

    render(<ListingCard listing={wholePrice} />)

    expect(screen.getByText('$100')).toBeInTheDocument()
    expect(screen.queryByText('$100.00')).not.toBeInTheDocument()
  })

  it('displays price with decimals when not a whole dollar', () => {
    const partialPrice: ListingSearchResult = {
      ...mockListing,
      price_cents: 8550, // $85.50
    }

    render(<ListingCard listing={partialPrice} />)

    expect(screen.getByText('$85.50')).toBeInTheDocument()
  })

  it('truncates long titles with line-clamp', () => {
    const longTitleListing: ListingSearchResult = {
      ...mockListing,
      title: 'This is an extremely long title that should be truncated with line clamp to prevent layout shift and overflow issues',
    }

    const { container } = render(<ListingCard listing={longTitleListing} />)

    const titleElement = container.querySelector('h3')
    expect(titleElement).toHaveClass('line-clamp-1')
  })

  it('renders with proper data-testid for testing', () => {
    const { container } = render(<ListingCard listing={mockListing} />)

    expect(container.querySelector('[data-testid="listing-card"]')).toBeInTheDocument()
  })
})
