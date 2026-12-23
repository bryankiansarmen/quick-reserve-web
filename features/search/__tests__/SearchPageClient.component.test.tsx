import { render, screen, fireEvent, act } from '@testing-library/react'
import { StrictMode } from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { SearchPageClient } from '../components/SearchPageClient'
import type {
  PaginatedListingsResponse,
  ListingSearchParams,
} from '@/features/listings/types'

// push returns a promise so the transition stays pending until the test lets
// the navigation finish, as the real router does. The router object is stable,
// like Next's.
const { router, finishers } = vi.hoisted(() => {
  const finishers: Array<() => void> = []
  return {
    finishers,
    router: { push: vi.fn(), refresh: vi.fn() },
  }
})
vi.mock('next/navigation', () => ({ useRouter: () => router }))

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
const titled = (title: string): PaginatedListingsResponse => ({
  ...fixture,
  data: [{ ...listing, title }],
})

/** What the server passes down for a URL without filters. */
const defaults: ListingSearchParams = { sort: 'newest', page: 1, pageSize: 20 }

const fetchMock = vi.fn()

const pushes = () => router.push.mock.calls.map(([url]) => String(url))
const lastUrl = () => pushes()[pushes().length - 1]

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

function renderClient({
  results = fixture,
  filters = defaults,
  failed = false,
}: Partial<{
  results: PaginatedListingsResponse
  filters: ListingSearchParams
  failed: boolean
}> = {}) {
  const view = render(<SearchPageClient results={results} filters={filters} failed={failed} />)
  /** New props from the server that no navigation of ours asked for (Back, Forward, a link). */
  const serverRender = (
    next: ListingSearchParams,
    nextResults = fixture,
    nextFailed = false
  ) =>
    view.rerender(
      <SearchPageClient
        results={nextResults}
        filters={{ ...defaults, ...next }}
        failed={nextFailed}
      />
    )
  /** The response to the oldest unfinished push. */
  const respond = async (next: ListingSearchParams, nextResults = fixture) => {
    serverRender(next, nextResults)
    await act(async () => finishers.shift()?.())
  }
  return { ...view, serverRender, respond }
}

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement
const change = (label: string, value: string) =>
  fireEvent.change(input(label), { target: { value } })

