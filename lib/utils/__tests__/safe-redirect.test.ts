import { describe, it, expect } from 'vitest'
import { safeRedirectPath } from '../safe-redirect'

describe('safeRedirectPath', () => {
  it.each(['/\\evil.example', '//evil.example', '/.//evil.example', '/\t/evil.example',
    '@evil.example', 'https://evil.example', '', null, undefined])('rejects %j', (p) => {
    expect(safeRedirectPath(p)).toBe('/dashboard')
  })

  it.each(['/listings/1', '/search?location=LA&page=2', '/checkout/abc#pay'])('keeps %s', (p) => {
    expect(safeRedirectPath(p)).toBe(p)
  })

  it('uses a custom fallback', () => {
    expect(safeRedirectPath('//evil.example', '/home')).toBe('/home')
  })
})
