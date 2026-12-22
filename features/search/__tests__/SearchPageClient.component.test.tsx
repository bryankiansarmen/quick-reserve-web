import { render, screen, fireEvent, act } from '@testing-library/react'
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

    fireEvent.change(screen.getByLabelText('Category'), {
      target: { value: 'meeting-room' },
    })
    expect(screen.getByRole('button', { name: /^Filters/ })).toHaveTextContent(
      'Filters (1)'
    )
  })
})