describe('SearchPageClient', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    fetchMock.mockReset()
    router.refresh.mockReset()
    router.push.mockReset()
    router.push.mockImplementation(
      () => new Promise<void>((resolve) => finishers.push(resolve))
    )
    vi.stubGlobal('fetch', fetchMock)
    window.scrollTo = vi.fn() as unknown as typeof window.scrollTo
  })

  afterEach(async () => {
    // React entangles async transitions globally: never leave one open.
    await act(async () => finishers.splice(0).forEach((finish) => finish()))
    expect(fetchMock).not.toHaveBeenCalled()
    vi.useRealTimers()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('pushes nothing on mount', async () => {
    renderClient({ filters: { ...defaults, location: 'LA', pageSize: 5, page: 2 } })
    await advance(500)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('pushes nothing on mount under StrictMode', async () => {
    render(
      <StrictMode>
        <SearchPageClient results={fixture} filters={defaults} failed={false} />
      </StrictMode>
    )
    await advance(500)
    expect(router.push).not.toHaveBeenCalled()
  })

  it('pushes the changed filters without scrolling and shows the new results', async () => {
    const { respond } = renderClient()
    change('Category', 'event-venue')
    await advance(300)

    expect(router.push).toHaveBeenCalledExactlyOnceWith('/search?category=event-venue', {
      scroll: false,
    })
    expect(screen.getByText('Loading...')).toBeInTheDocument()

    await respond({ category: 'event-venue' }, titled('New Result'))
    expect(screen.getByText('New Result')).toBeInTheDocument()
    expect(screen.queryByText('Studio 1')).not.toBeInTheDocument()
    expect(screen.queryByText('Loading...')).not.toBeInTheDocument()
  })

  it('displays new results when only the results change', () => {
    const { serverRender } = renderClient()
    serverRender({}, titled('Refreshed'))
    expect(screen.getByText('Refreshed')).toBeInTheDocument()
  })

  it('keeps current filters when changing page', async () => {
    const { respond } = renderClient()
    change('Category', 'photography-studio')
    await advance(300)
    await respond({ category: 'photography-studio' })

    fireEvent.click(screen.getByLabelText('Page 2'))
    expect(lastUrl()).toBe('/search?category=photography-studio&page=2')
  })

  it('keeps the page size on a page change and drops it on a filter change', async () => {
    const { respond } = renderClient({ filters: { ...defaults, pageSize: 5 } })
    fireEvent.click(screen.getByLabelText('Page 2'))
    expect(lastUrl()).toBe('/search?page=2&pageSize=5')
    await respond({ page: 2, pageSize: 5 })

    const location = input('Location')
    location.focus()
    change('Location', 'LA')
    await advance(300)
    expect(lastUrl()).toBe('/search?location=LA')
    await respond({ location: 'LA' })
    expect(input('Location')).toBe(location)
    expect(location).toHaveFocus()
    expect(location.value).toBe('LA')
  })

  it('scrolls smoothly on page change by default', async () => {
    renderClient()
    fireEvent.click(screen.getByLabelText('Page 2'))
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
  })

  it('scrolls without animation on page change under reduced motion', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({ matches: query.includes('reduce'), media: query }))
    )
    renderClient()
    fireEvent.click(screen.getByLabelText('Page 2'))
    expect(window.scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' })
  })

  it.each(['Los Angeles', 'Los ', '50%'])(
    'keeps focus and the text %j while loading and after its results arrive',
    async (text) => {
      const { respond } = renderClient()
      const location = input('Location')
      location.focus()
      change('Location', 'Lo')
      change('Location', text)
      await advance(300)

      expect(pushes()).toEqual([`/search?${new URLSearchParams({ location: text })}`])
      expect(location).toBeEnabled()
      expect(location).toHaveFocus()

      await respond({ location: text })
      await advance(500)
      expect(input('Location')).toBe(location)
      expect(location).toHaveFocus()
      expect(location.value).toBe(text)
      expect(router.push).toHaveBeenCalledTimes(1)
    }
  )

  it('keeps newer text when older results arrive, then searches for it', async () => {
    const { respond } = renderClient()
    const location = input('Location')
    location.focus()
    change('Location', 'Los')
    await advance(300)
    change('Location', 'Los Angeles')

    // The older response lands while the newer text is still waiting.
    await respond({ location: 'Los' })
    expect(input('Location')).toBe(location)
    expect(location).toHaveFocus()
    expect(location.value).toBe('Los Angeles')

    await advance(300)
    expect(lastUrl()).toBe('/search?location=Los+Angeles')
  })

  it('keeps newer text when older results arrive after the newer push', async () => {
    const { respond } = renderClient()
    const location = input('Location')
    change('Location', 'Los')
    await advance(300)
    change('Location', 'Los Angeles')
    await advance(300)
    expect(router.push).toHaveBeenCalledTimes(2)

    await respond({ location: 'Los' })
    expect(location.value).toBe('Los Angeles')
    await respond({ location: 'Los Angeles' })
    expect(input('Location')).toBe(location)
    expect(location.value).toBe('Los Angeles')
  })

  describe('Back and Forward', () => {
    it('updates the inputs and pushes nothing', async () => {
      const { serverRender, respond } = renderClient()
      change('Category', 'event-venue')
      change('Location', 'LA')
      await advance(300)
      await respond({ category: 'event-venue', location: 'LA' })

      serverRender({})
      expect(input('Category').value).toBe('')
      expect(input('Location').value).toBe('')

      serverRender({ category: 'event-venue', location: 'LA' }, titled('Forward Result'))
      expect(input('Category').value).toBe('event-venue')
      expect(input('Location').value).toBe('LA')
      expect(screen.getByText('Forward Result')).toBeInTheDocument()

      await advance(500)
      expect(router.push).toHaveBeenCalledTimes(1)
    })

    it('drops text that was still waiting to be searched', async () => {
      const { serverRender } = renderClient({ filters: { ...defaults, location: 'LA' } })
      change('Location', 'LA west')
      await advance(100)
      serverRender({ location: 'NY' })
      await advance(500)
      expect(input('Location').value).toBe('NY')
      expect(router.push).not.toHaveBeenCalled()
    })

    it('follows the URL when Back replaces a navigation still loading', async () => {
      const { respond } = renderClient({ filters: { ...defaults, location: 'LA' } })
      change('Location', 'NY')
      await advance(300)
      // The router drops the NY navigation and renders the previous entry.
      await respond({ category: 'event-venue' })
      expect(input('Location').value).toBe('')
      expect(input('Category').value).toBe('event-venue')
    })

    it('pages and resets from the filters it went back to', async () => {
      const { serverRender, respond } = renderClient()
      serverRender({ category: 'event-venue' })
      fireEvent.click(screen.getByLabelText('Page 2'))
      expect(lastUrl()).toBe('/search?category=event-venue&page=2')
      await respond({ category: 'event-venue', page: 2 })

      fireEvent.click(screen.getByLabelText('Reset all filters'))
      expect(lastUrl()).toBe('/search')
      await respond({})
      await advance(500)
      expect(input('Category').value).toBe('')
      expect(router.push).toHaveBeenCalledTimes(2)
    })
  })

  it('empty state Reset filters clears inputs, moves focus and pushes once', async () => {
    const { respond } = renderClient({
      results: empty,
      filters: { ...defaults, category: 'event-venue' },
    })
    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }))
    expect(screen.getByRole('region', { name: 'Search results' })).toHaveFocus()
    expect(input('Category').value).toBe('')

    await advance(500)
    expect(pushes()).toEqual(['/search'])
    await respond({})
    expect(input('Category').value).toBe('')
  })

  it('sidebar Reset pushes exactly once', async () => {
    renderClient({ filters: { ...defaults, category: 'event-venue' } })
    fireEvent.click(screen.getByLabelText('Reset all filters'))
    await advance(500)
    expect(pushes()).toEqual(['/search'])
  })

  it('Filters toggle shows active count', () => {
    renderClient()
    const toggle = screen.getByRole('button', { name: /^Filters/ })
    expect(toggle).toHaveTextContent(/^Filters$/)
    expect(toggle).toHaveAttribute('aria-controls', 'search-filters')
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(toggle).toHaveAttribute('aria-expanded', 'true')

    change('Category', 'meeting-room')
    expect(toggle).toHaveTextContent('Filters (1)')
  })

  describe('when the search failed', () => {
    it('offers "Try again", which refreshes, and never says there are no results', async () => {
      const { serverRender } = renderClient({ results: empty, failed: true })
      expect(screen.queryByText(/No listings match/)).not.toBeInTheDocument()

      let finishRefresh!: () => void
      router.refresh.mockImplementation(
        () => new Promise<void>((resolve) => { finishRefresh = resolve })
      )
      fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
      expect(router.refresh).toHaveBeenCalledTimes(1)
      expect(router.push).not.toHaveBeenCalled()
      expect(screen.getByText('Loading...')).toBeInTheDocument()

      serverRender({}, fixture)
      await act(async () => finishRefresh())
      expect(screen.getByText('Studio 1')).toBeInTheDocument()
      expect(screen.queryByText('Try again')).not.toBeInTheDocument()
    })

    it('keeps the typed filters', async () => {
      const { serverRender } = renderClient()
      change('Location', 'LA')
      await advance(300)
      serverRender({ location: 'LA' }, empty, true)
      await act(async () => finishers.shift()?.())
      expect(screen.getByText('Try again')).toBeInTheDocument()
      expect(input('Location').value).toBe('LA')
    })
  })
})
