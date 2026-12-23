import { describe, it, expect } from 'vitest'
import { parseTheme, THEME_COOKIE } from '@/lib/theme'

describe('parseTheme', () => {
  it('accepts dark and light', () => {
    expect(parseTheme('dark')).toBe('dark')
    expect(parseTheme('light')).toBe('light')
  })
  it('falls back to system', () => {
    expect(parseTheme(undefined)).toBe('system')
    expect(parseTheme('purple')).toBe('system')
    expect(THEME_COOKIE).toBe('theme')
  })
})
