import { describe, it, expect, vi, beforeEach } from 'vitest'
import { HOMEPAGE_LISTINGS_TAG } from '@/lib/constants/listings'
import {
  createListingAction,
  updateListingAction,
  updateListingStatusAction,
} from '../actions'

const m = vi.hoisted(() => ({
  updateTag: vi.fn(),
  revalidatePath: vi.fn(),
  user: { id: 'seller-1' } as { id: string } | null,
  writeError: null as { message: string } | null,
  calls: [] as string[],
}))

vi.mock('next/cache', () => ({
  updateTag: m.updateTag,
  revalidatePath: m.revalidatePath,
}))
// Like the real function, the mocked one ends the action by throwing.
vi.mock('next/navigation', () => ({
  redirect: (path: string) => {
    throw new Error(`redirect:${path}`)
  },
}))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: m.user }, error: null }) },
    from: () => {
      const write = {
        eq: () => write,
        then: (resolve: (value: unknown) => unknown) => {
          m.calls.push('write')
          return Promise.resolve({ error: m.writeError }).then(resolve)
        },
      }
      const read = {
        eq: () => read,
        single: async () => ({
          data: { seller_id: 'seller-1', images: [], status: 'published' },
          error: null,
        }),
      }
      return { insert: () => write, update: () => write, select: () => read }
    },
  }),
}))

function form(overrides: Record<string, string> = {}) {
  const data = new FormData()
  const fields = {
    listing_id: 'listing-1',
    title: 'Studio',
    category: 'photography-studio',
    price_dollars: '50',
    location: 'Test City',
    booking_mode: 'instant',
    time_zone: 'Asia/Manila',
    ...overrides,
  }
  for (const [key, value] of Object.entries(fields)) data.set(key, value)
  return data
}

const REDIRECT = 'redirect:/dashboard/listings'

describe('homepage refresh after a listing is written', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.user = { id: 'seller-1' }
    m.writeError = null
    m.calls = []
    m.updateTag.mockImplementation(() => m.calls.push('updateTag'))
  })

  it.each([
    ['create', () => createListingAction(null, form())],
    ['update', () => updateListingAction(null, form())],
  ])('%s refreshes it after the write, then redirects', async (_name, run) => {
    await expect(run()).rejects.toThrow(REDIRECT)
    expect(m.updateTag).toHaveBeenCalledWith(HOMEPAGE_LISTINGS_TAG)
    expect(m.calls).toEqual(['write', 'updateTag'])
    expect(m.revalidatePath).toHaveBeenCalledWith('/dashboard/listings')
  })

  it('a status change refreshes it after the write', async () => {
    await expect(updateListingStatusAction('listing-1', 'archived')).resolves.toEqual({
      success: true,
    })
    expect(m.updateTag).toHaveBeenCalledWith(HOMEPAGE_LISTINGS_TAG)
    expect(m.calls).toEqual(['write', 'updateTag'])
    expect(m.revalidatePath).toHaveBeenCalledWith('/dashboard')
  })

  const ACTIONS = [
    ['create', () => createListingAction(null, form())],
    ['update', () => updateListingAction(null, form())],
    ['status change', () => updateListingStatusAction('listing-1', 'archived')],
  ] as const

  it.each(ACTIONS)('a failed %s does not refresh it', async (_name, run) => {
    m.writeError = { message: 'write failed' }
    await expect(run()).resolves.toEqual({ generalError: 'write failed' })
    expect(m.calls).toEqual(['write'])
  })

  it.each(ACTIONS)('a signed-out %s does not refresh it', async (_name, run) => {
    m.user = null
    expect((await run()).generalError).toMatch(/must be signed in/)
    expect(m.calls).toEqual([])
  })

  it.each([
    ['create', () => createListingAction(null, form({ title: '' }))],
    ['update', () => updateListingAction(null, form({ title: '' }))],
    ['publish', () => updateListingStatusAction('listing-1', 'published')],
  ])('a refused %s does not refresh it', async (_name, run) => {
    expect((await run()).errors).toBeDefined()
    expect(m.calls).toEqual([])
  })
})
