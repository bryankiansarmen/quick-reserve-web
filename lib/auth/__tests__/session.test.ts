import { beforeEach, describe, expect, it, vi } from 'vitest'

const getUser = vi.fn()
const single = vi.fn()
const from = vi.fn()

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    auth: { getUser },
    from,
  })),
}))

vi.mock('next/navigation', () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`)
  }),
}))

import {
  getCurrentProfile,
  getCurrentUser,
  requireSeller,
  requireUser,
} from '../session'

const user = { id: 'u1', email: 'a@example.com' }

function mockProfile(row: unknown, error: unknown = null) {
  single.mockResolvedValue({ data: row, error })
  from.mockReturnValue({
    select: () => ({ eq: () => ({ single }) }),
  })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('getCurrentUser', () => {
  it('returns the user from Supabase auth', async () => {
    getUser.mockResolvedValue({ data: { user }, error: null })
    expect(await getCurrentUser()).toEqual(user)
  })

  it('returns null when signed out', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: { message: 'x' } })
    expect(await getCurrentUser()).toBeNull()
  })
})

describe('getCurrentProfile', () => {
  it('skips the database when signed out', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    expect(await getCurrentProfile()).toBeNull()
    expect(from).not.toHaveBeenCalled()
  })

  it('returns the profile with a non-null name and roles', async () => {
    getUser.mockResolvedValue({ data: { user }, error: null })
    mockProfile({ full_name: null, avatar_url: null, roles: ['buyer'] })
    expect(await getCurrentProfile()).toEqual({
      full_name: '',
      avatar_url: null,
      roles: ['buyer'],
    })
    expect(from).toHaveBeenCalledWith('profiles')
  })

  it('returns null when the profile read fails', async () => {
    getUser.mockResolvedValue({ data: { user }, error: null })
    mockProfile(null, { message: 'boom' })
    expect(await getCurrentProfile()).toBeNull()
  })
})

describe('requireUser', () => {
  it('redirects to /login when signed out', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    await expect(requireUser()).rejects.toThrow('REDIRECT:/login')
  })

  it('returns the user when signed in', async () => {
    getUser.mockResolvedValue({ data: { user }, error: null })
    expect(await requireUser()).toEqual(user)
  })
})

describe('requireSeller', () => {
  it('redirects to /login when signed out', async () => {
    getUser.mockResolvedValue({ data: { user: null }, error: null })
    await expect(requireSeller()).rejects.toThrow('REDIRECT:/login')
  })

  it('redirects a buyer-only profile to /dashboard', async () => {
    getUser.mockResolvedValue({ data: { user }, error: null })
    mockProfile({ full_name: 'A', avatar_url: null, roles: ['buyer'] })
    await expect(requireSeller()).rejects.toThrow('REDIRECT:/dashboard')
  })

  it('redirects to /dashboard when the profile read fails', async () => {
    getUser.mockResolvedValue({ data: { user }, error: null })
    mockProfile(null, { message: 'boom' })
    await expect(requireSeller()).rejects.toThrow('REDIRECT:/dashboard')
  })

  it('returns the user for a seller', async () => {
    getUser.mockResolvedValue({ data: { user }, error: null })
    mockProfile({ full_name: 'A', avatar_url: null, roles: ['buyer', 'seller'] })
    expect(await requireSeller()).toEqual(user)
  })
})
