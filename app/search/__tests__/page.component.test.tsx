import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { searchListings } from '@/features/listings/queries'
import SearchPage from '../page'

vi.mock('@/features/listings/queries', () => ({ searchListings: vi.fn() }))
vi.mock('next/navigation', () => {
  const router = { push: vi.fn(), refresh: vi.fn() }
  return { useRouter: () => router }
})

const search = vi.mocked(searchListings)
const empty = { data: [], pagination: { page: 1, pageSize: 20, total: 0 } }

async function renderPage(params: Record<string, string> = {}) {
  return render(await SearchPage({ searchParams: Promise.resolve(params) }))
}

function jsonLd(container: HTMLElement) {
  return JSON.parse(container.querySelector('script[type="application/ld+json"]')!.innerHTML)
}

describe('SearchPage', () => {
  beforeEach(() => {
    search.mockReset()
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows an error, not "no results", when the search throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    search.mockRejectedValue(new Error('Failed to search listings'))
    const { container } = await renderPage({ location: 'LA' })

    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
    expect(screen.queryByText(/No listings match/)).not.toBeInTheDocument()
    expect(screen.getByLabelText('Location')).toHaveValue('LA')
    expect(jsonLd(container)).toMatchObject({ '@type': 'CollectionPage', itemListElement: [] })
  })

  it('shows "no results" when the search succeeds with none', async () => {
    search.mockResolvedValue(empty)
    await renderPage()
    expect(screen.getByText('No listings match your filters')).toBeInTheDocument()
    expect(screen.queryByText('Try again')).not.toBeInTheDocument()
  })

  it('falls back to default filters, in the search and the inputs, for an invalid URL', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    search.mockResolvedValue(empty)
    await renderPage({ location: 'LA', sort: 'nope' })
    expect(search).toHaveBeenCalledWith({ sort: 'newest', page: 1, pageSize: 20 })
    expect(screen.getByLabelText('Location')).toHaveValue('')
  })
})
