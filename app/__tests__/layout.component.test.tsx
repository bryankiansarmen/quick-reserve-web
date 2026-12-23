import { describe, it, expect, vi } from 'vitest'

vi.mock('next/font/google', () => ({
  Inter: () => ({ variable: 'inter' }),
  Geist_Mono: () => ({ variable: 'mono' }),
}))
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (n: string) => (n === 'theme' ? { name: n, value: 'dark' } : undefined),
  }),
}))
vi.mock('@/components/layout/Header', () => ({ Header: () => null }))

import RootLayout from '@/app/layout'

describe('RootLayout', () => {
  it('layout renders data-theme from cookie', async () => {
    const el = await RootLayout({ children: null })
    expect(el.type).toBe('html')
    expect(el.props['data-theme']).toBe('dark')
    expect(el.props.className).toContain('scheme-light')
  })
})
