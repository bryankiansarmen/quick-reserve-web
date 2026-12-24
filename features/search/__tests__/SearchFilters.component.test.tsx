import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderToString } from 'react-dom/server'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { SearchFilters } from '../components/SearchFilters'
import type { ListingSearchParams } from '@/features/listings/types'

function debounceWait() {
  return new Promise(resolve => setTimeout(resolve, 350))
}

describe('SearchFilters', () => {
  const mockOnFilterChange = vi.fn()
  const initialFilters: ListingSearchParams = { sort: 'newest', page: 1 }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it('renders all filter inputs', () => {
    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )

    expect(screen.getByLabelText('Category')).toBeInTheDocument()
    expect(screen.getByLabelText('Location')).toBeInTheDocument()
    expect(screen.getByRole('group', { name: /Price Range/ })).toBeInTheDocument()
    expect(screen.getByLabelText('Available Date')).toBeInTheDocument()
    expect(screen.getByLabelText('Sort By')).toBeInTheDocument()
  })

  it('renders all category options', () => {
    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )

    const categorySelect = screen.getByLabelText('Category') as HTMLSelectElement
    expect(categorySelect.options).toHaveLength(5)

    expect(categorySelect.options[0]).toHaveTextContent('All Categories')
    expect(categorySelect.options[1]).toHaveTextContent('Photography Studio')
    expect(categorySelect.options[2]).toHaveTextContent('Event Venue')
    expect(categorySelect.options[3]).toHaveTextContent('Meeting Room')
    expect(categorySelect.options[4]).toHaveTextContent('Activity Space')
  })

  it('calls onFilterChange with debounced location input', async () => {
    const user = userEvent.setup({ delay: null })

    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )

    const locationInput = screen.getByLabelText('Location')
    await user.type(locationInput, 'Los Angeles')

    expect(mockOnFilterChange).not.toHaveBeenCalled()

    await debounceWait()

    expect(mockOnFilterChange).toHaveBeenCalledWith(
      expect.objectContaining({
        location: 'Los Angeles',
        page: 1,
      })
    )
  })

  it('converts dollars to cents for price filters', async () => {
    const user = userEvent.setup({ delay: null })

    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )

    const minPriceInput = screen.getByLabelText('Minimum price')
    await user.type(minPriceInput, '50')

    await debounceWait()

    await waitFor(() => {
      expect(mockOnFilterChange).toHaveBeenCalledWith(
        expect.objectContaining({
          minPrice: 5000,
          page: 1,
        })
      )
    })
  })

  it('validates price range (minPrice must be <= maxPrice)', async () => {
    const user = userEvent.setup({ delay: null })

    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )

    const minPriceInput = screen.getByLabelText('Minimum price')
    const maxPriceInput = screen.getByLabelText('Maximum price')

    await user.type(minPriceInput, '100')
    await user.type(maxPriceInput, '50')

    await debounceWait()

    expect(mockOnFilterChange).not.toHaveBeenCalled()
  })

  it('emits nothing for a past date', async () => {
    const user = userEvent.setup({ delay: null })
    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )
    await user.type(screen.getByLabelText('Available Date'), '2020-01-01')
    await debounceWait()
    expect(mockOnFilterChange).not.toHaveBeenCalled()
  })

  it('emits valid values with page 1 and the default page size', async () => {
    const user = userEvent.setup({ delay: null })
    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )
    await user.type(screen.getByLabelText('Minimum price'), '10')
    await user.type(screen.getByLabelText('Maximum price'), '50')
    await user.type(screen.getByLabelText('Available Date'), '2099-06-15')
    await debounceWait()
    await waitFor(() => {
      expect(mockOnFilterChange).toHaveBeenCalledWith({
        minPrice: 1000,
        maxPrice: 5000,
        date: '2099-06-15',
        page: 1,
        pageSize: 20,
        sort: 'newest',
      })
    })
  })

  it('leaves out a negative price, as before', async () => {
    const user = userEvent.setup({ delay: null })
    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )
    await user.type(screen.getByLabelText('Minimum price'), '-5')
    await user.type(screen.getByLabelText('Location'), 'LA')
    await debounceWait()
    await waitFor(() => {
      expect(mockOnFilterChange).toHaveBeenCalledWith(
        expect.not.objectContaining({ minPrice: expect.anything() })
      )
    })
  })

  it('emits nothing for a price too large to be a whole number of cents', async () => {
    const user = userEvent.setup({ delay: null })
    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )
    await user.type(screen.getByLabelText('Maximum price'), '1e30')
    await debounceWait()
    expect(mockOnFilterChange).not.toHaveBeenCalled()
  })

  it('resets all filters when reset button clicked', async () => {
    const user = userEvent.setup({ delay: null })

    const initialWithFilters: ListingSearchParams = {
      category: 'photography-studio',
      location: 'LA',
      minPrice: 5000,
      maxPrice: 10000,
      sort: 'price_asc',
      page: 1,
    }

    render(
      <SearchFilters
        initialFilters={initialWithFilters}
        onFilterChange={mockOnFilterChange}
      />
    )

    const resetButton = screen.getByText('Reset')
    await user.click(resetButton)

    expect(mockOnFilterChange).toHaveBeenCalledWith({
      sort: 'newest',
      page: 1,
      pageSize: 20,
    })
  })

  it('disables Reset only when no filters are active', () => {
    const { unmount } = render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )
    expect(screen.getByText('Reset')).toBeDisabled()
    unmount()

    render(
      <SearchFilters
        initialFilters={{ ...initialFilters, category: 'event-venue' }}
        onFilterChange={mockOnFilterChange}
      />
    )
    expect(screen.getByText('Reset')).toBeEnabled()
  })

  it('does not call onFilterChange on mount', async () => {
    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )
    await debounceWait()
    expect(mockOnFilterChange).not.toHaveBeenCalled()
  })

  it('initializes with provided filter values', () => {
    const filtersWithValues: ListingSearchParams = {
      category: 'event-venue',
      location: 'New York',
      minPrice: 3000,
      maxPrice: 8000,
      date: '2026-07-30',
      sort: 'price_asc',
      page: 1,
    }

    render(
      <SearchFilters
        initialFilters={filtersWithValues}
        onFilterChange={mockOnFilterChange}
      />
    )

    expect(screen.getByLabelText('Category')).toHaveValue('event-venue')
    expect(screen.getByLabelText('Location')).toHaveValue('New York')
    expect(screen.getByLabelText('Minimum price')).toHaveValue(30)
    expect(screen.getByLabelText('Maximum price')).toHaveValue(80)
    expect(screen.getByLabelText('Available Date')).toHaveValue('2026-07-30')
    expect(screen.getByLabelText('Sort By')).toHaveValue('price_asc')
  })

  it('shows a price of 0 from the URL', () => {
    render(
      <SearchFilters
        initialFilters={{ ...initialFilters, minPrice: 0, maxPrice: 0 }}
        onFilterChange={mockOnFilterChange}
      />
    )
    expect(screen.getByLabelText('Minimum price')).toHaveValue(0)
    expect(screen.getByLabelText('Maximum price')).toHaveValue(0)
  })

  it('emits nothing after it unmounts', async () => {
    const user = userEvent.setup({ delay: null })
    const { unmount } = render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )
    await user.type(screen.getByLabelText('Location'), 'LA')
    unmount()
    await debounceWait()
    expect(mockOnFilterChange).not.toHaveBeenCalled()
  })

  it('resets page to 1 when filters change', async () => {
    const user = userEvent.setup({ delay: null })

    const filtersOnPage2: ListingSearchParams = {
      sort: 'newest',
      page: 5,
    }

    render(
      <SearchFilters
        initialFilters={filtersOnPage2}
        onFilterChange={mockOnFilterChange}
      />
    )

    const categorySelect = screen.getByLabelText('Category')
    await user.selectOptions(categorySelect, ['photography-studio'])

    await debounceWait()

    await waitFor(() => {
      expect(mockOnFilterChange).toHaveBeenCalledWith(
        expect.objectContaining({
          page: 1,
        })
      )
    })
  })

  // At 11:00 UTC these two zones are on different days
  it.each([
    ['Pacific/Kiritimati', '2026-12-25', '2027-01-24'],
    ['Pacific/Pago_Pago', '2026-12-24', '2027-01-23'],
  ])('offers today to 30 days ahead in the browser zone (%s)', (zone, today, last) => {
    vi.useFakeTimers({ toFake: ['Date'] })
    vi.setSystemTime(new Date('2026-12-24T11:00:00Z'))
    vi.stubEnv('TZ', zone)

    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )

    const input = screen.getByLabelText('Available Date')
    expect(input).toHaveAttribute('min', today)
    expect(input).toHaveAttribute('max', last)
    expect(input).toHaveAccessibleDescription('Up to 30 days ahead')
  })

  // The server cannot know the browser's day, so a value from it could not match
  it('leaves the date limits out of the server render', () => {
    const html = renderToString(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )
    const input = new DOMParser()
      .parseFromString(html, 'text/html')
      .querySelector('input[type="date"]')

    expect(input).not.toBeNull()
    expect(input!.hasAttribute('min')).toBe(false)
    expect(input!.hasAttribute('max')).toBe(false)
  })

  it('handles category selection', async () => {
    const user = userEvent.setup({ delay: null })

    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )

    const categorySelect = screen.getByLabelText('Category')
    await user.selectOptions(categorySelect, ['meeting-room'])

    await debounceWait()

    await waitFor(() => {
      expect(mockOnFilterChange).toHaveBeenCalledWith(
        expect.objectContaining({
          category: 'meeting-room',
        })
      )
    })
  })

  it('handles sort changes', async () => {
    const user = userEvent.setup({ delay: null })

    render(
      <SearchFilters initialFilters={initialFilters} onFilterChange={mockOnFilterChange} />
    )

    const sortSelect = screen.getByLabelText('Sort By')
    await user.selectOptions(sortSelect, ['price_desc'])

    await debounceWait()

    await waitFor(() => {
      expect(mockOnFilterChange).toHaveBeenCalledWith(
        expect.objectContaining({
          sort: 'price_desc',
        })
      )
    })
  })
})
