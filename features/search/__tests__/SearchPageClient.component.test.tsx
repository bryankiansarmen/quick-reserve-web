import { render, screen, fireEvent, act } from '@testing-library/react'
import { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { SearchPageClient } from '../components/SearchPageClient'
import type {
  PaginatedListingsResponse,
  ListingSearchParams,
} from '@/features/listings/types'

const push = vi.fn()
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}))

const listing = {
  id: '1',
  title: 'Studio 1',
  price_cents: 5000,
  location: 'LA',
  images: ['img1.jpg'],
  avg_rating: 4.5,
  review_count: 10,
}

const fixture: PaginatedListingsResponse = {
  data: [listing],
  pagination: { page: 1, pageSize: 20, total: 45 },
}
const empty: PaginatedListingsResponse = {
  data: [],
  pagination: { page: 1, pageSize: 20, total: 0 },
}
const initialFilters: ListingSearchParams = { sort: 'newest', page: 1 }

const fetchMock = vi.fn()

function okResponse(body: PaginatedListingsResponse) {
  return Promise.resolve({ ok: true, json: () => Promise.resolve(body) })
}

function lastUrl(): string {
  return String(fetchMock.mock.calls[fetchMock.mock.calls.length - 1][0])
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

function renderClient(data = fixture) {
  return render(<SearchPageClient initialData={data} initialFilters={initialFilters} />)
}

describe('SearchPageClient', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock.mockReset()
    push.mockReset()
    vi.stubGlobal('fetch', fetchMock)
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('does not fetch on mount', async () => {
    fetchMock.mockImplementation(() => okResponse(fixture))
    renderClient()
    await advance(500)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('keeps current filters when changing page', async () => {
    fetchMock.mockImplementation(() => okResponse(fixture))
    renderClient()

    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: 'photography-studio' },
    })
    await advance(300)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByLabelText('Page 2'))
    await advance(0)

    expect(lastUrl()).toContain('category=photography-studio')
    expect(lastUrl()).toContain('page=2')
  })

  it('scrolls smoothly on page change by default', async () => {
    fetchMock.mockImplementation(() => okResponse(fixture))
    renderClient()
    fireEvent.click(screen.getByLabelText('Page 2'))
    await advance(0)
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
  })

  it('scrolls without animation on page change under reduced motion', async () => {
    fetchMock.mockImplementation(() => okResponse(fixture))
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({ matches: query.includes('reduce'), media: query })),
    )
    renderClient()
    fireEvent.click(screen.getByLabelText('Page 2'))
    await advance(0)
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' })
  })

  it('retry uses current filters', async () => {
    fetchMock.mockImplementation(() => Promise.reject(new Error('boom')))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderClient()

    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: 'event-venue' },
    })
    await advance(300)
    expect(screen.getByText('Try again')).toBeInTheDocument()

    fireEvent.click(screen.getByText('Try again'))
    await advance(0)

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(lastUrl()).toContain('category=event-venue')
  })

  it('does not disable inputs while loading', async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}))
    renderClient()

    const location = screen.getByLabelText('Location') as HTMLInputElement
    location.focus()
    fireEvent.change(location, { target: { value: 'Los' } })
    fireEvent.change(location, { target: { value: 'Los Angeles' } })
    await advance(300)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(lastUrl()).toContain('location=Los+Angeles')
    expect(location).toBeEnabled()
    expect(location).toHaveFocus()
    expect(location.value).toBe('Los Angeles')
  })

  it('empty state Reset filters clears inputs and refetches', async () => {
    fetchMock.mockImplementation(() => okResponse(empty))
    renderClient()

    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: 'event-venue' },
    })
    await advance(300)
    expect(lastUrl()).toContain('category=event-venue')

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    await advance(400)

    expect((screen.getByLabelText('Category') as HTMLSelectElement).value).toBe('')
    expect(lastUrl()).not.toContain('category')
  })

  it('Filters toggle shows active count', async () => {
    fetchMock.mockImplementation(() => okResponse(fixture))
    renderClient()

    const toggle = screen.getByRole('button', { name: /^Filters/ })
    expect(toggle).toHaveTextContent(/^Filters$/)
    expect(toggle).toHaveAttribute('aria-controls', 'search-filters')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: 'meeting-room' },
    })
    expect(screen.getByRole('button', { name: /^Filters/ })).toHaveTextContent(
      'Filters (1)'
    )
  })

  it('does not fetch on mount under StrictMode', async () => {
    fetchMock.mockImplementation(() => okResponse(fixture))
    render(
      <StrictMode>
        <SearchPageClient initialData={fixture} initialFilters={initialFilters} />
      </StrictMode>
    )
    await advance(500)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('sidebar Reset fetches exactly once', async () => {
    fetchMock.mockImplementation(() => okResponse(fixture))
    renderClient()

    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: 'event-venue' },
    })
    await advance(300)
    expect(fetchMock).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByLabelText('Reset all filters'))
    await advance(500)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(lastUrl()).not.toContain('category')
  })

  it('ignores a stale response that resolves after a newer one', async () => {
    const second: PaginatedListingsResponse = {
      data: [{ ...listing, id: '2', title: 'Second Result' }],
      pagination: { page: 1, pageSize: 20, total: 1 },
    }
    const first: PaginatedListingsResponse = {
      data: [{ ...listing, id: '3', title: 'First Result' }],
      pagination: { page: 1, pageSize: 20, total: 1 },
    }
    let resolveFirst!: (v: unknown) => void
    fetchMock
      .mockImplementationOnce(() => new Promise((r) => { resolveFirst = r }))
      .mockImplementationOnce(() => okResponse(second))
    vi.spyOn(console, 'error').mockImplementation(() => {})
    renderClient()

    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: 'event-venue' },
    })
    await advance(300)
    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: 'meeting-room' },
    })
    await advance(300)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Second Result')).toBeInTheDocument()

    await act(async () => {
      resolveFirst({ ok: true, json: () => Promise.resolve(first) })
    })
    expect(screen.getByText('Second Result')).toBeInTheDocument()
    expect(screen.queryByText('First Result')).not.toBeInTheDocument()
    expect(screen.queryByText(/Failed to load/)).not.toBeInTheDocument()
  })

  it('moves focus to the results region after empty-state reset', async () => {
    fetchMock.mockImplementation(() => okResponse(empty))
    renderClient(empty)
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    await advance(0)
    expect(screen.getByRole('region', { name: 'Search results' })).toHaveFocus()
  })
})
